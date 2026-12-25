import mongoose, { Schema, model, Types } from 'mongoose';
import { roles, statuses, levels } from '@captain/shared';
mongoose.set('sanitizeFilter', true);
export const uid = () => new Types.ObjectId().toHexString();
const base = { _id: { type: String, default: uid } };
const str = { type: String, required: true } as const;
const num = { type: Number, default: 0 };
const flag = { type: Boolean, default: false };
const student = { type: String, index: true, required: true } as const;
const user = new Schema({
  ...base,
  role: { ...str, enum: roles },
  status: { ...str, enum: statuses },
  disabled: flag,
  username: { ...str, unique: true },
  name: str,
  phone: String,
  gender: String,
  branch: String,
  major: String,
  gradeNumber: Number,
  code: { type: String, unique: true, sparse: true },
  consultant: { type: String, index: true },
  chat: String,
  password: str,
  version: num,
  forced: flag,
  lastActivity: Date
}, { timestamps: true });
export const User = model('User', user);
export type Account = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof user>>;
export const Session = model('Session', new Schema({
  ...base,
  user: { type: String, index: true },
  hash: { ...str, unique: true },
  version: num,
  device: str,
  created: { type: Date, default: Date.now },
  expires: { type: Date, expires: 0, required: true }
}));
export const Audit = model('Audit', new Schema({ ...base, event: str, actor: String, target: String, at: { type: Date, default: Date.now } }));
const item = new Schema({ ...base, level: { ...str, enum: levels }, title: str, parent: String, archived: flag });
item.index({ level: 1, parent: 1, title: 1 }, { unique: true });
export const Item = model('Item', item);
const task = new Schema({
  ...base,
  student,
  date: str,
  order: num,
  lesson: str,
  subtopic: String,
  minutes: num,
  questionCount: num,
  note: String,
  test: String,
  done: flag,
  correct: num,
  wrong: num,
  doneAt: Date,
  recorded: flag
});
task.index({ student: 1, date: 1, order: 1 });
export const Task = model('Task', task);
const copy = new Schema({ ...base, student, key: str, from: str, to: str, rows: [Schema.Types.Mixed], complete: flag });
copy.index({ student: 1, key: 1 }, { unique: true });
export const Copy = model('Copy', copy);
const study = new Schema({ ...base, student: str, date: str, task: String, minutes: num, ms: num, since: Number, manual: flag, running: flag });
study.index({ student: 1, date: 1 });
study.index({ student: 1 }, { unique: true, partialFilterExpression: { running: true } });
export const Study = model('Study', study);
const question = new Schema({ prompt: str, options: [String], correct: { type: Number, required: true }, explanation: String }, { _id: false });
const exam = new Schema({
  ...base,
  student,
  title: str,
  lesson: String,
  due: String,
  limit: Number,
  questions: [question],
  state: { type: String, default: 'draft' },
  startedAt: Date,
  deadline: Date,
  submittedAt: Date,
  date: String,
  answers: [Number],
  saveOrder: Number,
  corrected: flag,
  origin: String,
  score: Schema.Types.Mixed
}, { optimisticConcurrency: true });
exam.index({ state: 1, deadline: 1 });
exam.index({ state: 1, due: 1 });
exam.index({ student: 1, origin: 1 });
export const Exam = model('Exam', exam);
export const Chat = model('Chat', new Schema({ ...base, student, consultant: str, studentRead: num, consultantRead: num, seq: num }));
const message = new Schema({
  ...base,
  chat: str,
  sender: str,
  clientId: str,
  text: str,
  task: String,
  test: String,
  position: num,
  at: { type: Date, default: Date.now }
});
message.index({ chat: 1, sender: 1, clientId: 1 }, { unique: true });
message.index({ chat: 1, position: 1 }, { unique: true });
export const Message = model('Message', message);
export const trusted = mongoose.trusted;
