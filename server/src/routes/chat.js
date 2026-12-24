import { Router } from 'express';
import { z } from 'zod';
import { Chat, Message } from '../models/chat.js';
import { findStudentFor, requireRole } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';

const messageJson = (m) => ({ id: m.id, chatId: m.chat.toString(), senderId: m.sender.toString(), message: m.message, timestamp: m.timestamp });
const personJson = (u) => ({ id: u.id, name: u.name });

export function chatRoutes() {
  const router = Router();
  router.use(requireRole('student', 'consultant'));
  const mine = (user) => ({ [user.role]: user._id });

  async function chatJson(chat) {
    await chat.populate('consultant student', 'name');
    const last = await Message.findOne({ chat: chat._id }).sort('-_id');
    return { id: chat.id, consultant: personJson(chat.consultant), student: personJson(chat.student), lastMessage: last && messageJson(last) };
  }

  /** Opens the chat of a student and their consultant. Students send no body. */
  router.post('/', v.validate({ body: z.object({ studentId: v.id.optional() }) }), async (req, res) => {
    const studentId = req.user.role === 'student' ? req.user.id : req.valid.body.studentId;
    if (!studentId) throw new HttpError(400, 'studentId is required');
    const student = await findStudentFor(req.user, studentId);
    const chat = await Chat.findOneAndUpdate({ student: student._id }, { consultant: student.consultant }, { upsert: true, returnDocument: 'after' });
    res.json(await chatJson(chat));
  });
  router.get('/', async (req, res) => {
    const chats = await Chat.find(mine(req.user)).sort('-updatedAt');
    res.json(await Promise.all(chats.map(chatJson)));
  });

  const query = z.object({ before: v.id.optional() });
  router.get('/:chatId/messages', v.validate({ params: z.object({ chatId: v.id }), query }), async (req, res) => {
    const chat = await Chat.findOne({ _id: req.valid.params.chatId, ...mine(req.user) });
    if (!chat) throw notFound('Chat');
    const { before } = req.valid.query;
    const messages = await Message.find({ chat: chat._id, ...(before && { _id: { $lt: before } }) }).sort('-_id').limit(50);
    res.json(messages.reverse().map(messageJson));
  });

  const body = z.object({ chatId: v.id, message: z.string().trim().min(1).max(2000) });
  router.post('/message', v.validate({ body }), async (req, res) => {
    const chat = await Chat.findOneAndUpdate({ _id: req.valid.body.chatId, ...mine(req.user) }, { updatedAt: new Date() });
    if (!chat) throw notFound('Chat');
    const message = messageJson(await Message.create({ chat: chat._id, sender: req.user._id, message: req.valid.body.message }));
    req.app.get('io')?.to([`user:${chat.student}`, `user:${chat.consultant}`]).emit('messageReceived', message);
    res.status(201).json(message);
  });
  return router;
}
