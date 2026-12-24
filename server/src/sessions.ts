import type { Service } from './core.ts';
import bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'node:crypto';
import { safePassword, password } from '@captain/shared';
import { Session, User, trusted, type Account } from './models.ts';
import { locked, audit, fail, need, type Context, type Route } from './core.ts';
const day = 86400000, idle = 7 * day, absolute = 30 * day;
export const random = () => randomBytes(32).toString('hex');
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const dummy = bcrypt.hashSync(random(), 12);

export function publicUser(u: Account) {
  const { password, version, __v, ...data } = u.toObject();
  return data;
}

export function checkPassword(p: string, name: string) {
  if (!safePassword(p, name)) fail('PASSWORD_USERNAME', 400);
}

export function temporary(name: string) {
  let p: string;
  do {
    p = randomBytes(18).toString('base64url');
  } while (!password.safeParse(p).success || !safePassword(p, name));
  return p;
}

export function cookieHash(header: string | undefined, name: string) {
  const token = header?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1);
  return token ? digest(token) : '';
}

export async function authenticate(hash: string, touch = false) {
  const session = hash && await Session.findOne({ hash });
  if (!session || session.expires.getTime() <= Date.now()) return null;
  const user = await User.findOne({ _id: session.user, disabled: false, version: session.version });
  if (!user || +session.expires <= Date.now() || +session.created + absolute <= Date.now()) return null;
  if (touch) {
    const expires = new Date(Math.min(Date.now() + idle, +session.created + absolute));
    if (expires > session.expires && Date.now() + idle - +session.expires >= 300000) {
      await Session.updateOne({ _id: session.id, expires: session.expires }, { expires });
    }
  }
  return { session, user };
}

export async function revoke(c: Context, filter: Record<string, unknown>) {
  const ids = (await Session.find(filter).select('_id')).map(s => s._id);
  if (ids.length) {
    await locked(ids.map(id => 'socket:' + id), async () => {
      c.drop(ids);
      await Session.deleteMany({ _id: trusted({ $in: ids }) });
      c.drop(ids);
    });
  }
}

function cookieOptions(c: Context) {
  return { httpOnly: true, sameSite: 'strict' as const, path: '/', secure: c.secure };
}

async function issue(c: Context, u: Account) {
  const token = random();
  const ua = c.req.get('user-agent') ?? '';
  const device = ua.match(/Edg|Firefox|Chrome|Safari|curl/i)?.[0] ?? 'Other';
  await Session.create({ hash: digest(token), user: u._id, version: u.version, device, expires: new Date(Date.now() + idle) });
  c.res.cookie(c.cookie, token, { ...cookieOptions(c), maxAge: absolute });
  return publicUser(u);
}

export async function verifyLogin(username: string, password: string) {
  const u = await User.findOne({ username });
  const valid = await bcrypt.compare(password, u?.password ?? dummy);
  return valid && u && !u.disabled && !bcrypt.truncates(password) ? u : null;
}

const login: Service<'login'> = async c => {
  const account = c.res.locals.verified as Account | null;
  const signedIn = account && await locked(['credentials:' + account.id], async () => {
    const u = await User.findOne({ _id: account.id, disabled: false, version: account.version });
    if (!u) return null;
    const hash = cookieHash(c.req.headers.cookie, c.cookie);
    if (hash) await revoke(c, { hash });
    return issue(c, u);
  });
  if (!signedIn) {
    await audit('login.failed');
    fail('LOGIN_FAILED', 401);
  }
  await audit('login', signedIn._id);
  return signedIn;
};

const me: Service<'empty'> = c => publicUser(c.user);

const listSessions: Service<'empty'> = async c => (await Session.find({ user: c.user.id, expires: trusted({ $gt: new Date() }) })).map(({ _id, device, created, expires }) => ({ _id, device, created, expires, current: _id === c.session.id }));

const revokeSession: Service<'empty'> = async c => {
  need(await Session.exists({ _id: c.id, user: c.user.id }));
  await revoke(c, { _id: c.id, user: c.user.id });
  await audit('session.revoke', c.user.id);
};

const logout: Service<'empty'> = async c => {
  await revoke(c, { _id: c.session.id });
  c.res.clearCookie(c.cookie, cookieOptions(c));
  await audit('logout', c.user.id);
};

const logoutOthers: Service<'empty'> = async c => {
  await revoke(c, { user: c.user.id, _id: trusted({ $ne: c.session.id }) });
  await audit('logout.others', c.user.id);
};

const changePassword: Service<'change'> = async (c, d) => {
  const u = c.user;
  if (!await bcrypt.compare(d.current, u.password) || bcrypt.truncates(d.current)) {
    await audit('password.failed', u.id);
    fail('PASSWORD_WRONG', 400);
  }
  checkPassword(d.password, u.username);
  if (d.current === d.password) fail('INVALID', 400);
  const password = await bcrypt.hash(d.password, 12);
  const signedIn = await locked(['credentials:' + u.id], async () => {
    const updated = await User.findOneAndUpdate({ _id: u.id, version: u.version, disabled: false },
      { password, forced: false, $inc: { version: 1 } }, { returnDocument: 'after' });
    if (!updated) fail();
    await revoke(c, { user: u.id });
    return issue(c, updated);
  });
  await audit('password.change', u.id);
  return signedIn;
};

export function sessions(route: Route) {
  route('post', '/login', 'public', 'login', login);
  route('get', '/me', 'self', 'empty', me);
  route('get', '/sessions', 'self', 'empty', listSessions);
  route('delete', '/sessions/:id', 'self', 'empty', revokeSession);
  route('post', '/logout', 'self', 'empty', logout);
  route('post', '/logout-others', 'self', 'empty', logoutOthers);
  route('post', '/password', 'self', 'change', changePassword);
}
