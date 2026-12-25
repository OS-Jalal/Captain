import test from 'node:test'
import assert from 'node:assert/strict'
import {start, password} from '../server/test/helpers.ts'
import {seed} from './src/demo/seed.ts'
import {run} from './src/demo/backend.ts'
import {today, week} from '@captain/shared'

function shape(x) {
  if (x === null) return null
  if (Array.isArray(x)) return x.map(shape)
  if (typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)]))
  return typeof x
}
async function scenarios(request) {
  const results = []
  async function step(method, path, body, status=200) {
    const r = await request(method, path, body)
    assert.equal(r.status, status, path + ' ' + JSON.stringify(r.body).slice(0, 120))
    results.push([method, r.status, r.status >= 400?r.body.code:undefined, shape(r.body)])
    return r.body
  }
  const get = (p, status) => step('GET', p, undefined, status)
  const post = (p, d={}, status) => step('POST', p, d, status)
  const login = username => post('/login', {username, password})
  await get('/me', 401)
  await login('admin')
  await step('PATCH', '/me', {name: '  '}, 400)
  assert.equal((await step('PATCH', '/me', {name: ' مدیر '})).name, 'مدیر')
  let parent
  for (const level of ['category', 'grade', 'book', 'chapter', 'lesson']) {
    const item = await post('/curriculum', {level, title: 'نمونه', ...parent && {parent}})
    if (parent) assert.equal((await get('/curriculum/' + parent + '/usage')).children, 1)
    parent = item._id
  }
  const usage = '/curriculum/' + parent + '/usage'
  const coach = await post('/register/consultant', {name: 'مشاور', username: 'teacher', password})
  await post('/admin/users/' + coach._id + '/approve')
  const student = await post('/register/student', {name: 'رها', username: 'pupil', password, code: coach.code})
  await login('teacher')
  await get(usage, 404)
  const u = await post('/requests/' + student._id, {accept: true})
  const root = '/students/' + u._id
  const task = await post(root + '/tasks', {lesson: parent, date: today(), order: 0, minutes: 20, questionCount: 3})
  const test = await post(root + '/tests', {title: 'آزمون', lesson: parent, questions: [{prompt: 'الف', options: ['ب', 'ج'], correct: 1}]})
  const url = root + '/tests/' + test._id
  const chat = '/chats/' + u.chat + '/messages'
  const msg = {text: 'سلام', clientId: 'a'}
  await post(chat, msg);
  await post(chat, msg)
  await login('pupil')
  await get(url, 404)
  await get('/students/' + coach._id + '/tests', 404)
  await get(chat + '?after=1')
  await get(chat + '?before=2')
  await post('/timer/start', {task: task._id})
  await post('/timer/start', {}, 409)
  await post('/timer/pause');
  await post('/timer/resume');
  await post('/timer/finish')
  const result = root + '/tasks/' + task._id + '/result'
  await step('PUT', result, {done: true, correct: 4, wrong: 0}, 409)
  await step('PUT', result, {done: true, correct: 2, wrong: 1})
  await login('teacher')
  await post(url + '/publish')
  await step('DELETE', root + '/tasks/' + task._id, undefined, 409)
  await login('pupil')
  await get(url);
  await post(url + '/start')
  await step('PUT', url + '/answers', {answers: [2]}, 400)
  await step('PUT', url + '/answers', {answers: [1]})
  await post(url + '/submit');
  await post(url + '/submit', {}, 409)
  await get(root + '/progress?from=' + today() + '&to=' + today())
  await login('teacher')
  await get('/overview')
  const other = await post('/register/student', {name: 'سارا', username: 'pupil2', password, code: coach.code})
  await post('/requests/' + other._id, {accept: true})
  const saturday = week(today())
  const share = {student: u._id, students: [other._id], key: 'k', from: saturday}
  assert.equal((await post('/share/week', share)).tasks, 1)
  assert.equal((await post('/share/week', share)).tasks, 1)
  assert.equal((await get('/students/' + other._id + '/tasks?from=' + saturday + '&to=' + today())).length, 1)
  await post('/share/week', {...share, students: [coach._id]}, 404)
  const send = {student: u._id, test: test._id, students: [other._id], publish: true}
  assert.equal((await post('/share/test', send)).shared, 1)
  assert.equal((await post('/share/test', send)).skipped, 1)
  await login('pupil')
  assert.equal((await get('/today')).streak, 1)
  await post('/share/test', send, 404)
  await login('admin')
  await get('/admin/stats')
  assert.deepEqual(await get(usage), {children: 0, tasks: 2, tests: 2})
  return results
}
test('real and browser API agree on status, errors, visibility and shapes', async() => {
  const real = await start(undefined, {login: 20, address: 100, lookup: 10})
  try {
    await real.person('admin', 'admin')
    let cookie = ''
    const expected = await scenarios(async(m, p, d) => {
      const r = await real.request(cookie, m, p, d)
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie
      return r
    })
    const db = seed()
    db.users[0].password = password
    const actual = await scenarios(async(m, p, d) => {
      try {return {status: 200, body: JSON.parse(JSON.stringify(run(db, m, p, d)))}}catch(e) {
        const {status, ...body} = e;
        return {status, body: JSON.parse(JSON.stringify(body))}
      }
    })
    assert.deepEqual(actual, expected)
  }finally {await real.stop()}
})
test('demo expires a resumed test against committed answers and pages chat exclusively', () => {
  const db = seed()
  const user = run(db, 'POST', '/role', {role: 'student'})
  const test = db.tests.find(t => t.student === user._id && t.state === 'published')
  const url = '/students/' + user._id + '/tests/' + test._id
  const opened = run(db, 'POST', url + '/start', {})
  assert.equal(opened.deadline, run(db, 'POST', url + '/start', {}).deadline)
  assert.equal(opened.questions[0].correct, undefined)
  run(db, 'PUT', url + '/answers', {answers: [0, null, null]})
  test.deadline = new Date(Date.now() -  1000).toISOString()
  assert.throws(() => run(db, 'PUT', url + '/answers', {answers: [1, 1, 1]}), {code: 'STATE', status: 409})
  assert.equal(run(db, 'GET', url).score.correct, 1)
  const chat = '/chats/' + user.chat + '/messages'
  for (let i = 0;i < 55;i++) run(db, 'POST', chat, {clientId: String(i), text: 'پیام'})
  const newest = run(db, 'GET', chat)
  assert.equal(newest.length, 50)
  const cursor = newest[0].position
  assert.equal(run(db, 'GET', chat + '?before=' + cursor).at(-1).position, cursor -  1)
  assert.equal(run(db, 'GET', chat + '?after=' + cursor)[0].position, cursor + 1)
  assert.throws(() => run(db, 'GET', chat + '?after=1&before=2'), {status: 400, code: 'INVALID'})
})
