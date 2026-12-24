import test from 'node:test';
import assert from 'node:assert/strict';
import { today, week, shift, levels } from '@captain/shared';
import { start, password, origin } from './helpers.ts';
import { Exam, Study } from '../src/models.ts';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';

function once(socket: ReturnType<typeof io>, event: 'connect' | 'refresh') {
  return new Promise<void>(resolve => socket.once(event, () => resolve()));
}

test('account, planning and study API', async t => {
  const h = await start();
  t.after(h.stop);
  const pub = h.client('');
  await h.person('admin', 'admin');
  const a = (await h.login('admin')).call;
  const profile = (name: string) => ({ name, username: name, password });
  const owner = await pub('POST', '/register/consultant', profile('owner'));
  const ownerSession = await h.login('owner'), coach = ownerSession.call;
  const admin = '/admin/users/' + owner._id;
  await t.test('pending consultant needs approval before lookup', async () => {
    await coach('GET', '/overview', undefined, 404);
    await a('POST', admin + '/approve');
    assert.deepEqual(await pub('GET', '/lookup?code=' + owner.code), { name: 'owner' });
  });
  const kid = await pub('POST', '/register/student', { ...profile('pupil'), code: owner.code });
  const s = (await h.login('pupil')).call;
  const decision = '/requests/' + kid._id;
  await t.test('declined students may request again', async () => {
    await coach('POST', decision, { accept: false });
    await s('POST', '/request', { code: owner.code });
  });
  const accepted = await coach('POST', decision, { accept: true });
  await t.test('assigned consultant cannot be disabled', async () => {
    await a('POST', admin + '/disable', { disabled: true }, 409);
  });
  const base = '/students/' + kid._id, root = base + '/tasks', date = today(), range = '?from=' + date + '&to=' + date;
  let parent: string | undefined;
  const ids: string[] = [];
  for (const level of levels) {
    parent = (await a('POST', '/curriculum', { level, title: level, parent }))._id;
    ids.push(parent!);
  }
  const lesson = ids[4];
  const task = { order: 0, date, lesson, subtopic: parent, minutes: 25, questionCount: 5 };
  const one = root + '/' + (await coach('POST', root, task))._id;
  const result = { correct: 3, wrong: 1, done: true };
  await Promise.all([coach('PATCH', one, { minutes: 40 }), s('PUT', one + '/result', result)]);
  const [row] = await s('GET', root + range);
  await t.test('concurrent edits preserve results and enforce counts and deletion guard', async () => {
    assert.equal(row.minutes, 40);
    assert.equal(row.correct, 3);
    await coach('PATCH', one, { questionCount: 3 }, 409);
    await s('PUT', one + '/result', { ...result, wrong: 4 }, 409);
    await coach('DELETE', one, undefined, 409);
  });
  await t.test('parallel week copies share a snapshot', async () => {
    const copy = () => coach('POST', root + '/copy-week', { from: week(date), to: shift(week(date), 7), key: 'retry' });
    const copies = await Promise.all([copy(), copy()]);
    assert.deepEqual(copies[0], copies[1]);
  });
  const dup = await coach('POST', one + '/duplicate', { date, order: 1 });
  await t.test('duplicate clears results and appears in overdue after rescheduling', async () => {
    assert.equal(dup.correct, 0);
    await coach('PATCH', root + '/' + dup._id, { date: shift(date, -1), order: 2 });
    assert.equal((await s('GET', '/today')).overdue.length, 1);
  });
  await t.test('curriculum usage counts prevent deletion', async () => {
    const usage = await a('DELETE', '/curriculum/' + lesson, undefined, 409);
    assert.equal(usage.fields.children, 1);
    assert.equal(usage.fields.tasks, 3);
  });
  await t.test('curriculum enforces parent levels', async () => {
    const unused = await a('POST', '/curriculum', { level: 'chapter', title: 'Unused', parent: ids[2] });
    await a('PATCH', '/curriculum/' + unused._id, { parent: ids[0] }, 404);
    await a('DELETE', '/curriculum/' + unused._id);
  });
  await t.test('archive blocks new references and retains historical tasks', async () => {
    await a('PATCH', '/curriculum/' + lesson, { archived: true });
    await coach('POST', root, task, 404);
    await a('POST', '/curriculum', { level: 'subtopic', title: 'New', parent: lesson }, 404);
    assert.ok((await s('GET', '/curriculum')).some((i: { _id: string, archived: boolean }) => i._id === lesson && i.archived));
    assert.equal((await s('GET', root + range))[0].lesson, lesson);
    await a('PATCH', '/curriculum/' + lesson, { archived: false });
  });
  const student = await h.login('pupil');
  await t.test('one open timer, six hour cap and discard', async () => {
    const timer = () => h.request(student.cookie, 'POST', '/timer/start', { task: row._id });
    assert.deepEqual((await Promise.all([timer(), timer()])).map(r => r.status).sort(), [200, 409]);
    await s('POST', '/timer/pause');
    await s('POST', '/timer/resume');
    await Study.updateOne({ running: true }, { since: Date.now() - 3e7 });
    assert.equal((await s('POST', '/timer/finish')).minutes, 360);
    await s('POST', '/timer/start');
    await s('POST', '/timer/discard');
    assert.equal((await s('GET', '/today')).timer, null);
  });
  await t.test('manual entries respect limits and allow removal', async () => {
    await s('POST', base + '/study', { date, minutes: 361 }, 400);
    const manual = await s('POST', base + '/study', { date, minutes: 50 });
    assert.equal((await coach('GET', base + '/study' + range)).length, 2);
    await s('DELETE', base + '/study/' + manual._id);
  });
  const tests = base + '/tests', q = { prompt: 'سوال'.repeat(500), options: ['a', 'b', 'c'], correct: 1, explanation: 'why' };
  const draft = { title: 'Exam', lesson, questions: [q], limit: 10 };
  const test = tests + '/' + (await coach('POST', tests, { ...draft, questions: Array(100).fill(q) }))._id;
  await t.test('draft hidden from lists, detail and today', async () => {
    assert.deepEqual(await s('GET', tests), []);
    await s('GET', test, undefined, 404);
    assert.deepEqual((await s('GET', '/today')).tests, []);
    assert.equal((await coach('GET', test)).questions.length, 100);
    await coach('PUT', test, draft);
  });
  await t.test('summaries omit questions and open detail hides keys', async () => {
    await coach('POST', test + '/publish');
    await coach('POST', test + '/withdraw');
    await coach('POST', test + '/publish');
    assert.equal((await s('GET', tests))[0].questions, undefined);
    assert.equal((await s('GET', test)).questions, undefined);
    for (const v of [await s('POST', test + '/start'), await s('GET', test), (await s('GET', '/today')).tests[0]]) {
      assert.deepEqual(Object.keys(v.questions[0]).sort(), ['options', 'prompt']);
    }
    for (const call of [s, coach]) {
      const [summary] = await call('GET', tests);
      assert.equal(summary.questionCount, 1);
      assert.ok(!('questions' in summary || 'answers' in summary));
    }
  });
  await t.test('invalid options rejected and answered tests cannot be withdrawn', async () => {
    await s('PUT', test + '/answers', { answers: [3] }, 400);
    await s('PUT', test + '/answers', { answers: [0] });
    await coach('POST', test + '/withdraw', undefined, 409);
  });
  await t.test('submit scores once', async () => {
    const submit = () => h.request(student.cookie, 'POST', test + '/submit');
    const submitted = await Promise.all([submit(), submit()]);
    assert.deepEqual(submitted.map(r => r.status).sort(), [200, 409]);
    assert.equal(submitted.find(r => r.status === 200)!.body.score.iranian, -50);
  });
  await t.test('key correction updates stored score and student detail', async () => {
    assert.equal((await coach('POST', test + '/correct', { key: [0] })).score.plain, 100);
    const corrected = await s('GET', test);
    assert.equal(corrected.questions[0].correct, 0);
    assert.equal(corrected.corrected, true);
    assert.equal(corrected.score.plain, 100);
  });
  const timed = await coach('POST', tests, draft), path = tests + '/' + timed._id;
  await t.test('expiry grades saved answers and rejects late writes', async () => {
    await coach('POST', path + '/publish');
    await s('POST', path + '/start');
    await s('PUT', path + '/answers', { answers: [1] });
    await Exam.updateOne({ _id: timed._id }, { deadline: new Date(Date.now() - 100) });
    await s('PUT', path + '/answers', { answers: [0] }, 409);
    assert.equal((await Exam.findById(timed._id))!.score.plain, 100);
  });
  await t.test('progress includes practice, tests and previous period', async () => {
    const progress = await s('GET', base + '/progress' + range);
    assert.equal(progress.current.mastery[0].answers, 6);
    assert.equal(progress.current.daily[date], 360);
    assert.equal(progress.previous.planned, 1);
  });
  await t.test('unstarted overdue test submits blank', async () => {
    const overdue = await coach('POST', tests, draft);
    await coach('POST', tests + '/' + overdue._id + '/publish');
    await Exam.updateOne({ _id: overdue._id }, { due: shift(date, -1) });
    assert.equal((await s('GET', '/today')).tests.length, 0);
    assert.equal((await Exam.findById(overdue._id))!.score.correct, 0);
  });
  await t.test('task test references must exist', async () => {
    await coach('POST', root, { ...task, test: timed._id });
    await coach('POST', root, { ...task, test: row._id }, 404);
  });
  const messages = '/chats/' + accepted.chat + '/messages';
  await t.test('message retries, unread cursors and pagination', async () => {
    await s('POST', messages, { clientId: 'invalid', text: 'Hi', task: timed._id }, 404);
    const message = () => s('POST', messages, { clientId: 'same', text: 'Hi', task: row._id });
    const [first, retry] = await Promise.all([message(), message()]);
    assert.equal(first._id, retry._id);
    assert.equal((await coach('GET', '/overview')).students[0].unread, 1);
    await coach('POST', '/chats/' + accepted.chat + '/read', { position: 1 });
    assert.equal((await coach('GET', '/chats'))[0].unread, 0);
    await coach('POST', messages, { text: 'Hi', clientId: 'same', test: timed._id });
    assert.equal((await s('GET', messages + '?after=1')).length, 1);
    assert.equal((await s('GET', messages + '?before=2')).length, 1);
    assert.equal((await s('GET', '/today')).unread, 1);
  });
  await t.test('overview query count stays constant as roster grows', async () => {
    async function queries() {
      let n = 0;
      mongoose.set('debug', () => n++);
      try {
        await coach('GET', '/overview');
      } finally {
        mongoose.set('debug', false);
      }
      return n;
    }
    const n = await queries();
    await Promise.all(Array.from({ length: 20 }, (_, i) => h.person('more' + i, 'student', owner._id)));
    assert.ok(n > 0);
    assert.equal(await queries(), n);
    await mongoose.model('User').deleteMany({ username: /^more/ });
  });
  const extra = await h.person('extra', 'student', owner._id);
  await t.test('transfer removes task, chat and live access from previous consultant', async () => {
    const other = await h.person('second', 'consultant');
    const live = io(h.url, { transports: ['websocket'], extraHeaders: { cookie: ownerSession.cookie, origin }, reconnection: false });
    t.after(() => { live.close(); });
    await once(live, 'connect');
    let events = 0;
    live.on('refresh', () => events++);
    await Promise.all([once(live, 'refresh'), s('POST', messages, { clientId: 'before', text: 'old' })]);
    await a('POST', '/admin/transfer', { students: [kid._id, extra._id], consultant: other.id });
    await coach('GET', root + range, undefined, 404);
    await coach('PATCH', one, { minutes: 1 }, 404);
    await coach('GET', messages, undefined, 404);
    await coach('POST', messages, { clientId: 'no', text: 'no' }, 404);
    const current = (await s('GET', '/me')).chat;
    await s('POST', '/chats/' + current + '/messages', { clientId: 'after', text: 'new' });
    const next = (await h.login('second')).call;
    assert.notEqual((await next('GET', '/chats'))[0]._id, accepted.chat);
    await next('GET', messages, undefined, 404);
    assert.equal((await s('GET', messages)).length, 3);
    assert.equal(events, 1);
    await s('POST', messages, { clientId: 'no', text: 'no' }, 404);
    await next('DELETE', one + '?force=true');
  });
  await t.test('disable revokes sessions and enable restores listing', async () => {
    await a('POST', admin + '/disable', { disabled: true });
    await coach('GET', '/me', undefined, 401);
    await a('POST', admin + '/disable', { disabled: false });
    assert.equal((await a('GET', '/admin/users?q=own&role=consultant&status=active&page=1')).total, 1);
  });
  assert.ok((await a('GET', '/admin/audit')).length);
});
