// Creates the admin account, or sets a new password for it.
// Reads ADMIN_USERNAME and ADMIN_PASSWORD from the environment, so the password is never in the code.
import mongoose from 'mongoose';
import { User } from '../src/models/user.js';
import * as v from '../src/lib/validate.js';

const username = v.username.parse(process.env.ADMIN_USERNAME ?? 'admin');
const parsed = v.password.safeParse(process.env.ADMIN_PASSWORD ?? '');
if (!parsed.success) {
  console.error(`ADMIN_PASSWORD: ${parsed.error.issues[0].message}`);
  process.exit(1);
}
await mongoose.connect(process.env.MONGO_URI);
const user = (await User.findOne({ username })) ?? new User({ username, name: 'مدیر', role: 'admin' });
if (user.role !== 'admin') {
  console.error(`"${username}" belongs to another user`);
  process.exitCode = 1;
} else {
  user.password = parsed.data;
  await user.save();
  console.log(`Admin "${username}" is ready`);
}
await mongoose.disconnect();
