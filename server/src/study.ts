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
  if (await Study.exists({ student: u.id, running: true })) fail('TIMER_RUNNING');
  return Study.create({ ...d, student: u.id, date: today(), running: true, since: Date.now() });
};

const updateTimer = (action: typeof timerActions[number]): Service<'empty'> => async ({ user: u }) => {
  const t = need(await Study.findOne({ student: u.id, running: true }));
  const filter = { _id: t._id, running: true, since: t.since ?? null };
  if (action === 'discard') {
    await Study.deleteOne(filter);
    return;
  }
  const update = timerUpdate(t, action);
  if (!update) fail();
  return need(await Study.findOneAndUpdate(filter, update, { returnDocument: 'after' }));
};

export function study(route: Route) {
  const root = '/students/:student/study';
  route('get', root, 'pair', 'range', listStudy);
  route('post', root, 'student', 'manual', addManual);
  route('delete', root + '/:id', 'student', 'empty', deleteManual);
  route('post', '/timer/start', 'student', 'timer', startTimer);
  for (const action of timerActions) route('post', '/timer/' + action, 'student', 'empty', updateTimer(action));
}
