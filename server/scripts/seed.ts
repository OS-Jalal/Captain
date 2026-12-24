import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { levels } from '@captain/shared';
import { Item, User, Chat, uid } from '../src/models.ts';
import { temporary, random } from '../src/sessions.ts';
import { audit } from '../src/core.ts';

async function add(depth: number, items: object, parent?: string) {
  const entries = Array.isArray(items) ? items.map(title => [title, null]) : Object.entries(items);
  for (const [title, children] of entries) {
    const item = await Item.create({ level: levels[depth], parent, title });
    if (children) await add(depth + 1, children, item._id);
  }
}

async function seed() {
  if (!process.env.MONGO_URI) throw Error();
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db!;
  for (const collection of await db.listCollections().toArray()) {
    if (await db.collection(collection.name).findOne({})) {
      console.error('Refusing to seed a non-empty database');
      process.exitCode = 1;
      return;
    }
  }
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  await add(0, JSON.parse(await readFile(new URL('./curriculum.json', import.meta.url), 'utf8')));
  const coach = temporary('consultant'), student = temporary('student');
  const owner = await User.create({
    role: 'consultant',
    status: 'active',
    username: 'consultant',
    name: 'Consultant',
    code: random().slice(0, 12).toUpperCase(),
    password: await bcrypt.hash(coach, 12)
  });
  const chat = await Chat.create({ consultant: owner.id, student: uid() });
  await User.create({
    _id: chat.student,
    role: 'student',
    username: 'student',
    name: 'Student',
    status: 'active',
    consultant: owner.id,
    chat: chat.id,
    password: await bcrypt.hash(student, 12)
  });
  await audit('seed');
  console.log('consultant', coach);
  console.log('student', student);
}
try {
  await seed();
} catch {
  console.error('Seed failed. Check MONGO_URI and curriculum data.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
