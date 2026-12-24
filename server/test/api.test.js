import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { User } from '../src/models/user.js';
import { start, PASSWORD } from './helpers.js';

let app, call, admin, c1, c2, s1, s2;
const ids = {};

before(async () => {
  app = await start();
  call = app.call;
  admin = await app.admin();
  c1 = await app.consultant('advisor.one');
  c2 = await app.consultant('advisor.two');
  s1 = await app.student('student.one', c1.user.code);
  s2 = await app.student('student.two', c2.user.code);
});
after(() => app?.stop());

const get = (path, who) => call('GET', path, { token: who?.token });
const post = (path, who, body) => call('POST', path, { token: who?.token, body });
const put = (path, who, body) => call('PUT', path, { token: who?.token, body });

test('registration checks its input and never returns the password', async () => {
  for (const change of [{ password: 'a' }, { password: 'alllowercase1' }, { phone: '1' }, { gradeNumber: 9 }, { major: 'x' }, { username: 'a b' }]) {
    const res = await post('/api/auth/register/consultant', null, { ...app.person('someone'), ...change });
    assert.equal(res.status, 400, JSON.stringify(change));
  }
  assert.equal(c1.user.password, undefined);
  assert.match(c1.user.code, /^B12R\d{3}$/);
  assert.equal(s1.user.consultant, c1.user.id);
  assert.equal((await post('/api/auth/register/consultant', null, app.person('Advisor.One'))).status, 409);
  assert.equal((await post('/api/auth/register/student', null, { ...app.person('x.y.z'), consultantCode: 'NOPE' })).status, 400);
});

test('a role cannot be chosen by the client', async () => {
  const res = await post('/api/auth/register/consultant', null, { ...app.person('sneaky'), role: 'admin' });
  assert.equal(res.body.user.role, 'consultant');
});

test('codes stay unique when people register at the same time', async () => {
  const people = await Promise.all(Array.from({ length: 8 }, (_, i) => app.consultant(`parallel${i}`)));
  assert.equal(new Set(people.map((p) => p.user.code)).size, 8);
});

test('login rejects wrong passwords and query objects', async () => {
  const login = (body) => post('/api/auth/login', null, body);
  assert.equal((await login({ username: 'STUDENT.ONE', password: PASSWORD })).status, 200);
  assert.equal((await login({ username: 'student.one', password: 'wrong' })).status, 401);
  assert.equal((await login({ username: 'nobody', password: 'wrong' })).status, 401);
  assert.equal((await login({ username: { $ne: null }, password: PASSWORD })).status, 400);
});

test('protected routes need a valid token and the right role', async () => {
  assert.equal((await get('/api/users/profile')).status, 401);
  assert.equal((await get('/api/users/profile', { token: 'broken' })).status, 401);
  assert.equal((await get('/api/users', c1)).status, 403);
  assert.equal((await post('/api/categories', s1, { name: 'x' })).status, 403);
  assert.equal((await get('/api/consultants/students', s1)).status, 403);
  assert.equal((await get('/api/nothing-here', s1)).status, 404);
});

test('admin builds the curriculum down to the subtopic', async () => {
  let parent;
  for (const [path, body, key] of [
    ['categories', { name: 'Maths' }, 'categoryId'],
    ['grades', { number: 12 }, 'gradeId'],
    ['books', { title: 'Calculus' }, 'bookId'],
    ['chapters', { title: 'Functions' }, 'chapterId'],
    ['lessons', { title: 'Graphs' }, 'lessonId'],
    ['subtopics', { title: 'Shifts' }, 'subtopicId'],
  ]) {
    const res = await post(`/api/${path}`, admin, { ...body, ...parent });
    assert.equal(res.status, 201, `${path}: ${JSON.stringify(res.body)}`);
    ids[path] = res.body.id;
    parent = { [key]: res.body.id };
    assert.equal((await get(`/api/${path}`, s1)).body.length, 1);
  }
  ids.otherBook = (await post('/api/books', admin, { title: 'Physics', gradeId: ids.grades })).body.id;
  assert.equal((await post('/api/books', admin, { title: 'Physics', gradeId: ids.grades })).status, 409);
  assert.equal((await post('/api/books', admin, { title: 'Lost', gradeId: 'f'.repeat(24) })).status, 404);
  assert.equal((await get(`/api/chapters?bookId=${ids.otherBook}`, s1)).body.length, 0);
  assert.equal((await get('/api/curriculum', s1)).body.lessons[0].title, 'Graphs');
});

test('curriculum items can be renamed, and deleted only when unused', async () => {
  assert.equal((await put(`/api/lessons/${ids.lessons}`, admin, { title: 'Graph shifts' })).body.title, 'Graph shifts');
  assert.equal((await call('DELETE', `/api/books/${ids.books}`, { token: admin.token })).status, 409);
  assert.equal((await call('DELETE', `/api/subtopics/${ids.subtopics}`, { token: admin.token })).status, 204);
});

test('a consultant plans the week and the student completes a task', async () => {
  const task = { bookId: ids.books, lessonId: ids.lessons, time: 90, testCount: 20 };
  const plan = (who, studentId, tasks, day = 'Saturday') => post('/api/schedules', who, { studentId, schedules: [{ day, tasks }] });
  assert.equal((await plan(c2, s1.user.id, [task])).status, 404);
  assert.equal((await plan(s1, s1.user.id, [task])).status, 403);
  assert.equal((await plan(c1, s1.user.id, [{ ...task, bookId: ids.otherBook }])).status, 400);
  assert.equal((await plan(c1, s1.user.id, [task], 'Someday')).status, 400);

  await plan(c1, s1.user.id, [task]);
  const week = (await plan(c1, s1.user.id, [task, { ...task, time: 45 }])).body;
  assert.equal(week.length, 7);
  assert.equal(week[0].tasks.length, 2, 'planning a day again replaces it');
  assert.equal(week[0].tasks[0].lesson.title, 'Graph shifts');

  const update = (who, extra) => put('/api/schedules/update-task', who, { scheduleId: week[0].id, taskId: week[0].tasks[0].id, completed: true, ...extra });
  assert.equal((await update(s2)).status, 404);
  assert.equal((await update(s1, { correctAnswers: 15, wrongAnswers: 6 })).status, 400);
  const done = await update(s1, { correctAnswers: 15, wrongAnswers: 3 });
  assert.equal(done.body[0].tasks[0].completed, true);
  const kept = (await plan(c1, s1.user.id, [{ ...task, id: week[0].tasks[0].id, time: 60 }, { ...task, time: 45 }])).body[0].tasks;
  assert.deepEqual([kept[0].id, kept[0].completed, kept[0].correctAnswers, kept[0].time], [week[0].tasks[0].id, true, 15, 60], 'editing a plan keeps recorded results');
  assert.equal(kept[1].completed, false);
  assert.equal((await get(`/api/schedules/${s1.user.id}`, s2)).status, 404);
  assert.equal((await get(`/api/schedules/${s1.user.id}`, c1)).body[0].tasks[0].correctAnswers, 15);
  assert.equal((await call('DELETE', `/api/lessons/${ids.lessons}`, { token: admin.token })).status, 409);
});

test('answers stay hidden until the test is submitted, once', async () => {
  const questions = [1, 0, 1].map((correctAnswer) => ({ question: 'q', options: ['a', 'b'], correctAnswer }));
  const make = (who, qs = questions) => post('/api/tests', who, { title: 't', studentId: s1.user.id, questions: qs });
  assert.equal((await make(c2)).status, 404);
  assert.equal((await make(c1, [{ ...questions[0], correctAnswer: 2 }])).status, 400);
  const { body: created } = await make(c1);

  const [open] = (await get('/api/tests/my-tests', s1)).body;
  assert.ok(!JSON.stringify(open).includes('correctAnswer'));
  const submit = (who, answers) => post('/api/tests/submit', who, { testId: created.id, answers });
  assert.equal((await submit(s2, [1, 1, 1])).status, 404);
  assert.equal((await submit(s1, [1])).status, 400);
  const both = await Promise.all([submit(s1, [1, 1, null]), submit(s1, [1, 0, 1])]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const [closed] = (await get('/api/tests/my-tests', s1)).body;
  assert.equal(closed.questions[0].correctAnswer, 1);
  assert.equal((await get(`/api/tests/student/${s1.user.id}`, c2)).status, 404);
});

test('a blank answer counts as neither right nor wrong', async () => {
  const { body } = await post('/api/tests', c2, { title: 't', studentId: s2.user.id, questions: Array(3).fill({ question: 'q', options: ['a', 'b'], correctAnswer: 0 }) });
  const res = await post('/api/tests/submit', s2, { testId: body.id, answers: [0, 1, null] });
  assert.deepEqual([res.body.correct, res.body.result, res.body.answers], [1, 33.3, [0, 1, null]]);
  const { testStats, averageTestScore } = (await get(`/api/progress/${s2.user.id}`, c2)).body;
  assert.deepEqual(testStats, { totalTests: 1, submittedTests: 1, correctAnswers: 1, wrongAnswers: 1 });
  assert.equal(averageTestScore, 33.3);
});

test('daily study is stored once per day and feeds the progress report', async () => {
  const save = (body) => put('/api/daily-study', s1, body);
  assert.equal((await save({ date: '2026-02-30', completedBoxes: 1, totalBoxes: 2 })).status, 400);
  assert.equal((await save({ date: '2026-12-01', completedBoxes: 3, totalBoxes: 2 })).status, 400);
  await save({ date: '2026-12-01', completedBoxes: 1, totalBoxes: 4 });
  await save({ date: '2026-12-01', completedBoxes: 3, totalBoxes: 4 });
  assert.deepEqual((await get('/api/daily-study', s1)).body, [{ date: '2026-12-01', completedBoxes: 3, totalBoxes: 4 }]);

  const report = (await get(`/api/progress/${s1.user.id}`, c1)).body;
  assert.equal(report.totalCompletedBoxes, 3);
  assert.deepEqual(report.tasks, { total: 2, completed: 1 });
  assert.equal((await get(`/api/progress/${s1.user.id}`, c2)).status, 404);
  assert.equal((await get(`/api/progress/${s1.user.id}`, s1)).status, 200);
  const students = (await get('/api/consultants/students', c1)).body;
  assert.deepEqual(students.map((s) => s.username), ['student.one']);
});

const listen = (token) =>
  new Promise((resolve, reject) => {
    const socket = connect(app.url, { auth: { token }, reconnection: false });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });

test('a chat is private to the student and their consultant', async () => {
  const chat = (await post('/api/chats', s1)).body;
  assert.equal((await post('/api/chats', c1, { studentId: s1.user.id })).body.id, chat.id);
  assert.equal((await post('/api/chats', c2, { studentId: s1.user.id })).status, 404);
  assert.equal((await post('/api/chats', c1)).status, 400);
  assert.equal((await post('/api/chats/message', s2, { chatId: chat.id, message: 'hi' })).status, 404);

  await assert.rejects(listen(undefined), /sign in/);
  const [mine, other] = [await listen(c1.token), await listen(s2.token)];
  let leaked = false;
  other.on('messageReceived', () => (leaked = true));
  mine.on('messageReceived', (m) => m.message !== 'hello' && (leaked = true));
  const received = new Promise((done) => mine.once('messageReceived', done));
  other.emit('joinChat', { chatId: chat.id });
  other.emit('newMessage', { chatId: chat.id, message: 'forged' });
  await post('/api/chats/message', s1, { chatId: chat.id, message: 'hello' });
  assert.equal((await received).senderId, s1.user.id);
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(leaked, false);
  mine.close();
  other.close();

  assert.equal((await get(`/api/chats/${chat.id}/messages`, s2)).status, 404);
  assert.equal((await get(`/api/chats/${chat.id}/messages`, c1)).body.length, 1);
  assert.equal((await get('/api/chats', c1)).body[0].lastMessage.message, 'hello');
});

test('changing the password needs the current one and ends other sessions', async () => {
  assert.equal((await put('/api/users/profile', s1, { password: 'Hacked123' })).status, 400);
  assert.equal((await put('/api/users/profile', s1, { name: 'New name' })).body.name, 'New name');
  const change = (currentPassword) => put('/api/password', s1, { currentPassword, newPassword: 'Another123' });
  assert.equal((await change('wrong')).status, 400);
  const socket = await listen(s1.token);
  const closed = new Promise((done) => socket.once('disconnect', done));
  const res = await change(PASSWORD);
  assert.equal(res.status, 200);
  await closed;
  assert.equal((await get('/api/users/profile', s1)).status, 401);
  assert.equal((await get('/api/users/profile', res.body)).status, 200);
});

test('an admin can disable an account', async () => {
  const res = await call('PATCH', `/api/users/${s2.user.id}`, { token: admin.token, body: { active: false } });
  assert.equal(res.body.active, false);
  assert.equal((await get('/api/users/profile', s2)).status, 401);
  assert.equal((await post('/api/auth/login', null, { username: 'student.two', password: PASSWORD })).status, 401);
  assert.equal((await call('PATCH', `/api/users/${admin.user.id}`, { token: admin.token, body: { active: false } })).status, 400);
  assert.ok((await get('/api/users', admin)).body.every((u) => !('password' in u)));
});

test('unexpected errors do not reveal details', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(User, 'find', () => {
    throw new Error('secret detail');
  });
  const res = await get('/api/users', admin);
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { message: 'Internal server error' });
});

test('other origins get no CORS permission', async () => {
  const origin = async (value) => (await fetch(`${app.url}/api/health`, { headers: { origin: value } })).headers.get('access-control-allow-origin');
  assert.equal(await origin('http://web.test'), 'http://web.test');
  assert.equal(await origin('http://evil.test'), null);
});
