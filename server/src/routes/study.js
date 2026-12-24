import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/user.js';
import { Chapter, Lesson } from '../models/curriculum.js';
import { DAYS, DailyStudy, Schedule, Test } from '../models/study.js';
import { findStudentFor, requireRole } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';

const studentParams = z.object({ studentId: v.id });
const count = z.number().int().min(0).max(1000);

// ---- weekly schedule

async function weekOf(studentId) {
  const rows = await Schedule.find({ student: studentId }).populate('tasks.book tasks.lesson', 'title');
  return DAYS.map((day) => {
    const row = rows.find((r) => r.day === day);
    return {
      id: row?.id ?? null,
      day,
      tasks: (row?.tasks ?? []).map((t) => ({
        id: t.id,
        book: { id: t.book?.id, title: t.book?.title },
        lesson: { id: t.lesson?.id, title: t.lesson?.title },
        time: t.time,
        testCount: t.testCount,
        correctAnswers: t.correctAnswers,
        wrongAnswers: t.wrongAnswers,
        completed: t.completed,
      })),
    };
  });
}

export function scheduleRoutes() {
  const router = Router();
  const task = z.object({ id: v.id.optional(), bookId: v.id, lessonId: v.id, time: z.number().int().min(1).max(1440), testCount: count.default(0) });
  const body = z.object({
    studentId: v.id,
    schedules: z
      .array(z.object({ day: z.enum(DAYS), tasks: z.array(task).max(20) }))
      .min(1)
      .refine((list) => new Set(list.map((s) => s.day)).size === list.length, 'Each day can appear once'),
  });

  /**
   * Replaces the plan of the given days. Other days stay as they are; an empty list clears a day.
   * Tasks sent with their `id` keep what the student already recorded.
   */
  router.post('/', requireRole('consultant'), v.validate({ body }), async (req, res) => {
    const { studentId, schedules } = req.valid.body;
    const student = await findStudentFor(req.user, studentId);
    const tasks = schedules.flatMap((s) => s.tasks);
    const lessons = await Lesson.find({ _id: { $in: tasks.map((t) => t.lessonId) } });
    const chapters = await Chapter.find({ _id: { $in: lessons.map((l) => l.chapter) } });
    const bookOf = new Map(lessons.map((l) => [l.id, chapters.find((c) => c._id.equals(l.chapter))?.book.toString()]));
    if (tasks.some((t) => bookOf.get(t.lessonId) !== t.bookId)) throw new HttpError(400, 'A lesson does not belong to its book');

    const existing = (await Schedule.find({ student: student._id })).flatMap((s) => s.tasks.map((t) => t));
    const toTask = ({ id, bookId, lessonId, time, testCount }) => {
      const old = existing.find((t) => t.id === id);
      const same = old?.lesson.equals(lessonId);
      const keepCounts = same && old.correctAnswers + old.wrongAnswers <= testCount;
      return {
        ...(old && { _id: old._id }),
        book: bookId,
        lesson: lessonId,
        time,
        testCount,
        completed: Boolean(same && old.completed),
        correctAnswers: keepCounts ? old.correctAnswers : 0,
        wrongAnswers: keepCounts ? old.wrongAnswers : 0,
      };
    };
    await Schedule.bulkWrite(
      schedules.map(({ day, tasks }) => ({
        updateOne: {
          filter: { student: student._id, day },
          update: { $set: { tasks: tasks.map(toTask) } },
          upsert: true,
        },
      })),
    );
    res.status(201).json(await weekOf(student._id));
  });

  const update = z.object({ scheduleId: v.id, taskId: v.id, completed: z.boolean(), correctAnswers: count.optional(), wrongAnswers: count.optional() });
  router.put('/update-task', requireRole('student'), v.validate({ body: update }), async (req, res) => {
    const { scheduleId, taskId, ...changes } = req.valid.body;
    const schedule = await Schedule.findOne({ _id: scheduleId, student: req.user._id });
    const task = schedule?.tasks.id(taskId);
    if (!task) throw notFound('Task');
    task.set(changes);
    if (task.correctAnswers + task.wrongAnswers > task.testCount) throw new HttpError(400, 'More answers than planned questions');
    await schedule.save();
    res.json(await weekOf(req.user._id));
  });

  router.get('/:studentId', requireRole('student', 'consultant'), v.validate({ params: studentParams }), async (req, res) => {
    const student = await findStudentFor(req.user, req.valid.params.studentId);
    res.json(await weekOf(student._id));
  });
  return router;
}

// ---- tests

const testJson = (test, showAnswers) => ({
  id: test.id,
  title: test.title,
  createdAt: test.createdAt,
  submittedAt: test.submittedAt ?? null,
  questions: test.questions.map((q) => ({ question: q.question, options: q.options, ...(showAnswers && { correctAnswer: q.correctAnswer }) })),
  ...(test.submittedAt && { answers: test.answers, correct: test.correct, result: test.result }),
});

export function testRoutes() {
  const router = Router();
  const question = z
    .object({
      question: z.string().trim().min(1).max(1000),
      options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
      correctAnswer: z.number().int().min(0),
    })
    .refine((q) => q.correctAnswer < q.options.length, 'The correct answer must be one of the options');
  const body = z.object({ title: v.title, studentId: v.id, questions: z.array(question).min(1).max(100) });

  router.post('/', requireRole('consultant'), v.validate({ body }), async (req, res) => {
    const { studentId, ...data } = req.valid.body;
    const student = await findStudentFor(req.user, studentId);
    res.status(201).json(testJson(await Test.create({ ...data, student: student._id }), true));
  });

  const submission = z.object({ testId: v.id, answers: z.array(z.number().int().min(0).nullable()).max(100) });
  router.post('/submit', requireRole('student'), v.validate({ body: submission }), async (req, res) => {
    const { testId, answers } = req.valid.body;
    const test = await Test.findOne({ _id: testId, student: req.user._id });
    if (!test) throw notFound('Test');
    if (answers.length !== test.questions.length) throw new HttpError(400, 'Send one answer for each question');
    const correct = test.questions.filter((q, i) => q.correctAnswer === answers[i]).length;
    // the filter makes a second, simultaneous submission fail
    const saved = await Test.findOneAndUpdate(
      { _id: test._id, submittedAt: null },
      { answers, correct, result: Math.round((correct / answers.length) * 1000) / 10, submittedAt: new Date() },
      { returnDocument: 'after' },
    );
    if (!saved) throw new HttpError(409, 'This test was already submitted');
    res.json(testJson(saved, true));
  });

  router.get('/student/:studentId', requireRole('consultant'), v.validate({ params: studentParams }), async (req, res) => {
    const student = await findStudentFor(req.user, req.valid.params.studentId);
    const tests = await Test.find({ student: student._id }).sort('-_id');
    res.json(tests.map((t) => testJson(t, true)));
  });
  router.get('/my-tests', requireRole('student'), async (req, res) => {
    const tests = await Test.find({ student: req.user._id }).sort('-_id');
    res.json(tests.map((t) => testJson(t, Boolean(t.submittedAt))));
  });
  return router;
}

// ---- daily study and progress

const dayJson = ({ date, completedBoxes, totalBoxes }) => ({ date, completedBoxes, totalBoxes });

export function dailyStudyRoutes() {
  const router = Router();
  router.use(requireRole('student'));
  router.get('/', async (req, res) => {
    const days = await DailyStudy.find({ student: req.user._id }).sort('-date').limit(120);
    res.json(days.reverse().map(dayJson));
  });
  const boxes = z.number().int().min(0).max(24);
  const body = z
    .object({ date: z.iso.date(), completedBoxes: boxes, totalBoxes: boxes })
    .refine((d) => d.completedBoxes <= d.totalBoxes, 'Completed boxes cannot be more than the total');
  router.put('/', v.validate({ body }), async (req, res) => {
    const { date, ...values } = req.valid.body;
    const day = await DailyStudy.findOneAndUpdate({ student: req.user._id, date }, values, { upsert: true, returnDocument: 'after' });
    res.json(dayJson(day));
  });
  return router;
}

async function progressOf(student) {
  const [tests, days, week] = await Promise.all([
    Test.find({ student: student._id }),
    DailyStudy.find({ student: student._id }).sort('date'),
    Schedule.find({ student: student._id }),
  ]);
  const done = tests.filter((t) => t.submittedAt);
  const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
  const correctAnswers = sum(done, (t) => t.correct);
  const tasks = week.flatMap((s) => s.tasks);
  return {
    testStats: {
      totalTests: tests.length,
      submittedTests: done.length,
      correctAnswers,
      wrongAnswers: sum(done, (t) => t.answers.filter((a) => a !== null).length) - correctAnswers,
    },
    averageTestScore: done.length ? Math.round((sum(done, (t) => t.result) / done.length) * 10) / 10 : null,
    totalCompletedBoxes: sum(days, (d) => d.completedBoxes),
    totalAssignedBoxes: sum(days, (d) => d.totalBoxes),
    tasks: { total: tasks.length, completed: tasks.filter((t) => t.completed).length },
    recentDays: days.slice(-14).map(dayJson),
  };
}

export function progressRoutes() {
  const router = Router();
  router.get('/:studentId', requireRole('student', 'consultant'), v.validate({ params: studentParams }), async (req, res) => {
    res.json(await progressOf(await findStudentFor(req.user, req.valid.params.studentId)));
  });
  return router;
}

export function consultantRoutes() {
  const router = Router();
  router.use(requireRole('consultant'));
  router.get('/students', async (req, res) => {
    const students = await User.find({ consultant: req.user._id, role: 'student', active: true }).sort('name');
    res.json(await Promise.all(students.map(async (s) => ({ ...s.toPublic(), progress: await progressOf(s) }))));
  });
  router.get('/students/:studentId/progress', v.validate({ params: studentParams }), async (req, res) => {
    res.json(await progressOf(await findStudentFor(req.user, req.valid.params.studentId)));
  });
  return router;
}
