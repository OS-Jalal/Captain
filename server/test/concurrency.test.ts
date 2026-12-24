import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';
import { shift, levels, today, week } from '@captain/shared';
import { start, password, origin } from './helpers.ts';
import { Chat, User, Exam, Item, Task, Session, Message } from '../src/models.ts';
import { cookieHash } from '../src/sessions.ts';

const rounds = 12;
const statuses = (rows: { status: number }[]) => rows.map(r => r.status).sort();

// Stall just the first driver call. The other HTTP request must complete before we release it.
function gate(t: TestContext, collection: typeof Exam.collection, method: 'findOneAndUpdate' | 'findOne') {
  let enter!: () => void, release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const original = collection[method];
  const mock = t.mock.method(collection, method, new Proxy(original, {
    async apply(target, self, args) {
      mock.mock.restore();
      enter();
      await blocked;
      return Reflect.apply(target, self, args);
    }
  }));
  return async <T>(run: () => Promise<T>) => {
    const timeout = AbortSignal.timeout(4000);
    try {
      return await Promise.race([
        entered.then(run),
        new Promise<never>((_, reject) => timeout.addEventListener('abort', () => reject(Error('request stalled'))))
      ]);
    } finally {
      release();
    }
  };
}

test('parallel HTTP requests', async t => {
  const h = await start(origin, { login: 50, address: 100, lookup: 3 });
  t.after(h.stop);
  const owner = await h.person('owner', 'consultant');
  const other = await h.person('other', 'consultant');
  await h.person('admin', 'admin');
  const kid = await h.person('student', 'student', owner.id);
  const chat = await Chat.create({ student: kid.id, consultant: owner.id });
  await User.updateOne({ _id: kid.id }, { chat: chat.id });
  const a = await h.login('admin'), c = await h.login('owner'), s = await h.login('student');
  const base = '/students/' + kid.id;
  const post = (path: string) => h.request(s.cookie, 'POST', path);
  const exam = async () => {
    const e = new Exam({ student: kid.id, title: 'A', state: 'published', limit: 5,
      questions: [{ prompt: 'Q', options: ['A', 'B'], correct: 1 }], answers: [null] });
    await e.save();
    return base + '/tests/' + e.id;
  };

  await t.test('a blocked detail query does not delay a different user', async t => {
    const path = await exam();
    const during = gate(t, Exam.collection, 'findOne');
    const slow = s.call('GET', path);
    await during(() => c.call('GET', '/overview'));
    await slow;
  });

  await t.test('double start shares deadline and a delayed earlier autosave cannot overwrite a later save', async t => {
    for (let i = 0; i < rounds; i++) {
      const path = await exam();
      const starts = await Promise.all([post(path + '/start'), post(path + '/start')]);
      assert.deepEqual(statuses(starts), [200, 200]);
      assert.ok(starts[0].body.deadline);
      assert.equal(starts[0].body.deadline, starts[1].body.deadline);
      const save = (n: number) => s.call('PUT', path + '/answers', { answers: [n] });
      const during = gate(t, Exam.collection, 'findOneAndUpdate');
      const earlier = save(0);
      await during(() => save(1));
      await earlier;
      assert.deepEqual((await s.call('GET', path)).answers, [1]);
    }
  });

  await t.test('submit scores precisely the committed answers during autosave', async () => {
    for (let i = 0; i < rounds; i++) {
      const path = await exam();
      await s.call('POST', path + '/start');
      const [save, submit] = await Promise.all([
        h.request(s.cookie, 'PUT', path + '/answers', { answers: [1] }), post(path + '/submit')
      ]);
      assert.equal(submit.status, 200);
      assert.ok([200, 409].includes(save.status));
      const result = await s.call('GET', path);
      assert.deepEqual(result.answers, [save.status === 200 ? 1 : null]);
      assert.equal(result.score.plain, save.status === 200 ? 100 : 0);
    }
  });

  await t.test('expiry wins against an in-flight answer write', async t => {
    for (let i = 0; i < rounds; i++) {
      const path = await exam();
      const e = await s.call('POST', path + '/start');
      await s.call('PUT', path + '/answers', { answers: [1] });
      const during = gate(t, Exam.collection, 'findOneAndUpdate');
      const late = h.request(s.cookie, 'PUT', path + '/answers', { answers: [0] });
      await during(async () => {
        await Exam.updateOne({ _id: e._id }, { deadline: new Date(Date.now() - 1) });
        assert.equal((await s.call('GET', path)).score.plain, 100);
      });
      assert.equal((await late).status, 409);
      assert.deepEqual((await s.call('GET', path)).answers, [1]);
    }
  });

  await t.test('one timer start, pause, resume and terminal action take effect', async () => {
    for (let i = 0; i < rounds; i++) {
      for (const action of ['start', 'pause', 'resume', 'finish']) {
        const path = '/timer/' + action;
        const pair = await Promise.all([post(path), post(action === 'finish' && i % 2 ? '/timer/discard' : path)]);
        assert.equal(pair.filter(r => r.status === 200).length, 1);
        assert.ok(pair.some(r => [404, 409].includes(r.status)));
      }
    }
  });

  await t.test('parallel sends deduplicate, positions increase and read cursors never regress', async () => {
    const root = '/chats/' + chat.id;
    for (let i = 0; i < rounds; i++) {
      const send = (clientId: string) => s.call('POST', root + '/messages', { clientId, text: 'Hi' });
      const [one, two, retry] = await Promise.all([send('a' + i), send('b' + i), send('a' + i)]);
      assert.equal(one._id, retry._id);
      assert.deepEqual([one.position, two.position].sort((a,b) => a-b), [2*i+1, 2*i+2]);
      await Promise.all([two, one].map(m => c.call('POST', root + '/read', { position: m.position })));
      assert.equal((await c.call('GET', '/chats'))[0].consultantRead, 2*i+2);
    }
    assert.equal(await Message.countDocuments(), rounds * 2);
  });

  await t.test('revocation disconnects a socket before an in-flight message can notify it', async t => {
    const second = await h.login('owner');
    const socket = io(h.url, { transports: ['websocket'], extraHeaders: { cookie: second.cookie, origin }, reconnection: false });
    t.after(() => { socket.close(); });
    const once = (event: 'connect' | 'disconnect' | 'refresh') => new Promise<void>(resolve => socket.once(event, () => resolve()));
    const send = (clientId: string) => s.call('POST', '/chats/' + chat.id + '/messages', { clientId, text: 'Hi' });
    await once('connect');
    let events = 0;
    socket.on('refresh', () => events++);
    await Promise.all([once('refresh'), send('initial')]);
    const disconnected = once('disconnect');
    const during = gate(t, Message.collection, 'findOne');
    const pending = send('delayed');
    await during(async () => {
      await second.call('POST', '/logout');
      await disconnected;
    });
    await pending;
    assert.equal(events, 1);
  });

  await t.test('competing decisions create exactly one chat on acceptance and none on decline', async () => {
    for (let i = 0; i < rounds; i++) {
      const u = await h.person('wait' + i, 'student', owner.id);
      await User.updateOne({ _id: u.id }, { status: 'pending' });
      const decide = (accept: boolean) => h.request(c.cookie, 'POST', '/requests/' + u.id, { accept });
      const pair = await Promise.all([decide(i % 3 !== 0), decide(i % 3 === 1)]);
      assert.deepEqual(statuses(pair), [200, 404]);
      const winner = pair.find(r => r.status === 200)!.body;
      assert.equal(await Chat.countDocuments({ student: u.id }), winner.status === 'active' ? 1 : 0);
      assert.equal((await User.findById(u.id))!.chat, winner.chat);
    }
  });

  await t.test('transfer against acceptance keeps the current consultant and chat consistent', async () => {
    for (let i = 0; i < rounds; i++) {
      const u = await h.person('move' + i, 'student', owner.id);
      await User.updateOne({ _id: u.id }, { status: 'pending' });
      const [decision] = await Promise.all([
        h.request(c.cookie, 'POST', '/requests/' + u.id, { accept: true }),
        a.call('POST', '/admin/transfer', { students: [u.id], consultant: other.id })
      ]);
      const row = (await User.findById(u.id))!;
      assert.equal(row.consultant, other.id);
      assert.ok([200, 404].includes(decision.status));
      if (decision.status === 200) assert.equal((await Chat.findById(row.chat))!.consultant, other.id);
      else assert.equal(row.status, 'pending');
    }
  });

  await t.test('deleting curriculum cannot strand a new assignment', async () => {
    let parent: string | undefined;
    for (const level of levels.slice(0, 4)) {
      parent = (await Item.create({ level, title: level, parent }))._id;
    }
    for (let i = 0; i < rounds; i++) {
      const lesson = (await Item.create({ level: 'lesson', title: 'lesson' + i, parent }))._id;
      const [create, remove] = await Promise.all([
        h.request(c.cookie, 'POST', base + '/tasks', { lesson, date: today(), order: 0, minutes: 1, questionCount: 0 }),
        h.request(a.cookie, 'DELETE', '/curriculum/' + lesson)
      ]);
      assert.deepEqual([create.status, remove.status], create.status === 200 ? [200, 409] : [404, 200]);
      assert.equal(!!await Task.exists({ lesson }), !!await Item.exists({ _id: lesson }));
    }
  });

  await t.test('disable against student registration cannot leave a disabled owner', async () => {
    for (let i = 0; i < rounds; i++) {
      const u = await h.person('signup' + i, 'consultant');
      const code = 'ABCDEF' + String(i).padStart(6, '0');
      await User.updateOne({ _id: u.id }, { code });
      const [registration, disable] = await Promise.all([
        h.request('', 'POST', '/register/student', { username: 'join' + i, name: 'Student', code, password }),
        h.request(a.cookie, 'POST', '/admin/users/' + u.id + '/disable', { disabled: true })
      ]);
      assert.deepEqual([registration.status, disable.status], registration.status === 200 ? [200, 409] : [404, 200]);
      assert.equal(!!await User.exists({ consultant: u.id }), !(await User.findById(u.id))!.disabled);
    }
  });

  await t.test('reset against login never leaves a session with the old password', async () => {
    for (let i = 0; i < rounds; i++) {
      const u = await h.person('reset' + i, 'student');
      const [login] = await Promise.all([
        h.request('', 'POST', '/login', { username: u.username, password }),
        a.call('POST', '/admin/users/' + u.id + '/reset')
      ]);
      assert.ok([200, 401].includes(login.status));
      if (login.status === 200) await h.client(login.headers.get('set-cookie')!.split(';')[0])('GET', '/me', undefined, 401);
      assert.equal(await Session.countDocuments({ user: u.id }), 0);
    }
  });
});

test('operations and reporting', async t => {
  const h = await start();
  t.after(h.stop);
  const owner = await h.person('owner', 'consultant');
  const kid = await h.person('member', 'student', owner.id);
  const c = await h.login('owner'), s = await h.login('member');
  await t.test('seven idle days, five minute touch interval and absolute cap', async () => {
    const hash = cookieHash(s.cookie, 'captain');
    const session = async () => (await Session.findOne({ hash }))!;
    const day = 86400000;
    const initial = await session();
    assert.ok(Math.abs(+initial.expires - +initial.created - 7 * day) < 1000);
    await s.call('GET', '/me');
    const activity = async () => +(await User.findById(kid.id))!.lastActivity!;
    const first = await activity();
    await s.call('GET', '/me');
    assert.equal(await activity(), first);
    assert.equal(+(await session()).expires, +initial.expires);
    await Session.updateOne({ hash }, { expires: new Date(+initial.expires - 301000) });
    await User.updateOne({ _id: kid.id }, { lastActivity: new Date(first - 301000) });
    await s.call('GET', '/me');
    assert.ok(await activity() > first);
    assert.ok(+(await session()).expires > +initial.expires);
    const created = new Date(Date.now() - 29 * day);
    await Session.updateOne({ hash }, { created, expires: new Date(Date.now() + 60000) });
    await s.call('GET', '/me');
    assert.equal(+(await session()).expires, +created + 30 * day);
  });

  await t.test('request logs include duration and route template without path or query values', async t => {
    const logs = t.mock.method(console, 'info', () => {});
    await s.call('GET', '/students/' + kid.id + '/tests?private=secret', undefined, 400);
    await s.call('GET', '/unknown-secret', undefined, 404);
    const [known, missing] = logs.mock.calls.map(call => JSON.parse(call.arguments[0]));
    assert.equal(known.method, 'GET');
    assert.equal(known.route, '/api/students/:student/tests');
    assert.ok(Number.isFinite(known.durationMs) && known.durationMs >= 0);
    assert.equal(missing.route, null);
    assert.ok(!JSON.stringify([known, missing]).includes('secret'));
    assert.ok(!JSON.stringify(known).includes(kid.id));
  });

  await t.test('overview and today roll over at Tehran Saturday midnight and ignore tasks older than seven days', async t => {
    const date = shift(week(today()), 7);
    const midnight = Date.parse(shift(date, -1) + 'T20:30:00Z');
    await Session.updateMany({}, { created: new Date(midnight - 86400000), expires: new Date(midnight + 86400000) });
    for (const offset of [-8, -7, -1, 0, 1, 6]) {
      await Task.create({ student: kid.id, lesson: 'math', date: shift(date, offset) });
    }
    const now = t.mock.method(Date, 'now', () => midnight - 1);
    const report = async () => (await c.call('GET', '/overview')).students[0];
    assert.equal((await s.call('GET', '/today')).date, shift(date, -1));
    assert.equal((await report()).planned, 2);
    now.mock.mockImplementation(() => midnight);
    const current = await s.call('GET', '/today');
    assert.equal(current.date, date);
    assert.equal(current.overdue.length, 2);
    const saturday = await report();
    assert.equal(saturday.planned, 3);
    assert.equal(saturday.overdue, 2);
    await Task.updateMany({ date: mongoose.trusted({ $in: [shift(date, -7), shift(date, -1)] }) }, { done: true });
    const cleared = await report();
    assert.equal(cleared.overdue, 0);
    assert.ok(!cleared.reasons.includes('overdue'));
  });

  await t.test('health returns 503 while disconnected', async () => {
    assert.deepEqual(await h.client('')('GET', '/health'), { ok: true });
    await mongoose.disconnect();
    assert.deepEqual(await h.client('')('GET', '/health', undefined, 503), { ok: false });
  });
});
