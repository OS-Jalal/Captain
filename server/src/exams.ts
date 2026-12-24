import type { Service } from './core.ts';
import { deadline, today, score, validAnswers, canWithdraw, studentQuestions, type DTO } from '@captain/shared';
import { Exam, trusted } from './models.ts';
import { need, fail, type Route } from './core.ts';
import { references } from './curriculum.ts';
type Test = InstanceType<typeof Exam>;

export function visible(t: Test, student: boolean) {
  const data = t.toObject();
  if (!student || t.state === 'submitted') return data;
  const { questions, score, ...rest } = data;
  return { ...rest, ...studentQuestions(questions, !!t.startedAt) };
}

function check(t: Test, state: string) {
  if (t.state !== state) fail();
}

async function submit(t: Test, at = new Date()) {
  check(t, 'published');
  t.state = 'submitted';
  t.submittedAt = at;
  t.date = today(at);
  t.score = score(t.questions, t.answers);
  await t.save();
}

export async function expire() {
  const now = new Date();
  const expired = await Exam.find({ state: 'published', $or: [{ deadline: trusted({ $lte: now }) }, { due: trusted({ $lt: today(now) }) }] });
  if (expired.length) await Exam.bulkWrite(expired.map(t => {
    const submittedAt = t.deadline && t.deadline <= now ? t.deadline : deadline(t.due) ?? now;
    return {
      updateOne: {
        filter: { _id: t._id, state: 'published', __v: t.__v },
        update: {
          $set: { state: 'submitted', submittedAt, date: today(submittedAt), score: score(t.questions, t.answers) },
          $inc: { __v: 1 }
        }
      }
    };
  }));
}

async function validate(d: DTO['exam']) {
  if (d.lesson) await references(d.lesson);
}

const listTests: Service<'empty'> = async c => {
  const student = c.user.role === 'student';
  return (await Exam.find({ student: c.student, ...student && { state: trusted({ $ne: 'draft' }) } })).map(t => visible(t, student));
};

const createTest: Service<'exam'> = async (c, d) => {
  await validate(d);
  return Exam.create({ ...d, student: c.student });
};

const editTest: Service<'exam'> = async (c, d) => {
  const t = need(await Exam.findOne({ _id: c.id, student: c.student }));
  check(t, 'draft');
  await validate(d);
  t.set({ lesson: null, due: null, limit: null, ...d });
  return t.save();
};

const publish: Service<'empty'> = async c => {
  const t = need(await Exam.findOne({ _id: c.id, student: c.student }));
  check(t, 'draft');
  if (t.due && t.due < today()) fail();
  t.state = 'published';
  t.deadline = deadline(t.due);
  t.set('answers', t.questions.map(() => null));
  return t.save();
};

const withdraw: Service<'empty'> = async c => {
  const t = need(await Exam.findOne({ _id: c.id, student: c.student }));
  check(t, 'published');
  if (!canWithdraw(t.answers)) fail();
  t.state = 'draft';
  t.startedAt = undefined;
  t.deadline = undefined;
  t.answers = [];
  return t.save();
};

async function open(student: string, id: string) {
  const t = need(await Exam.findOne({ _id: id, student, state: trusted({ $ne: 'draft' }) }));
  check(t, 'published');
  if (t.deadline && +t.deadline <= Date.now()) {
    await submit(t, t.deadline);
    fail();
  }
  return t;
}

const startTest: Service<'empty'> = async c => {
  const t = await open(c.student, c.id);
  if (!t.startedAt) {
    t.startedAt = new Date();
    t.deadline = deadline(t.due, +t.startedAt, t.limit);
    await t.save();
  }
  return visible(t, true);
};

const saveAnswers: Service<'answers'> = async (c, d) => {
  const t = await open(c.student, c.id);
  if (!t.startedAt) fail();
  if (!validAnswers(t.questions, d.answers)) fail('OPTION', 400);
  t.set('answers', d.answers);
  await t.save();
  return visible(t, true);
};

const submitTest: Service<'empty'> = async c => {
  const t = await open(c.student, c.id);
  if (!t.startedAt) fail();
  await submit(t);
  return t;
};

const correctKey: Service<'correction'> = async (c, d) => {
  const t = need(await Exam.findOne({ _id: c.id, student: c.student }));
  check(t, 'submitted');
  if (!validAnswers(t.questions, d.key)) fail('OPTION', 400);
  t.questions.forEach((q, i) => q.correct = d.key[i]);
  t.score = score(t.questions, t.answers);
  t.corrected = true;
  return t.save();
};

export function exams(route: Route) {
  const root = '/students/:student/tests', one = root + '/:id';
  route('get', root, 'pair', 'empty', listTests);
  route('post', root, 'consultant', 'exam', createTest);
  route('put', one, 'consultant', 'exam', editTest);
  route('post', one + '/publish', 'consultant', 'empty', publish);
  route('post', one + '/withdraw', 'consultant', 'empty', withdraw);
  route('post', one + '/start', 'student', 'empty', startTest);
  route('put', one + '/answers', 'student', 'answers', saveAnswers);
  route('post', one + '/submit', 'student', 'empty', submitTest);
  route('post', one + '/correct', 'consultant', 'correction', correctKey);
}
