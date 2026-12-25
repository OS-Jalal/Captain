import * as rules from '@captain/shared'
import {seed, ago, id, add, person, thread, type DB, type Row} from './seed.ts'
import {routes} from './routes.ts'
const {today, week, shift} = rules

function fail(code='STATE', status=409, fields?:unknown):never {
  throw {code, status, fields, message: code.toLowerCase().replaceAll('_', ' ')}
}

function need<T>(v:T):NonNullable<T>{return v || fail('NOT_FOUND', 404)}
const publicUser = ({password, ...u}:Row) => u
const inRange = (r:Row) => (t:Row) => t.date >= r.from && t.date <= r.to

function submit(t:Row, at=ago()) {
  Object.assign(t, {state: 'submitted', date: today(Date.parse(at)), submittedAt: at, score: rules.score(t.questions, t.answers)})
  return t
}

function visible(t:Row, self:boolean) {
  const {questions, score, ...rest} = t
  return self && t.state !== 'submitted'?{...rest, ...rules.studentQuestions(questions, !!t.startedAt)}:t
}

export function run(db:DB, method:string, url:string, input?:Row):any {
  for (const t of db.tests) if (t.state === 'published' && t.deadline && Date.parse(t.deadline) <= Date.now()) submit(t, t.deadline)
  const current = db.sessions.find(s => s.current)
  const result = dispatch(db, method, url, input)
  const user = db.users.find(u => u._id === current?.user)
  if (user?.role === 'student' && !['/login', '/role'].includes(url) && (!user.lastActivity || user.lastActivity < ago(5 / 1440))) user.lastActivity = ago()
  return result
}

function dispatch(db:DB, method:string, url:string, input?:Row):any {
  const {users, items, tasks, study, chats, messages, tests, sessions} = db
  const {pathname: path, searchParams} = new URL(url, 'https://demo.invalid')
  const session = sessions.find(s => s.current && s.expires > ago())
  const me = users.find(u => u._id === session?.user && !u.disabled)

  function login(u:Row) {
    db.sessions.forEach(s => s.current = false)
    add(db.sessions, {user: u._id, current: true, device: 'نمایش', created: ago(), expires: ago(-7)})
    return publicUser(u)
  }
  if (path === '/role') {
    const choice = need(users.find(u => u.role === input?.role && !u.disabled))
    if (session) db.sessions = sessions.filter(s => s !== session)
    return login(choice)
  }
  if (path === '/health') return {ok: true}
  const route = need(routes.find(([m, p]) => m === method && new RegExp('^' + p.replace(/:\w+/g, '[^/]+') + '$').test(path)))
  const [, pattern, access, key] = route
  if (access !== 'public') {
    if (!me) fail('UNAUTHENTICATED', 401)
    if (me.forced && method === 'PATCH') fail('PASSWORD_CHANGE', 403)
    if (me.forced && !['/me', '/password', '/logout'].includes(path)) fail('PASSWORD_CHANGE', 403)
    if (access !== 'self' && (me.status !== 'active' || (['pair', 'chat'].includes(access)?me.role === 'admin':me.role !== access))) fail('NOT_FOUND', 404)
  }
  const u = me || {}, self = u.role === 'student', date = today()
  const params:Row = {}
  pattern.split('/').forEach((p, i) => {
    if (p.startsWith(':')) {
      const value = path.split('/')[i]
      if (!rules.id.safeParse(value).success) fail('INVALID', 400, [{field: '', code: 'invalid_format'}])
      params[p.slice(1)] = value
    }
  })
  const student = params.student || u._id, target = params.id
  if (params.student) need(self?student === u._id:users.some(s => s.role === 'student' && s.status === 'active' && s.consultant === u._id && s._id === student))
  const read = ['GET', 'DELETE'].includes(method)
  if (!read && searchParams.size || read && input && Object.keys(input).length) fail('INVALID', 400)
  if (input && new TextEncoder().encode(JSON.stringify(input)).length > (key === 'exam'?12 * 1024 * 1024:65536)) fail('TOO_LARGE', 413)
  const parsed = rules.schemas[key].safeParse(read?Object.fromEntries(searchParams):input ?? {})
  if (!parsed.success) {
    if (parsed.error.issues.some(i => i.message === 'PASSWORD_USERNAME')) fail('PASSWORD_USERNAME', 400)
    fail('INVALID', 400, parsed.error.issues.map(i => ({field: i.path.join('.'), code: i.code})))
  }
  const d:any = parsed.data
  const find = (rows:Row[], value=target) => need(rows.find(r => r._id === value))
  const remove = (rows:Row[], row:Row) => {rows.splice(rows.indexOf(row), 1)}
  const audit = (event:string, to=target, actor=u._id) => add(db.audit, {event, target: to, actor, at: ago()})
  const ok = {ok: true}
  const revoke = (user:string, others=false) => {db.sessions = sessions.filter(s => s.user !== user || others && s.current)}
  const eligible = (a:Row) => a.role === 'consultant' && a.status === 'active' && !a.disabled
  const owner = () => need(users.find(a => eligible(a) && a.code === d.code))
  const page = (rows:Row[]) => rows.slice(50 * (d.page -  1), 50 * d.page)
  if (key === 'login') {
    const a = users.find(a => a.username === d.username && a.password === d.password && !a.disabled)
    if (!a) fail('LOGIN_FAILED', 401)
    audit('login', undefined, a._id);
    return login(a)
  }
  if (path === '/lookup') return {name: owner().name}
  if (path.startsWith('/register')) {
    const consultant = key === 'student'?owner()._id:undefined
    if (users.some(a => a.username === d.username)) fail('USERNAME_TAKEN')
    const a = person(db, {...d, role: key, status: 'pending', consultant, code: consultant?undefined:id().slice(0, 12).toUpperCase()})
    audit('register', undefined, a._id);
    return publicUser(a)
  }
  if (key === 'rename') {
    u.name = d.name
    u.updatedAt = ago()
    audit('rename')
  }
  if (path === '/me') return publicUser(u)
  if (path === '/request') {
    need(self);
    if (u.status !== 'declined') fail()
    return publicUser(Object.assign(u, {consultant: owner()._id, status: 'pending'}))
  }
  if (key === 'decision') {
    const a = find(users);
    need(a.status === 'pending' && a.consultant === u._id)
    if (d.accept) thread(db, a);else delete a.consultant
    a.status = d.accept?'active':'declined';
    audit(a.status);
    return publicUser(a)
  }
  if (path === '/sessions') return sessions.filter(s => s.user === u._id && s.expires > ago()).map(({user, ...s}) => s)
  if (path === '/logout' || pattern === '/sessions/:id') {
    const a = path === '/logout'?session!:find(sessions);
    need(a.user === u._id);
    remove(sessions, a);
    audit(target?'session.revoke':'logout');
    return ok
  }
  if (path === '/logout-others') {
    revoke(u._id, true);
    audit('logout.others');
    return ok
  }
  if (path === '/password') {
    if (!rules.safePassword(d.password, u.username)) fail('PASSWORD_USERNAME', 400)
    if (u.password !== d.current) fail('PASSWORD_WRONG', 400)
    if (d.current === d.password) fail('INVALID', 400)
    u.password = d.password;
    u.forced = false;
    revoke(u._id);
    audit('password.change')
    return login(u)
  }
  if (key === 'users') {
    const list = users.filter(a => (!d.q || (a.name + ' ' + a.username).toLowerCase().includes(d.q.toLowerCase())) && ['role', 'status', 'disabled'].every(k => !d[k] || String(a[k]) === d[k])).sort((a, b) => a._id.localeCompare(b._id))
    return {total: list.length, users: page(list).map(publicUser)}
  }
  if (key === 'page') return page(db.audit.slice().reverse())
  if (key === 'transfer') {
    need(eligible(find(users, d.consultant)))
    const group = users.filter(a => a.role === 'student' && d.students.includes(a._id));
    need(group.length === d.students.length)
    for (const a of group) if (a.consultant !== d.consultant) {
      a.consultant = d.consultant;
      if (a.status === 'active') thread(db, a);else a.status = 'pending';
      audit('transfer', a._id)
    }
    return ok
  }
  if (path.startsWith('/admin/users/')) {
    const a = find(users)
    if (path.endsWith('/approve')) {
      need(a.role === 'consultant' && a.status === 'pending');
      a.status = 'active';
      audit('approve');
      return publicUser(a)
    }
    if (key === 'disable') {
      if (a === u) fail()
      if (d.disabled && users.some(s => s.consultant === target)) fail('HAS_STUDENTS')
      a.disabled = d.disabled;
      if (d.disabled) revoke(target);
      audit(d.disabled?'disable':'enable');
      return ok
    }
    a.password = 'Tmp1' + id();
    a.forced = true;
    revoke(target);
    audit('reset');
    return {password: a.password}
  }

  function active(value:string, level:string) {
    const a = find(items, value);
    need(!a.archived && a.level === level);
    parent(a);
    return a
  }

  function parent(a:Row) {
    const i = rules.levels.indexOf(a.level)
    if (!!i !== !!a.parent) fail('PARENT', 400)
    if (i) active(a.parent, rules.levels[i -  1])
  }
  if (path.startsWith('/curriculum')) {
    need(u.status === 'active')
    if (!target && read) return items
    const a = target?find(items):null
    if (a && read) {
      const fields = {
        children: items.filter(i => i.parent === target).length,
        tasks: tasks.filter(t => t.lesson === target || t.subtopic === target).length,
        tests: tests.filter(t => t.lesson === target).length
      }
      if (method === 'GET') return fields
      if (Object.values(fields).some(Boolean)) fail('IN_USE', 409, fields)
      remove(items, a);
      audit('delete');
      return ok
    }
    const next = {archived: false, ...a, ...d}
    if (!a || d.parent || d.archived === false) parent(next)
    if (a?.level === 'subtopic' && d.parent && a.parent !== d.parent && tasks.some(t => t.subtopic === target)) fail('IN_USE')
    if (items.some(i => i !== a && i.level === next.level && i.parent === next.parent && i.title === next.title)) fail('CONFLICT')
    const result = a?Object.assign(a, next):add(items, next);
    audit(a?'update':'create', result._id);
    return result
  }
  if (path === '/admin/stats') {
    const count = (role:string, status:string) => users.filter(a => a.role === role && a.status === status && (status === 'pending' || !a.disabled)).length
    const inWeek = (t:Row) => week(t.date) === week(date)
    return {
      students: count('student', 'active'),
      consultants: count('consultant', 'active'),
      pending: count('consultant', 'pending'),
      planned: tasks.filter(inWeek).length,
      done: tasks.filter(t => inWeek(t) && t.done).length,
      studyMinutes: study.filter(t => inWeek(t) && !t.running).reduce((n, t) => n + t.minutes, 0)
    }
  }
  if (path.startsWith('/share/')) {
    const targets = [...new Set<string>(d.students)].filter(x => x !== d.student)
    for (const x of [d.student, ...targets]) need(users.some(s => s.role === 'student' && s.status === 'active' && s.consultant === u._id && s._id === x))
    if (path === '/share/week') {
      const key = 'share:' + d.key
      let total = 0
      for (const x of targets) {
        let copy = db.copies.find(c => c.student === x && c.key === key)
        if (copy && copy.from !== d.from) fail('COPY_KEY')
        if (!copy) {
          const rows = tasks.filter(t => t.student === d.student && week(t.date) === d.from)
          copy = add(db.copies, {student: x, key, from: d.from, to: d.from, ids: rows.map(t => {
            const {lesson, subtopic, note, questionCount, minutes} = t
            return add(tasks, {student: x, date: t.date, order: t.order, lesson, subtopic, note, questionCount, minutes, done: false, recorded: false, correct: 0, wrong: 0})._id
          })})
        }
        total += copy.ids.length
      }
      return {students: targets.length, tasks: total}
    }
    const t = need(tests.find(x => x._id === d.test && x.student === d.student))
    const {title, lesson, limit, questions} = t, origin = t.origin ?? t._id
    const due = t.due && t.due >= date?t.due:undefined
    let shared = 0
    for (const x of targets) {
      if (tests.some(e => e.student === x && (e._id === origin || e.origin === origin))) continue
      add(tests, {student: x, origin, title, lesson, limit, due, questions: structuredClone(questions), corrected: false, ...d.publish?{state: 'published', deadline: rules.deadline(due)?.toISOString(), answers: questions.map(() => null)}:{state: 'draft', answers: []}})
      shared++
    }
    return {shared, skipped: targets.length - shared}
  }
  const own = (t:Row) => t.student === student
  const work = tasks.filter(own).sort((a, b) => a.date.localeCompare(b.date) || a.order -  b.order || a._id.localeCompare(b._id))
  const exams = tests.filter(t => own(t) && (!self || t.state !== 'draft'))
  const records = study.filter(t => own(t) && !t.running)
  const timer = study.find(t => own(t) && t.running)

  function valid(a:Row) {
    active(a.lesson, 'lesson')
    if (a.subtopic && active(a.subtopic, 'subtopic').parent !== a.lesson) fail('PARENT', 400)
    if (a.test) need(find(exams, a.test).state !== 'draft')
  }

  function blank(a:Row, date=a.date, order=a.order) {
    const {lesson, subtopic, note, test, questionCount, minutes} = a
    return add(tasks, {
      student,
      date,
      order,
      lesson,
      subtopic,
      note,
      test,
      questionCount,
      minutes,
      done: false,
      recorded: false,
      correct: 0,
      wrong: 0
    })
  }
  if (path.includes('/tasks')) {
    if (key === 'range') return work.filter(inRange(d))
    if (key === 'assignment') {
      valid(d);
      return blank(d)
    }
    if (key === 'copy') {
      let copy = db.copies.find(c => own(c) && c.key === d.key)
      if (copy && (copy.from !== d.from || copy.to !== d.to)) fail('COPY_KEY')
      if (!copy) {
        const rows = work.filter(t => week(t.date) === d.from)
        rows.forEach(valid)
        copy = add(db.copies, {student, ...d, ids: rows.map(t => blank(t, shift(d.to, rules.days({from: d.from, to: t.date}) -  1))._id)})
      }
      return {ids: copy.ids}
    }
    const t = find(work)
    if (key === 'remove') {
      if (t.recorded && !d.force) fail('HAS_RESULTS');
      remove(tasks, t);
      return ok
    }
    if (key === 'duplicate') {
      valid(t);
      return blank(t, d.date, d.order)
    }
    const next = {...t, ...d}
    if (key === 'edit' && (d.lesson || d.subtopic || d.test)) valid(next)
    if (!rules.validResult(next, next.questionCount)) fail('COUNT')
    return Object.assign(t, d, key === 'result'?{recorded: true, doneAt: d.done?t.doneAt || ago():null}:{})
  }
  if (path.includes('/study') || path.startsWith('/timer')) {
    if (key === 'range') return records.filter(inRange(d)).sort((a, b) => a.date.localeCompare(b.date))
    if (target) {
      const a = find(records);
      need(a.manual);
      remove(study, a);
      return ok
    }
    if (d.task) find(work, d.task)
    if (key === 'timer' && timer) fail('TIMER_RUNNING')
    if (key === 'timer' || key === 'manual') return add(study, {
      student,
      date,
      ms: 0,
      minutes: 0,
      running: key === 'timer',
      manual: key === 'manual',
      ...key === 'timer' && {since: Date.now()},
      ...d
    })
    const t = need(timer)
    if (path.endsWith('/discard')) {
      remove(study, t);
      return ok
    }
    const result = rules.timerUpdate({ms: t.ms, since: t.since}, path.split('/')[2] as 'pause')
    if (!result) fail()
    return Object.assign(t, result)
  }
  const threads:Row[] = chats.filter(t => self?own(t):t.consultant === u._id && users.some(a => a.chat === t._id && a.consultant === u._id)).map(t => ({...t, unread: messages.filter(m => m.chat === t._id && m.sender !== u._id && m.position > t[self?'studentRead':'consultantRead']).length}))
  if (path === '/chats') return threads
  if (path.startsWith('/chats/')) {
    find(threads)
    const t = find(chats), list = messages.filter(m => m.chat === target)
    if (key === 'messages') return d.after?list.filter(m => m.position > d.after).slice(0, 50):list.filter(m => !d.before || m.position < d.before).slice(-50)
    if (key === 'read') {
      if (d.position > t.seq) fail('INVALID', 400)
      const k = self?'studentRead':'consultantRead';
      t[k] = Math.max(t[k], d.position);
      return ok
    }
    need(!self || u.chat === target)
    const old = list.find(m => m.sender === u._id && m.clientId === d.clientId)
    if (old) return old
    if (d.task) need(find(tasks, d.task).student === t.student)
    if (d.test) need(tests.some(x => x.student === t.student && x._id === d.test && x.state !== 'draft'))
    return add(messages, {...d, sender: u._id, chat: target, position: ++t.seq, at: ago()})
  }
  const overdue = (t:Row) => !t.done && inRange(rules.overdueRange(date))(t)
  if (path === '/today') return {
    date,
    streak: rules.streak([...records.filter(t => t.minutes > 0).map(t => t.date), ...work.filter(t => t.done).map(t => t.date)], date),
    tasks: work.filter(t => t.date === date),
    overdue: work.filter(overdue),
    timer: timer || null,
    tests: exams.filter(t => t.state === 'published').map(t => visible(t, true)),
    unread: threads.reduce((n, t) => n + t.unread, 0)
  }
  if (path === '/overview') {
    const group = users.filter(a => a.consultant === u._id)
    return {pending: group.filter(a => a.status === 'pending').map(publicUser), students: group.filter(a => a.status === 'active').map(a => {
      const mine = (t:Row) => t.student === a._id, weekly = (t:Row) => mine(t) && week(t.date) === week(date)
      const rows = tasks.filter(weekly), late = tasks.filter(t => mine(t) && overdue(t)).length
      const scores = tests.filter(t => mine(t) && t.score).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).map(t => t.score)
      return {
        student: publicUser(a),
        planned: rows.length,
        done: rows.filter(t => t.done).length,
        overdue: late,
        studyMinutes: study.filter(t => weekly(t) && !t.running).reduce((n, t) => n + t.minutes, 0),
        latest: scores[0] || null,
        week: [...rows].sort((x, y) => x.date.localeCompare(y.date) || x.order - y.order || x._id.localeCompare(y._id)).map(({_id, date, done}) => ({_id, date, done})),
        unread: threads.find(t => t.student === a._id)?.unread || 0,
        reasons: rules.attention(Date.parse(a.lastActivity || a.createdAt), late, scores.map(s => s.plain))
      }
    })}
  }
  if (path.endsWith('/progress')) {
    const period = (r:rules.DTO['range']) => rules.progress(r, work as any, records as any, exams.filter(t => t.score) as any)
    return {current: period(d), previous: period(rules.previous(d))}
  }
  if (!target && read) return exams.map(({questions, answers, ...t}) => ({...t, questionCount: questions.length}))
  if (key === 'exam') {
    if (d.lesson) active(d.lesson, 'lesson')
    if (!target) return add(tests, {...d, student, state: 'draft', answers: [], corrected: false})
    const t = find(exams);
    if (t.state !== 'draft') fail()
    return Object.assign(t, {lesson: null, due: null, limit: null}, d)
  }
  const t = find(exams)
  if (read) return visible(t, self)
  if (path.endsWith('/publish')) {
    if (t.state !== 'draft' || t.due && t.due < date) fail()
    return Object.assign(t, {state: 'published', deadline: rules.deadline(t.due)?.toISOString(), answers: t.questions.map(() => null)})
  }
  if (key === 'correction') {
    if (t.state !== 'submitted') fail()
    if (!rules.validAnswers(t.questions, d.key)) fail('OPTION', 400)
    t.questions.forEach((q:Row, i:number) => q.correct = d.key[i]);
    t.corrected = true;
    t.score = rules.score(t.questions, t.answers);
    return t
  }
  if (t.state !== 'published') fail()
  if (path.endsWith('/withdraw')) {
    if (!rules.canWithdraw(t.answers)) fail()
    delete t.startedAt;
    delete t.deadline;
    return Object.assign(t, {state: 'draft', answers: []})
  }
  if (path.endsWith('/start')) {
    if (!t.startedAt) {
      t.startedAt = ago();
      t.deadline = rules.deadline(t.due, Date.parse(t.startedAt), t.limit)?.toISOString()
    }
    return visible(t, true)
  }
  if (!t.startedAt) fail()
  if (key === 'answers') {
    if (!rules.validAnswers(t.questions, d.answers)) fail('OPTION', 400)
    t.answers = d.answers;
    return visible(t, true)
  }
  return submit(t)
}
const storage = 'captain-v3'

export async function request(method:string, url:string, data?:Row) {
  const execute = () => {
    const raw = localStorage.getItem(storage)
    if (url === '/reset' && raw) {
      for (const user of JSON.parse(raw).users) {
        const prefix = 'draft:' + user._id + ':'
        for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key)
      }
    }
    const db:DB = raw && url !== '/reset'?JSON.parse(raw):seed()
    const result = url === '/reset'?{ok: true}:run(db, method, url, data)
    const next = JSON.stringify(db)
    if (raw !== next) localStorage.setItem(storage, next)
    return result
  }
  return navigator.locks?navigator.locks.request(storage, execute):execute()
}
