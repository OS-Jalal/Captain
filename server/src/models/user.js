import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const MAJORS = ['Mathematics', 'Experimental', 'Humanities'];
export const GRADES = [10, 11, 12];

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['admin', 'consultant', 'student'], required: true },
    name: { type: String, required: true },
    username: { type: String, required: true, unique: true },
    phone: String,
    gender: { type: String, enum: ['male', 'female'] },
    gradeNumber: { type: Number, enum: GRADES },
    major: { type: String, enum: MAJORS },
    /** short code; students enter their consultant's code when they register */
    code: { type: String, unique: true, sparse: true },
    branch: String,
    consultant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    active: { type: Boolean, default: true },
    password: { type: String, required: true },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.tokenVersion += 1;
});

userSchema.methods.matchPassword = function (value) {
  return bcrypt.compare(value, this.password);
};

userSchema.methods.toPublic = function () {
  const { id, role, name, username, phone, gender, gradeNumber, major, code, branch, active } = this;
  return { id, role, name, username, phone, gender, gradeNumber, major, code, branch, active, consultant: this.consultant?.toString() };
};

export const User = mongoose.model('User', userSchema);

const Counter = mongoose.model('Counter', new mongoose.Schema({ _id: String, value: { type: Number, default: 0 } }));

/** For example B10R001: gender, grade, major and a running number. */
export async function nextCode({ gender, gradeNumber, major }) {
  const { value } = await Counter.findByIdAndUpdate('user-code', { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
  const letter = { Mathematics: 'R', Experimental: 'T', Humanities: 'E' }[major];
  return `${gender === 'male' ? 'B' : 'G'}${gradeNumber}${letter}${String(value).padStart(3, '0')}`;
}
