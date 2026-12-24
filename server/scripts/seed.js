// Fills an empty database with a sample curriculum and one consultant with one student.
// The accounts get a random password, which is printed once.
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { LEVELS } from '../src/models/curriculum.js';
import { User, nextCode } from '../src/models/user.js';
import curriculum from './curriculum.json' with { type: 'json' };

await mongoose.connect(process.env.MONGO_URI);
if (await User.exists({ role: { $ne: 'admin' } })) {
  console.error('The database already has users; nothing was changed');
  process.exitCode = 1;
} else {
  const add = async (depth, items, parentId) => {
    const { Model, label, parent } = LEVELS[depth];
    for (const [value, children] of Array.isArray(items) ? items.map((x) => [x]) : Object.entries(items)) {
      const doc = await Model.findOneAndUpdate({ [label]: value, ...(parent && { [parent]: parentId }) }, {}, { upsert: true, returnDocument: 'after' });
      if (children) await add(depth + 1, children, doc._id);
    }
  };
  await add(0, curriculum);
  const password = `Aa1${randomBytes(9).toString('base64url')}`;
  const common = { phone: '09120000000', gradeNumber: 12, major: 'Mathematics', password };
  const consultant = await User.create({ ...common, role: 'consultant', name: 'مشاور نمونه', username: 'consultant', gender: 'female', code: await nextCode({ ...common, gender: 'female' }) });
  await User.create({ ...common, role: 'student', name: 'دانش‌آموز نمونه', username: 'student', gender: 'male', branch: 'الف', consultant: consultant._id, code: await nextCode({ ...common, gender: 'male' }) });
  console.log(`Users: consultant, student\nPassword for both: ${password}`);
}
await mongoose.disconnect();
