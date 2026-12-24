import type { Service } from './core.ts';
import bcrypt from 'bcryptjs';
import type { DTO } from '@captain/shared';
import { User, Audit, Chat, trusted } from './models.ts';
import { locked, audit, need, fail, type Route } from './core.ts';
import { temporary, publicUser, revoke, random } from './sessions.ts';
const consultant = { role: 'consultant', disabled: false, status: 'active' } as const;

async function lookup(code: string) {
  return need(await User.findOne({ ...consultant, code }));
}

async function register(role: 'consultant' | 'student', d: DTO['consultant'], owner?: string) {
  const password = await bcrypt.hash(d.password, 12);
  const create = () => User.create({
    ...d,
    role,
    status: 'pending',
    password,
    code: owner ? undefined : random().slice(0, 12).toUpperCase(),
    consultant: owner
  });
  const u = owner ? await locked(['consultant:' + owner], async () => {
    need(await User.exists({ ...consultant, _id: owner }));
    return create();
  }) : await create();
  await audit('register', u.id);
  return publicUser(u);
}

const rename: Service<'rename'> = async (c, data) => {
  const user = need(await User.findByIdAndUpdate(c.user.id, { name: data.name }, { returnDocument: 'after' }));
  await audit('rename', user.id);
  return publicUser(user);
};

const lookupName: Service<'lookup'> = async (_, d) => ({ name: (await lookup(d.code)).name });

const registerConsultant: Service<'consultant'> = (_, d) => register('consultant', d);

const registerStudent: Service<'student'> = async (_, { code, ...d }) => register('student', d, (await lookup(code))._id);

const requestConsultant: Service<'lookup'> = async ({ user: u }, d) => {
  if (u.role !== 'student') fail('NOT_FOUND', 404);
  if (u.status !== 'declined') fail();
  const owner = (await lookup(d.code))._id;
  return locked(['assignment:' + u.id, 'consultant:' + owner], async () => {
    need(await User.exists({ ...consultant, _id: owner }));
    return publicUser(need(await User.findOneAndUpdate({ _id: u.id, status: 'declined' },
      { consultant: owner, status: 'pending' }, { returnDocument: 'after' })));
  });
};

const decide: Service<'decision'> = async (c, d) => {
  const decided = await locked(['assignment:' + c.id], async () => {
    const u = need(await User.findOne({ _id: c.id, role: 'student', consultant: c.user.id, status: 'pending' }));
    if (d.accept) {
      u.chat = (await Chat.create({ student: u.id, consultant: c.user.id }))._id;
      u.status = 'active';
    } else {
      u.status = 'declined';
      u.consultant = undefined;
    }
    return u.save();
  });
  await audit(decided.status, c.user.id, decided.id);
  c.notify(decided._id);
  return publicUser(decided);
};

const listUsers: Service<'users'> = async (_, { q, page, disabled, ...filters }) => {
  const rx = q && new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const query = { ...filters, ...disabled && { disabled: disabled === 'true' }, ...rx && { $or: [{ username: rx }, { name: rx }] } };
  return {
    total: await User.countDocuments(query),
    users: (await User.find(query).sort('_id').skip((page - 1) * 50).limit(50)).map(publicUser)
  };
};

const listAudit: Service<'page'> = (_, d) => Audit.find().sort('-_id').skip((d.page - 1) * 50).limit(50);

const approve: Service<'empty'> = async c => {
  const u = need(await User.findOneAndUpdate({ _id: c.id, role: 'consultant', status: 'pending' }, { status: 'active' }, { returnDocument: 'after' }));
  await audit('approve', c.user.id, c.id);
  return publicUser(u);
};

const disable: Service<'disable'> = async (c, d) => {
  const u = need(await User.findById(c.id));
  if (u.id === c.user.id) fail();
  await locked(['consultant:' + c.id, 'credentials:' + c.id], async () => {
    if (d.disabled && u.role === 'consultant' && await User.exists({ consultant: u.id })) fail('HAS_STUDENTS');
    await User.updateOne({ _id: c.id }, { disabled: d.disabled, ...d.disabled && { $inc: { version: 1 } } });
    if (d.disabled) await revoke(c, { user: c.id });
  });
  await audit(d.disabled ? 'disable' : 'enable', c.user.id, c.id);
};

const reset: Service<'empty'> = async c => {
  const u = need(await User.findById(c.id)), password = temporary(u.username);
  const hash = await bcrypt.hash(password, 12);
  await locked(['credentials:' + c.id], async () => {
    await User.updateOne({ _id: c.id }, { password: hash, forced: true, $inc: { version: 1 } });
    await revoke(c, { user: c.id });
  });
  await audit('reset', c.user.id, u.id);
  return { password };
};

const transfer: Service<'transfer'> = async (c, d) => {
  need(await User.exists({ ...consultant, _id: d.consultant }));
  const users = await User.find({ _id: trusted({ $in: d.students }), role: 'student' });
  if (users.length !== d.students.length) fail('NOT_FOUND', 404);
  for (const { _id } of users) {
    const changed = await locked(['assignment:' + _id, 'consultant:' + d.consultant], async () => {
      need(await User.exists({ ...consultant, _id: d.consultant }));
      const u = need(await User.findById(_id));
      if (u.consultant === d.consultant) return;
      if (u.status === 'active') u.chat = (await Chat.create({ student: u.id, consultant: d.consultant }))._id;
      else u.status = 'pending';
      u.consultant = d.consultant;
      return u.save();
    });
    if (changed) await audit('transfer', c.user.id, _id);
  }
};

export function accounts(route: Route) {
  route('patch', '/me', 'self', 'rename', rename);
  route('get', '/lookup', 'public', 'lookup', lookupName);
  route('post', '/register/consultant', 'public', 'consultant', registerConsultant);
  route('post', '/register/student', 'public', 'student', registerStudent);
  route('post', '/request', 'self', 'lookup', requestConsultant);
  route('post', '/requests/:id', 'consultant', 'decision', decide);
  route('get', '/admin/users', 'admin', 'users', listUsers);
  route('get', '/admin/audit', 'admin', 'page', listAudit);
  route('post', '/admin/users/:id/approve', 'admin', 'empty', approve);
  route('post', '/admin/users/:id/disable', 'admin', 'disable', disable);
  route('post', '/admin/users/:id/reset', 'admin', 'empty', reset);
  route('post', '/admin/transfer', 'admin', 'transfer', transfer);
}
