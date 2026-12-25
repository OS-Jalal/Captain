import type { Service } from './core.ts';
import { deadline, today, score, validAnswers, canWithdraw, studentQuestions, type DTO } from '@captain/shared';
import { Exam, trusted } from './models.ts';
import { locked, need, fail, studentFor, type Route } from './core.ts';
import { itemKeys, references } from './curriculum.ts';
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

export async function expire(student?: string, retries = 2) {
  const now = new Date();
  const expired = await Exam.find({ ...student && { student }, state: 'published', $or: [{ deadline: trusted({ $lte: now }) }, { due: trusted({ $lt: today(now) }) }] });
  if (!expired.length) return;
  const result = await Exam.bulkWrite(expired.map(t => {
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
  if (result.matchedCount < expired.length && retries) await expire(student, retries - 1);
}

async function validate(d: DTO['exam']) {
  if (d.lesson) await references(d.lesson);
}

const listTests: Service<'empty'> = async c => Exam.aggregate([
  { $match: { student: c.student, ...c.user.role === 'student' && { state: { $ne: 'draft' } } } },
  { $set: { questionCount: { $size: '$questions' } } },
  { $unset: ['questions', 'answers', 'saveOrder', '__v'] }
]);

const detail: Service<'empty'> = async c => {
  const student = c.user.role === 'student';
  return visible(need(await Exam.findOne({ _id: c.id, student: c.student,
    ...student && { state: trusted({ $ne: 'draft' }) } })), student);
};

const createTest: Service<'exam'> = async (c, d) => {
  return locked(itemKeys(d.lesson), async () => {
    await validate(d);
    return Exam.create({ ...d, student: c.student });
  });
};

const editTest: Service<'exam'> = async (c, d) => {
  const t = need(await Exam.findOne({ _id: c.id, student: c.student }));
  check(t, 'draft');
  return locked(itemKeys(d.lesson), async () => {
    await validate(d);
    t.set({ lesson: null, due: null, limit: null, ...d });
    return t.save();
  });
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
  t.saveOrder = undefined;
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
  const saveOrder = c.res.locals.arrival as number;
  const saved = await Exam.findOneAndUpdate({
    _id: t.id, state: 'published', startedAt: t.startedAt,
    $or: [{ saveOrder: null }, { saveOrder: trusted({ $lt: saveOrder }) }],
    ...t.deadline && { $expr: trusted({ $gt: ['$deadline', '$$NOW'] }) }
  }, { $set: { answers: d.answers, saveOrder }, $inc: { __v: 1 } }, { returnDocument: 'after' });
  if (saved) return visible(saved, true);
  const current = await open(c.student, c.id);
  if (!current.startedAt || (current.saveOrder ?? 0) < saveOrder) fail();
  return visible(current, true);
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

const shareTest: Service<'shareTest'> = async ({ user }, { student: source, test, students, publish }) => {
  const targets = [...new Set(students)].filter(id => id !== source);
  return locked([source, ...targets].map(id => 'assignment:' + id), async () => {
    for (const id of [source, ...targets]) await studentFor(user, id);
    const t = need(await Exam.findOne({ _id: test, student: source }));
    const { title, lesson, limit } = t;
    const questions: DTO['exam']['questions'] = t.toObject().questions.map(({ prompt, options, correct, explanation }) => ({ prompt, options, correct, explanation: explanation ?? undefined }));
    const due = t.due && t.due >= today() ? t.due : undefined;
    let shared = 0;
    for (const student of targets) {
      const origin = t.origin ?? t._id;
      if (await Exam.exists({ student, $or: [{ _id: origin }, { origin }] })) continue;
      await locked(itemKeys(lesson), async () => {
        await validate({ title, lesson, questions });
        await Exam.create({
          student, origin, title, lesson, limit, due, questions,
          ...publish && { state: 'published', deadline: deadline(due), answers: questions.map(() => null) as unknown as number[] }
        });
      });
      shared++;
    }
    return { shared, skipped: targets.length - shared };
  });
};

function retryVersion(action: Service<'empty'>): Service<'empty'> {
  return async (c, data) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await action(c, data);
      } catch (e) {
        if (!(e instanceof Error && e.name === 'VersionError') || attempt >= 3) throw e;
      }
    }
  };
}

export function exams(route: Route) {
  const root = '/students/:student/tests', one = root + '/:id';
  route('post', '/share/test', 'consultant', 'shareTest', shareTest);
  route('get', root, 'pair', 'empty', listTests);
  route('get', one, 'pair', 'empty', detail);
  route('post', root, 'consultant', 'exam', createTest);
  route('put', one, 'consultant', 'exam', editTest);
  route('post', one + '/publish', 'consultant', 'empty', publish);
  route('post', one + '/withdraw', 'consultant', 'empty', withdraw);
  route('post', one + '/start', 'student', 'empty', retryVersion(startTest));
  route('put', one + '/answers', 'student', 'answers', saveAnswers);
  route('post', one + '/submit', 'student', 'empty', retryVersion(submitTest));
  route('post', one + '/correct', 'consultant', 'correction', correctKey);
}
