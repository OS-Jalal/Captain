import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { username, password, safePassword } from '@captain/shared';
import { User } from '../src/models.ts';
import { audit } from '../src/core.ts';
const name = username.safeParse(process.env.ADMIN_USERNAME);
const secret = password.safeParse(process.env.ADMIN_PASSWORD);
if (!name.success || !secret.success || !safePassword(secret.data, name.data) || !process.env.MONGO_URI) {
  console.error('Check ADMIN_USERNAME, ADMIN_PASSWORD and MONGO_URI');
  process.exitCode = 1;
} else try {
  await mongoose.connect(process.env.MONGO_URI);
  await User.init();
  const u = await User.create({
    role: 'admin',
    name: name.data,
    username: name.data,
    status: 'active',
    password: await bcrypt.hash(secret.data, 12)
  });
  await audit('admin.create', undefined, u._id);
  console.log('Admin created');
} catch {
  console.error('Cannot create admin. Check database access and username availability.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
