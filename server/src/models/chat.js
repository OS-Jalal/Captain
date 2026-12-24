import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const chatSchema = new mongoose.Schema(
  {
    consultant: { type: ObjectId, ref: 'User', required: true, index: true },
    student: { type: ObjectId, ref: 'User', required: true, unique: true },
  },
  { timestamps: true },
);
export const Chat = mongoose.model('Chat', chatSchema);

const messageSchema = new mongoose.Schema({
  chat: { type: ObjectId, ref: 'Chat', required: true },
  sender: { type: ObjectId, ref: 'User', required: true },
  message: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
});
messageSchema.index({ chat: 1, _id: -1 });
export const Message = mongoose.model('Message', messageSchema);
