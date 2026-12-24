import type { Service } from './core.ts';
import { levels } from '@captain/shared';
import { Item, Task, Exam } from './models.ts';
import { locked, need, fail, audit, type Route } from './core.ts';

export function itemKeys(...ids: (string | null | undefined)[]) {
  return ids.filter(Boolean).map(id => 'item:' + id);
}

async function active(id: string, level: typeof levels[number]) {
  const item = need(await Item.findOne({ _id: id, level, archived: false }));
  await parent(item.level, item.parent);
  return item;
}

async function parent(level: typeof levels[number], id?: string | null) {
  const index = levels.indexOf(level);
  if (Boolean(index) !== Boolean(id)) fail('PARENT', 400);
  if (id) await active(id, levels[index - 1]);
}

export async function references(lesson?: string | null, subtopic?: string | null) {
  if (lesson) await active(lesson, 'lesson');
  if (subtopic && (await active(subtopic, 'subtopic')).parent !== lesson) fail('PARENT', 400);
}

const listItems: Service<'empty'> = c => {
  if (c.user.status !== 'active') fail('NOT_FOUND', 404);
  return Item.find();
};

const createItem: Service<'item'> = async (c, d) => {
  const item = await locked(itemKeys(d.parent), async () => {
    await parent(d.level, d.parent);
    return Item.create(d);
  });
  await audit('create', c.user.id, item.id);
  return item;
};

const updateItem: Service<'updateItem'> = async (c, d) => {
  const updated = await locked(itemKeys(c.id, d.parent), async () => {
    const item = need(await Item.findById(c.id));
    if (d.parent || d.archived === false) await parent(item.level, d.parent ?? item.parent);
    if (item.level === 'subtopic' && d.parent && item.parent !== d.parent && await Task.exists({ subtopic: c.id })) fail('IN_USE');
    item.set(d);
    return item.save();
  });
  await audit('update', c.user.id, c.id);
  return updated;
};

const usage = async (c: { id: string }) => {
    const id = c.id;
    need(await Item.exists({ _id: id }));
    return {
      children: await Item.countDocuments({ parent: id }),
      tasks: await Task.countDocuments({ $or: [{ lesson: id }, { subtopic: id }] }),
      tests: await Exam.countDocuments({ lesson: id })
    };
};

const deleteItem: Service<'empty'> = async c => {
  await locked(itemKeys(c.id), async () => {
    const id = c.id;
    const fields = await usage(c);
    if (Object.values(fields).some(Boolean)) fail('IN_USE', 409, fields);
    await Item.deleteOne({ _id: id });
  });
  await audit('delete', c.user.id, c.id);
};

export function curriculum(route: Route) {
  route('get', '/curriculum/:id/usage', 'admin', 'empty', usage);
  route('get', '/curriculum', 'self', 'empty', listItems);
  route('post', '/curriculum', 'admin', 'item', createItem);
  route('patch', '/curriculum/:id', 'admin', 'updateItem', updateItem);
  route('delete', '/curriculum/:id', 'admin', 'empty', deleteItem);
}
