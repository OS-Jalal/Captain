import test from 'node:test';
import assert from 'node:assert/strict';

function once(s: ReturnType<typeof io>, event: 'disconnect' | 'connect_error' | 'connect' | 'refresh') {
  return new Promise<void>(resolve => s.once(event, () => resolve()));
}
import { io } from 'socket.io-client';
import { start, origin, password } from './helpers.ts';
import { routes } from '../src/app.ts';
import { Session, User, Chat } from '../src/models.ts';
import { cookieHash, random } from '../src/sessions.ts';
import type { Access } from '../src/core.ts';
test('route access matrix', async t => {
  const h = await start();
  t.after(h.stop);
  const consultant = await h.person('coach', 'consultant');
  const owner = await h.person('owner', 'consultant');
  const student = await h.person('pupil', 'student', owner.id);
  const other = await h.person('other', 'student', consultant.id);
  const pending = await h.person('waiting', 'consultant');
  pending.status = 'pending';
  await pending.save();
  await h.person('admin', 'admin');
  const chat = await Chat.create({ student: student.id, consultant: owner.id });
  await User.updateOne({ _id: student.id }, { chat: chat.id });
  const admin = await h.login('admin'), coach = await h.login('coach'), kid = await h.login('other'), waiting = await h.login('waiting');
  const cases: { method: string, path: string, role: Access; }[] = [];
  routes.forEach(register => register((method, path, role) => {
    cases.push({ method: method.toUpperCase(), path, role });
  }));
  for (const { method, path, role } of cases) {
    if (role === 'public') continue;
    const target = path.replace(':student', student.id).replace(':id', path.startsWith('/chats') ? chat.id : student.id);
    await h.client('')(method, target, undefined, 401);
    if (role === 'self') {
      if (path === '/curriculum') await waiting.call(method, target, undefined, 404);
      continue;
    }
    await waiting.call(method, target, undefined, 404);
    await (role === 'admin' ? kid : admin).call(method, target, undefined, 404);
    if (path.includes(':student') || path.startsWith('/chats/:id')) {
      const data = method === 'POST' ? path.endsWith('/read') ? { position: 1 } : { text: 'hi', clientId: 'x' } : undefined;
      if (role !== 'student') await coach.call(method, target, data, 404);
      if (role !== 'consultant') await kid.call(method, target, data, 404);
    }
  }
  await coach.call('POST', '/requests/' + student.id, { accept: true }, 404);
  await kid.call('DELETE', '/sessions/' + (await coach.call('GET', '/sessions'))[0]._id, undefined, 404);
  await waiting.call('GET', '/me');
  assert.equal(other.consultant, consultant.id);
});
test('cookies, socket revocation, password changes and origin', { timeout: 30000 }, async t => {
  const h = await start();
  t.after(h.stop);
  const u = await h.person('coach', 'consultant');
  await h.person('root', 'admin');
  const a = await h.login('root'), c = await h.login('coach'), second = await h.login('coach');
  const hash = cookieHash(c.cookie, 'captain');
  const session = await Session.findOne({ hash });
  assert.ok(session);
  assert.ok(!JSON.stringify(session).includes(c.cookie.split('=')[1]));
  for (const method of ['POST', 'PATCH', 'DELETE', 'PUT']) {
    for (const headers of [{ origin: 'https://invalid.test' }, { 'sec-fetch-site': 'same-site' }] as Record<string, string>[]) {
      assert.equal((await h.request(c.cookie, method, '/logout', undefined, headers)).status, 403);
    }
  }
  function socket(cookie: string, source = origin) {
    const s = io(h.url, {
      transports: ['websocket'],
      extraHeaders: { cookie, origin: source },
      reconnection: false,
      forceNew: true,
      timeout: 3000
    });
    t.after(() => {
      s.close();
    });
    return s;
  }
  await once(socket(c.cookie, 'https://invalid.test'), 'connect_error');
  const live = socket(c.cookie);
  await once(live, 'connect');
  let events = 0;
  live.on('refresh', () => events++);
  const member = await h.person('member', 'student', u.id);
  const channel = await Chat.create({ student: member.id, consultant: u.id });
  await User.updateOne({ _id: member.id }, { chat: channel.id });
  const sender = await h.login('member');
  const send = (clientId: string) => sender.call('POST', '/chats/' + channel.id + '/messages', {clientId, text:'Hi'});
  await Promise.all([once(live, 'refresh'), send('first')]);
  assert.equal(events, 1);
  const disconnect = once(live, 'disconnect');
  await second.call('DELETE', '/sessions/' + session._id);
  await disconnect;
  await c.call('GET', '/me', undefined, 401);
  await once(socket(c.cookie), 'connect_error');
  await send('second');
  assert.equal(events, 1);
  const third = await h.login('coach');
  await second.call('POST', '/logout-others');
  await third.call('GET', '/me', undefined, 401);
  const reset = await a.call('POST', '/admin/users/' + u.id + '/reset');
  await second.call('GET', '/me', undefined, 401);
  const forced = await h.login('coach', reset.password);
  assert.equal(forced.user.forced, true);
  await forced.call('GET', '/overview', undefined, 403);
  await forced.call('POST', '/password', { current: reset.password, password: 'Coach' + password }, 400);
  const changed = await h.request(forced.cookie, 'POST', '/password', { current: reset.password, password });
  assert.equal(changed.status, 200);
  assert.match(changed.headers.get('set-cookie')!, /HttpOnly; SameSite=Strict/);
  assert.notEqual(changed.headers.get('set-cookie')!.split(';')[0], forced.cookie);
  await forced.call('GET', '/me', undefined, 401);
  const rotated = changed.headers.get('set-cookie')!.split(';')[0];
  await h.client(rotated)('GET', '/overview');
  await Session.updateOne({ hash: cookieHash(rotated, 'captain') }, { expires: new Date(0) });
  await h.client(rotated)('GET', '/me', undefined, 401);
  const audit = JSON.stringify(await a.call('GET', '/admin/audit'));
  assert.ok(!audit.includes(password) && !audit.includes(reset.password) && !audit.includes(hash));
  const current = socket(sender.cookie);
  await once(current, 'connect');
  const disabled = once(current, 'disconnect');
  await a.call('POST', '/admin/users/' + member.id + '/disable', { disabled: true });
  await sender.call('GET', '/me', undefined, 401);
  await disabled;
  await a.call('POST', '/logout');
  await a.call('GET', '/me', undefined, 401);
});
test('failure budgets and strict inputs', async t => {
  const h = await start();
  t.after(h.stop);
  await h.person('known', 'consultant');
  const bad = (username: string) => h.request('', 'POST', '/login', { username, password: random() });
  const first = await bad('known');
  assert.equal(first.status, 401);
  assert.deepEqual((await bad('missing')).body, first.body);
  await bad('known');
  const limited = await bad('KNOWN');
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.has('retry-after'));
  for (let i = 0; i < 6; i++) assert.equal((await bad('known')).status, 429);
  assert.equal((await bad('another')).status, 401);
  await bad('third');
  assert.equal((await bad('fourth')).status, 401);
  assert.equal((await bad('fifth')).status, 429);
  for (let i = 0; i < 4; i++) await h.client('')('GET', '/lookup?code=abc', undefined, i === 3 ? 429 : 404);
  const pub = h.client('');
  await pub('POST', '/register/student', { name: 'name', username: 'name', password, code: { $ne: '' } }, 400);
  await pub('POST', '/register/consultant', { name: 'name', username: 'name', password, role: 'admin' }, 400);
  await pub('POST', '/register/consultant', { name: 'a'.repeat(70000) }, 413);
  const invalid = await pub('POST', '/register/consultant', { name: 'name', username: 'name', password: 'NaMe' + password }, 400);
  assert.equal(invalid.code, 'PASSWORD_USERNAME');
});

test('HTTPS host cookie, rotation, absolute expiry and response headers', async t => {
  const h = await start('https://localhost');
  t.after(h.stop);
  await h.person('admin', 'admin');
  const first = await h.login('admin');
  const r = await h.request(first.cookie, 'POST', '/login', {username: 'admin', password});
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie')!, /^__Host-captain=.*HttpOnly; Secure; SameSite=Strict/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy')!, /wss:\/\/localhost/);
  assert.ok(r.headers.has('x-request-id'));
  await first.call('GET', '/me', undefined, 401);
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  await Session.updateOne({}, {created: new Date(0)});
  await h.client(cookie)('GET','/me',undefined,401);
});
