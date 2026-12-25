import { z } from 'zod';
// The web client runs under a strict CSP. Skip Zod's dynamic code probe.
if (typeof globalThis === 'object' && 'document' in globalThis) z.config({ jitless: true });
import { sessionMinutes } from './rules.ts';
export * from './rules.ts';
import { days, week } from './logic.ts';
export * from './logic.ts';
export const roles = ['admin', 'consultant', 'student'] as const;
export const majors = ['Mathematics', 'Experimental', 'Humanities'] as const;
export const grades = [10, 11, 12] as const;
export const statuses = ['pending', 'active', 'declined'] as const;
export const levels = ['category', 'grade', 'book', 'chapter', 'lesson', 'subtopic'] as const;
export const codes = ['INVALID', 'NOT_FOUND', 'LOGIN_FAILED', 'UNAUTHENTICATED', 'ORIGIN', 'LIMIT', 'CONFLICT', 'INTERNAL', 'TOO_LARGE', 'PASSWORD_CHANGE', 'PASSWORD_USERNAME', 'HAS_STUDENTS', 'IN_USE', 'HAS_RESULTS', 'COUNT', 'STATE', 'OPTION', 'PARENT', 'TIMER_RUNNING', 'USERNAME_TAKEN', 'PASSWORD_WRONG', 'COPY_KEY'] as const;
export type Role = typeof roles[number];
export const id = z.string().regex(/^[a-f0-9]{24}$/);
const obj = z.strictObject, text = (n: number) => z.string().trim().min(1).max(n);
const date = z.iso.date().refine(d => d >= '1900' && d < '9999');
const key = text(100), count = z.int().min(0).max(1000000);
export const username = text(30).toLowerCase().regex(/^[a-z0-9_.]{3,30}$/);
export const password = z.string().min(8).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/).refine(p => new TextEncoder().encode(p).length <= 72);
export const safePassword = (p: string, u: string) => !p.toLowerCase().includes(u.toLowerCase());
const validRegistration = (d: { password: string, username: string }) => safePassword(d.password, d.username);
const usernameIssue = { path: ['password'], message: 'PASSWORD_USERNAME' };
const profile = {
  username,
  name: text(80),
  password,
  phone: z.string().regex(/^\+?\d{10,14}$/).optional(),
  gender: z.enum(['male', 'female']).optional(),
  major: z.enum(majors).optional(),
  gradeNumber: z.literal(grades).optional(),
  branch: text(60).optional()
};
const code = text(20).toUpperCase();
const page = { page: z.string().regex(/^[1-9]\d{0,5}$/).transform(Number).default(1) };
const range = obj({ from: date, to: date }).refine(r => days(r) >= 1 && days(r) <= 62);
const assignment = obj({
  date,
  order: count,
  lesson: id,
  subtopic: id.nullish(),
  minutes: z.int().min(1).max(1440),
  questionCount: count,
  note: z.string().max(2000).optional(),
  test: id.nullish()
});
const question = obj({
  prompt: text(4000),
  options: z.array(text(1000)).min(2).max(10),
  correct: z.int().min(0),
  explanation: text(4000).optional()
}).refine(q => q.correct < q.options.length);
const saturday = date.refine(d => week(d) === d);
const cursor = z.string().regex(/^[1-9]\d{0,14}$/).transform(Number);
export const schemas = {
  empty: obj({}),
  login: obj({ username, password: z.string().min(1).max(200) }),
  consultant: obj(profile).refine(validRegistration, usernameIssue),
  student: obj({ ...profile, code }).refine(validRegistration, usernameIssue),
  lookup: obj({ code }),
  rename: obj({ name: profile.name }),
  change: obj({ current: z.string().min(1).max(200), password }),
  decision: obj({ accept: z.boolean() }),
  users: obj({
    ...page,
    q: text(80).optional(),
    role: z.enum(roles).optional(),
    status: z.enum(statuses).optional(),
    disabled: z.enum(['true', 'false']).optional()
  }),
  page: obj(page),
  disable: obj({ disabled: z.boolean() }),
  transfer: obj({ students: z.array(id).min(1).max(1000), consultant: id }),
  range,
  assignment,
  edit: assignment.partial().refine(v => Object.keys(v).length > 0),
  result: obj({ done: z.boolean(), correct: count, wrong: count }),
  duplicate: obj({ date, order: count }),
  remove: obj({ force: z.literal('true').optional() }),
  copy: obj({ from: saturday, to: saturday, key }).refine(v => v.from !== v.to),
  shareWeek: obj({ student: id, from: saturday, students: z.array(id).min(1).max(50), key }),
  shareTest: obj({ student: id, test: id, students: z.array(id).min(1).max(50), publish: z.boolean() }),
  manual: obj({ date, minutes: z.int().min(1).max(sessionMinutes), task: id.optional() }),
  timer: obj({ task: id.optional() }),
  exam: obj({
    title: text(160),
    lesson: id.nullish(),
    due: date.nullish(),
    limit: z.int().min(1).max(1440).nullish(),
    questions: z.array(question).min(1).max(100)
  }),
  answers: obj({ answers: z.array(z.int().min(0).nullable()).max(100) }),
  correction: obj({ key: z.array(z.int().min(0)).max(100) }),
  item: obj({ level: z.enum(levels), title: text(160), parent: id.optional() }),
  updateItem: obj({ title: text(160).optional(), parent: id.optional(), archived: z.boolean().optional() }),
  message: obj({ clientId: key, text: text(4000), task: id.optional(), test: id.optional() }).refine(m => !(m.task && m.test)),
  messages: obj({ before: cursor.optional(), after: cursor.optional() }).refine(m => !(m.before && m.after)),
  read: obj({ position: z.int().positive() })
};


export type DTO = { [K in keyof typeof schemas]: z.infer<typeof schemas[K]> };
