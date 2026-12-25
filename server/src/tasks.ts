import type { Service } from './core.ts';
import { validResult, shift, type DTO } from '@captain/shared';
import { Task, Copy, Exam, uid, trusted } from './models.ts';
import { locked, need, fail, studentFor, type Route } from './core.ts';
import { itemKeys, references } from './curriculum.ts';
export const between = ({ from, to }: DTO['range']) => trusted({ $gte: from, $lte: to });

async function validate(student: string, d: { lesson: string, subtopic?: string | null, test?: string | null; }) {
  await references(d.lesson, d.subtopic);
  if (d.test) need(await Exam.exists({ _id: d.test, student, state: trusted({ $ne: 'draft' }) }));
}

function duplicate(t: InstanceType<typeof Task>, date: string, order: number) {
  const { student, lesson, subtopic, minutes, questionCount, note, test } = t;
  return { _id: uid(), student, lesson, subtopic, minutes, questionCount, note, test, date, order };
}

const listTasks: Service<'range'> = ({ student }, r) => Task.find({ student, date: between(r) }).sort('date order _id');

const createTask: Service<'assignment'> = async ({ student }, d) => {
  return locked(itemKeys(d.lesson, d.subtopic), async () => {
    await validate(student, d);
    return Task.create({ ...d, student });
  });
};

const editTask: Service<'edit'> = async ({ student, id }, d) => {
  const t = need(await Task.findOne({ _id: id, student }));
  const next = { ...t.toObject(), ...d };
  return locked(itemKeys(next.lesson, next.subtopic), async () => {
    if (d.lesson || d.subtopic || d.test) await validate(student, next);
    const updated = await Task.findOneAndUpdate(
      { _id: id, student, $expr: trusted({ $lte: [{ $add: ['$correct', '$wrong'] }, next.questionCount] }) },
      { $set: d },
      { returnDocument: 'after' }
    );
    return updated ?? fail('COUNT');
  });
};

const recordResult: Service<'result'> = async ({ student, id }, d) => {
  const t = need(await Task.findOne({ _id: id, student }));
  if (!validResult(d, t.questionCount)) fail('COUNT');
  return await Task.findOneAndUpdate(
    { _id: id, student, questionCount: trusted({ $gte: d.correct + d.wrong }) },
    { $set: { ...d, recorded: true, doneAt: d.done ? t.doneAt ?? new Date() : null } },
    { returnDocument: 'after' }
  ) ?? fail('COUNT');
};

const deleteTask: Service<'remove'> = async ({ student, id }, d) => {
  need(await Task.exists({ _id: id, student }));
  if (!(await Task.deleteOne({ _id: id, student, ...!d.force && { recorded: false } })).deletedCount) fail('HAS_RESULTS');
};

const duplicateTask: Service<'duplicate'> = async ({ student, id }, d) => {
  const t = need(await Task.findOne({ _id: id, student }));
  return locked(itemKeys(t.lesson, t.subtopic), async () => {
    await validate(student, t);
    return Task.create(duplicate(t, d.date, d.order));
  });
};

// A stored copy makes a retried request finish the same rows instead of adding them again.
async function copyRows(source: string, student: string, d: { key: string, from: string, to: string; }) {
  let copy = await Copy.findOne({ student, key: d.key });
  if (!copy) {
    const found = await Task.find({ student: source, date: between({ from: d.from, to: shift(d.from, 6) }) });
    const rows = [];
    for (const t of found) {
      // A test belongs to one student, so the link does not travel to another.
      const row = { ...duplicate(t, shift(t.date, (Date.parse(d.to) - Date.parse(d.from)) / 86400000), t.order), student };
      if (source !== student) row.test = undefined;
      await validate(student, row);
      rows.push(row);
    }
    copy = await Copy.create({ ...d, student, rows });
  }
  if (copy.from !== d.from || copy.to !== d.to) fail('COPY_KEY');
  if (!copy.complete) {
    for (const row of copy.rows) {
      await locked(itemKeys(row.lesson, row.subtopic), async () => {
        await validate(student, row);
        await Task.updateOne({ _id: row._id }, { $setOnInsert: row }, { upsert: true });
      });
    }
    copy.complete = true;
    await copy.save();
  }
  return copy.rows.map(r => r._id);
}

const copyWeek: Service<'copy'> = async ({ student }, d) => ({ ids: await copyRows(student, student, d) });

const shareWeek: Service<'shareWeek'> = async ({ user }, { student: source, students, from, key }) => {
  const targets = [...new Set(students)].filter(id => id !== source);
  return locked([source, ...targets].map(id => 'assignment:' + id), async () => {
    for (const id of [source, ...targets]) await studentFor(user, id);
    let tasks = 0;
    for (const id of targets) tasks += (await copyRows(source, id, { key: 'share:' + key, from, to: from })).length;
    return { students: targets.length, tasks };
  });
};

export function tasks(route: Route) {
  const root = '/students/:student/tasks', one = root + '/:id';
  route('get', root, 'pair', 'range', listTasks);
  route('post', root, 'consultant', 'assignment', createTask);
  route('patch', one, 'consultant', 'edit', editTask);
  route('put', one + '/result', 'student', 'result', recordResult);
  route('delete', one, 'consultant', 'remove', deleteTask);
  route('post', one + '/duplicate', 'consultant', 'duplicate', duplicateTask);
  route('post', root + '/copy-week', 'consultant', 'copy', copyWeek);
  route('post', '/share/week', 'consultant', 'shareWeek', shareWeek);
}
