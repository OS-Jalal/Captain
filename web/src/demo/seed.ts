import sample from '../../../server/scripts/curriculum.json' with {type:'json'}
import {levels, today, shift, score} from '@captain/shared'

export type Row=Record<string, any>

export type DB=Record<string, Row[]>

export const id = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24)

export const ago = (days=0) => new Date(Date.now() -  days * 86400000).toISOString()

export function add(list:Row[], v:Row) {
  const row:Row = {_id: id(), ...v};
  list.push(row);
  return row
}

export function person(db:DB, v:Row) {
  return add(db.users, {
    password: 'Sample123',
    disabled: false,
    forced: false,
    status: 'active',
    createdAt: ago(50),
    updatedAt: ago(),
    ...v
  })
}

export function thread(db:DB, u:Row) {
  u.chat = add(db.chats, {student: u._id, consultant: u.consultant, seq: 0, studentRead: 0, consultantRead: 0})._id
}

export function seed() {
  const db:DB = {
    users: [],
    items: [],
    tasks: [],
    tests: [],
    study: [],
    chats: [],
    messages: [],
    audit: [],
    copies: [],
    sessions: []
  }

  function tree(node:any, depth=0, parent?:string) {
    for (const [key, val] of Object.entries(node)) {
      const title = Array.isArray(node)?String(val):key
      const item = add(db.items, {parent, title, level: levels[depth], archived: false})
      if (typeof val === 'object') tree(val, depth + 1, item._id)
    }
  }
  tree(sample)
  const lessons = db.items.filter(x => x.level === 'lesson').map(x => x._id)
  const admin = person(db, {name: 'مینا پارسا', role: 'admin', username: 'admin'})
  const owner = person(db, {name: 'سارا مهرآیین', role: 'consultant', username: 'coach', code: 'CAPTAIN'})
  const waiting = person(db, {name: 'نیما پرتو', role: 'consultant', username: 'second', status: 'pending', code: 'BAHAR'})
  add(db.audit, {event: 'register', actor: waiting._id, at: ago()})
  add(db.audit, {event: 'approve', actor: admin._id, target: owner._id, at: ago(40)})
  const questions = [
    {
      prompt: 'مشتق تابع ثابت چقدره؟',
      options: ['صفر', 'یک', 'خود تابع', 'تعریف نمی‌شه'],
      correct: 0,
      explanation: 'تابع ثابت تغییر نمی‌کنه، پس شیبش صفره.'
    },
    {
      prompt: 'شیب خط نیمساز ربع اول چقدره؟',
      options: ['صفر', 'یک', 'دو', 'منفی یک'],
      correct: 1,
      explanation: 'تغییر طول و عرض روی این خط برابره.'
    },
    {
      prompt: 'مشتق مجذور متغیر در نقطهٔ یک چقدره؟',
      options: ['یک', 'صفر', 'دو', 'سه'],
      correct: 2,
      explanation: 'مشتق دو برابر متغیره.'
    }
  ]
 ;
  ['رها نیک‌پی', 'آرمان روشنی', 'پریا بامداد', 'کسری بهار', 'یلدا آرام', 'نسیم آزاده', 'کیان دُر', 'پویان سپهر'].forEach((name, i) => {
    const u = person(db, {
      name,
      username: 'student' + i,
      role: 'student',
      consultant: owner._id,
      gradeNumber: 12,
      major: 'Mathematics',
      lastActivity: ago(i === 1?5:0),
      status: i === 7?'pending':'active'
    })
    if (i === 7) return
    thread(db, u)
    const student = u._id, chat = u.chat
    const story = [
      'سلام، برای مشتق از کجا شروع کنم؟',
      'اول نمودارها رو مرور کن. کدوم قسمت سخته؟',
      'شیب خط مماس رو با شیب خط قاطع قاطی می‌کنم.',
      'دو نقطه رو کم‌کم به هم نزدیک کن و تغییر شیب رو ببین.',
      'با شکل خیلی بهتر شد. تست هم بزنم؟',
      'آره، آزمون کوتاه مشتق رو گذاشتم. بعدش سؤال‌های علامت‌دار رو با هم حل می‌کنیم.'
    ]
    if (i %  2) story.pop()
    story.forEach((text, j) => add(db.messages, {text, position: j + 1, chat, sender: j %  2?owner._id:student, at: ago((6 -  j) / 5), clientId: id()}))
    Object.assign(db.chats.at(-1)!, {seq: story.length, studentRead: 4, consultantRead: 4})
    const exam = {student, lesson: lessons[5], questions, corrected: false}
    const open = add(db.tests, {
      ...exam,
      title: 'آزمون کوتاه مشتق',
      limit: 15,
      due: shift(today(), 2),
      state: 'published',
      answers: [null, null, null]
    })
    add(db.tests, {...exam, title: 'مرور شیب خط', state: 'draft', answers: []})
    for (let n = 5;n >= 1;n--) {
      const answers = i === 3 && n === 1?[2, 0, 2]:[0, 1, n %  2?2:1]
      add(db.tests, {
        ...exam,
        title: 'سنجش حسابان · ' + new Intl.NumberFormat('fa').format(6 -  n),
        state: 'submitted',
        answers,
        score: score(questions, answers),
        submittedAt: ago(n * 6 -  5),
        date: shift(today(), 5 -  n * 6)
      })
    }
    for (let n = -35;n <= 6;n++) {
      const date = shift(today(), n)
      for (let j = 0;j < 3 + (i + n + 35) %  2;j++) {
        const done = (n < 0 || n === 0 && j === 0) && !(i === 1 && n >= -4) && !(i === 2 && n >= -2 && j === 1) && !(i === 0 && n === -1 && j === 2)
        const lesson = lessons[n === 0?[0, 5, 10, 14][j]:(i + j * 5 + n + 35) %  lessons.length]
        add(db.tasks, {
          student,
          date,
          lesson,
          order: j * 10,
          minutes: 30 + j * 15,
          questionCount: 15,
          note: j === 1?'اول مثال‌های کتاب رو بخون و تست‌های سخت رو مشخص کن.':'از اشتباه‌های دفعهٔ قبل شروع کن.',
          test: n === 0 && j === 1?open._id:undefined,
          done,
          recorded: done,
          correct: done?8 + j:0,
          wrong: done?4 -  j:0
        })
      }
      if (n <= 0 && (i !== 1 || n < -4)) add(db.study, {student, date, minutes: n === 0?30:70 + (n + 35) * 17 %  90 + i * 4, manual: true, ms: 0, running: false})
    }
  })
  return db
}
