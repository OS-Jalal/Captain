import { Router } from 'express';
import { z } from 'zod';
import { LEVELS } from '../models/curriculum.js';
import { GRADES } from '../models/user.js';
import { Schedule } from '../models/study.js';
import { requireRole } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';

const shape = ({ label, parent }) => (doc) => ({ id: doc.id, [label]: doc[label], ...(parent && { [`${parent}Id`]: doc[parent].toString() }) });

function levelRoutes(level, index) {
  const { Model, label, parent } = level;
  const child = LEVELS[index + 1];
  const router = Router();
  const toJson = shape(level);
  const labelSchema = label === 'number' ? z.coerce.number().refine((n) => GRADES.includes(n), 'Grade must be 10, 11 or 12') : v.title;
  const parentKey = `${parent}Id`;
  const params = z.object({ id: v.id });

  router.get('/', v.validate({ query: parent ? z.object({ [parentKey]: v.id.optional() }) : z.object({}) }), async (req, res) => {
    const parentId = req.valid.query[parentKey];
    const docs = await Model.find(parentId ? { [parent]: parentId } : {}).sort('_id');
    res.json(docs.map(toJson));
  });

  router.use(requireRole('admin'));
  router.post('/', v.validate({ body: z.object({ [label]: labelSchema, ...(parent && { [parentKey]: v.id }) }) }), async (req, res) => {
    const data = { [label]: req.valid.body[label] };
    if (parent) {
      data[parent] = req.valid.body[parentKey];
      if (!(await LEVELS[index - 1].Model.exists({ _id: data[parent] }))) throw notFound(LEVELS[index - 1].Model.modelName);
    }
    res.status(201).json(toJson(await Model.create(data)));
  });
  router.put('/:id', v.validate({ params, body: z.object({ [label]: labelSchema }) }), async (req, res) => {
    const doc = await Model.findByIdAndUpdate(req.valid.params.id, req.valid.body, { returnDocument: 'after' });
    if (!doc) throw notFound(Model.modelName);
    res.json(toJson(doc));
  });
  router.delete('/:id', v.validate({ params }), async (req, res) => {
    const { id } = req.valid.params;
    const inUse = (child && (await child.Model.exists({ [child.parent]: id }))) || (Model.modelName === 'Lesson' && (await Schedule.exists({ 'tasks.lesson': id })));
    if (inUse) throw new HttpError(409, 'This item is still in use');
    if (!(await Model.findByIdAndDelete(id))) throw notFound(Model.modelName);
    res.status(204).end();
  });
  return router;
}

export function curriculumRoutes() {
  const router = Router();
  /** The whole tree in one request, for the planner and the editor. */
  router.get('/curriculum', async (_req, res) => {
    const lists = await Promise.all(LEVELS.map(({ Model }) => Model.find().sort('_id')));
    res.json(Object.fromEntries(LEVELS.map((level, i) => [level.path, lists[i].map(shape(level))])));
  });
  LEVELS.forEach((level, i) => router.use(`/${level.path}`, levelRoutes(level, i)));
  return router;
}
