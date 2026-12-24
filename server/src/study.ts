import type { Service } from './core.ts';
import { timerUpdate, timerActions, today } from '@captain/shared';
import { Study, Task } from './models.ts';
import { need, fail, type Route } from './core.ts';
import { between } from './tasks.ts';

const listStudy: Service<'range'> = ({ student }, r) => Study.find({ student, date: between(r), running: false }).sort('date');

const addManual: Service<'manual'> = async ({ student }, d) => {
  if (d.task) need(await Task.exists({ _id: d.task, student }));
  return Study.create({ ...d, student, manual: true });
};

const deleteManual: Service<'empty'> = async ({ student, id }) => {
  need(await Study.findOneAndDelete({ _id: id, student, manual: true }));
};

const startTimer: Service<'timer'> = async ({ user: u }, d) => {
  if (d.task) need(await Task.exists({ _id: d.task, student: u.id }));
  try {
    return await Study.create({ ...d, student: u.id, date: today(), running: true, since: Date.now() });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) fail('TIMER_RUNNING');
    throw e;
  }
};

const updateTimer = (action: typeof timerActions[number]): Service<'empty'> => async ({ user: u }) => {
  const t = need(await Study.findOne({ student: u.id, running: true }));
  const filter = { _id: t._id, running: true, __v: t.__v };
  if (action === 'discard') {
    if (!(await Study.deleteOne(filter)).deletedCount) fail();
    return;
  }
  const update = timerUpdate(t, action);
  if (!update) fail();
  return await Study.findOneAndUpdate(filter, { $set: update, $inc: { __v: 1 } }, { returnDocument: 'after' }) ?? fail();
};

export function study(route: Route) {
  const root = '/students/:student/study';
  route('get', root, 'pair', 'range', listStudy);
  route('post', root, 'student', 'manual', addManual);
  route('delete', root + '/:id', 'student', 'empty', deleteManual);
  route('post', '/timer/start', 'student', 'timer', startTimer);
  for (const action of timerActions) route('post', '/timer/' + action, 'student', 'empty', updateTimer(action));
}
