import type { Service } from './core.ts';
import { today, week, shift, overdueRange, progress, previous, attention, streak } from '@captain/shared';
import { Study, Exam, Task, User, trusted, Chat } from './models.ts';
import { between } from './tasks.ts';
import { unread } from './chat.ts';
import { visible } from './exams.ts';
import { publicUser } from './sessions.ts';
import type { Route } from './core.ts';

const getProgress: Service<'range'> = async ({ student }, r) => {
  const prev = previous(r), filter = { student, date: between({ from: prev.from, to: r.to }) };
  const tasks = await Task.find(filter), study = await Study.find({ ...filter, running: false });
  const tests = (await Exam.find({ ...filter, state: 'submitted' }).select('date lesson score').sort('submittedAt')).map(t => ({ date: t.date!, lesson: t.lesson, score: t.score }));
  return { current: progress(r, tasks, study, tests), previous: progress(prev, tasks, study, tests) };
};

const getToday: Service<'empty'> = async ({ user: u }) => {
  const student = u._id, date = today();
  const threads = await unread(await Chat.distinct('_id', { student }), true);
  const recent = between({ from: shift(date, -365), to: date });
  const active = [
    ...await Study.distinct('date', { student, running: false, minutes: trusted({ $gt: 0 }), date: recent }),
    ...await Task.distinct('date', { student, done: true, date: recent })
  ] as string[];
  return {
    date,
    streak: streak(active, date),
    tasks: await Task.find({ student, date }).sort('order _id'),
    overdue: await Task.find({ student, done: false, date: between(overdueRange(date)) }),
    timer: await Study.findOne({ student, running: true }),
    tests: (await Exam.find({ student, state: 'published' })).map(t => visible(t, true)),
    unread: threads.reduce((n, t) => n + t.unread, 0)
  };
};

const overview: Service<'empty'> = async ({ user }) => {
  const users = await User.find({ consultant: user.id, role: 'student' });
  const active = users.filter(u => u.status === 'active');
  const ids = active.map(u => u._id), date = today(), from = week(date), to = shift(from, 6);
  const tasks = await Task.aggregate([
    { $match: { student: { $in: ids }, date: { $gte: overdueRange(date).from, $lte: to } } },
    {
      $group: {
        _id: '$student',
        planned: { $sum: { $cond: [{ $gte: ['$date', from] }, 1, 0] } },
        done: { $sum: { $cond: [{ $and: ['$done', { $gte: ['$date', from] }] }, 1, 0] } },
        overdue: { $sum: { $cond: [{ $and: [{ $eq: ['$done', false] }, { $lt: ['$date', date] }] }, 1, 0] } }
      }
    }
  ]);
  const study = await Study.aggregate([{ $match: { student: { $in: ids }, running: false, date: { $gte: from, $lte: to } } }, { $group: { _id: '$student', minutes: { $sum: '$minutes' } } }]);
  const tests = await Exam.aggregate([{ $match: { student: { $in: ids }, state: 'submitted' } }, { $group: { _id: '$student', scores: { $topN: { sortBy: { submittedAt: -1 }, output: '$score', n: 2 } } } }]);
  const chats = await unread(active.map(u => u.chat!), false);
  const rows = await Task.find({ student: trusted({ $in: ids }), date: between({ from, to }) }).select('student date done').sort('date order _id');
  const byStudent = new Map(tasks.map(t => [t._id, t]));
  const minutes = new Map(study.map(t => [t._id, t.minutes]));
  const scores = new Map(tests.map(t => [t._id, t.scores]));
  const counts = new Map(chats.map(t => [t.student, t.unread]));
  return {
    pending: users.filter(u => u.status === 'pending').map(publicUser),
    students: active.map(u => {
      const { planned = 0, done = 0, overdue = 0 } = byStudent.get(u.id) ?? {};
      const latest = scores.get(u.id) ?? [];
      return {
        student: publicUser(u),
        planned,
        done,
        overdue,
        studyMinutes: minutes.get(u.id) ?? 0,
        latest: latest[0] ?? null,
        week: rows.filter(t => t.student === u.id).map(({ _id, date, done }) => ({ _id, date, done })),
        unread: counts.get(u.id) ?? 0,
        reasons: attention(+(u.lastActivity ?? u.createdAt), overdue, latest.map((s: { plain: number; }) => s.plain))
      };
    })
  };
};

const stats: Service<'empty'> = async () => {
  const date = today(), from = week(date), inWeek = between({ from, to: shift(from, 6) });
  const [study] = await Study.aggregate([{ $match: { running: false, date: { $gte: from, $lte: shift(from, 6) } } }, { $group: { _id: null, minutes: { $sum: '$minutes' } } }]);
  return {
    students: await User.countDocuments({ role: 'student', status: 'active', disabled: false }),
    consultants: await User.countDocuments({ role: 'consultant', status: 'active', disabled: false }),
    pending: await User.countDocuments({ role: 'consultant', status: 'pending' }),
    planned: await Task.countDocuments({ date: inWeek }),
    done: await Task.countDocuments({ date: inWeek, done: true }),
    studyMinutes: study?.minutes ?? 0
  };
};

export function reports(route: Route) {
  route('get', '/admin/stats', 'admin', 'empty', stats);
  route('get', '/students/:student/progress', 'pair', 'range', getProgress);
  route('get', '/today', 'student', 'empty', getToday);
  route('get', '/overview', 'consultant', 'empty', overview);
}
