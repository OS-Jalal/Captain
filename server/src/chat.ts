import type { Service } from './core.ts';
import { Chat, Message, Task, Exam, User, trusted } from './models.ts';
import { locked, need, fail, type Route, type Context } from './core.ts';

async function thread(c: Context) {
  if (c.user.role === 'student') return need(await Chat.findOne({ _id: c.id, student: c.user.id }));
  const u = need(await User.findOne({ chat: c.id, consultant: c.user.id, status: 'active', role: 'student' }));
  return need(await Chat.findOne({ _id: c.id, student: u.id, consultant: c.user.id }));
}

export async function unread(ids: string[], student: boolean) {
  const chats = await Chat.find({ _id: trusted({ $in: ids }) });
  const rows = await Message.aggregate<{ _id: string, n: number; }>([
    { $match: { chat: { $in: ids } } },
    { $lookup: { from: Chat.collection.name, localField: 'chat', foreignField: '_id', as: 'thread' } },
    { $unwind: '$thread' },
    {
      $match: {
        $expr: {
          $and: [{ $eq: ['$sender', student ? '$thread.consultant' : '$thread.student'] }, { $gt: ['$position', student ? '$thread.studentRead' : '$thread.consultantRead'] }]
        }
      }
    },
    { $group: { _id: '$chat', n: { $sum: 1 } } }
  ]);
  const counts = new Map(rows.map(r => [r._id, r.n]));
  return chats.map(t => ({ ...t.toObject(), unread: counts.get(t._id) ?? 0 }));
}

const listChats: Service<'empty'> = async c => {
  const student = c.user.role === 'student';
  const ids = student ? await Chat.distinct('_id', { student: c.user.id }) : await User.distinct('chat', { consultant: c.user.id, status: 'active' });
  return unread(ids.filter((v): v is string => !!v), student);
};

const messages: Service<'messages'> = async (c, d) => {
  const t = await thread(c);
  const rows = await Message.find({
    chat: t._id,
    ...d.before && { position: trusted({ $lt: d.before }) },
    ...d.after && { position: trusted({ $gt: d.after }) }
  }).sort(d.after ? 'position' : '-position').limit(50);
  return d.after ? rows : rows.reverse();
};

const sendMessage: Service<'message'> = async (c, d) => {
  const student = need(await Chat.findById(c.id)).student;
  return locked(['assignment:' + student], async () => {
    const t = await thread(c);
    if (c.user.role === 'student' && !await User.exists({ _id: student, chat: t.id })) fail('NOT_FOUND', 404);
    const key = { chat: t._id, sender: c.user.id, clientId: d.clientId };
    const old = await Message.findOne(key);
    if (old) return old;
    if (d.task) need(await Task.exists({ _id: d.task, student: t.student }));
    if (d.test) need(await Exam.exists({ _id: d.test, student: t.student, state: trusted({ $ne: 'draft' }) }));
    const next = need(await Chat.findByIdAndUpdate(t._id, { $inc: { seq: 1 } }, { returnDocument: 'after' }));
    const m = await Message.create({ ...key, ...d, position: next.seq });
    c.notify(t.student, t.consultant);
    return m;
  });
};

const read: Service<'read'> = async (c, d) => {
  const student = need(await Chat.findById(c.id)).student;
  return locked(['assignment:' + student], async () => {
    const t = await thread(c);
    if (d.position > t.seq) fail('INVALID', 400);
    const field = c.user.role === 'student' ? 'studentRead' : 'consultantRead';
    await Chat.updateOne({ _id: t._id }, { $max: { [field]: d.position } });
  });
};

export function chat(route: Route) {
  route('get', '/chats', 'chat', 'empty', listChats);
  route('get', '/chats/:id/messages', 'chat', 'messages', messages);
  route('post', '/chats/:id/messages', 'chat', 'message', sendMessage);
  route('post', '/chats/:id/read', 'chat', 'read', read);
}
