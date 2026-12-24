import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const count = { type: Number, default: 0, min: 0 };
const student = { type: ObjectId, ref: 'User', required: true };

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

const scheduleSchema = new mongoose.Schema({
  student,
  day: { type: String, enum: DAYS, required: true },
  tasks: [
    {
      book: { type: ObjectId, ref: 'Book', required: true },
      lesson: { type: ObjectId, ref: 'Lesson', required: true },
      time: { type: Number, required: true, min: 1 }, // minutes
      testCount: count,
      correctAnswers: count,
      wrongAnswers: count,
      completed: { type: Boolean, default: false },
    },
  ],
});
scheduleSchema.index({ student: 1, day: 1 }, { unique: true });
export const Schedule = mongoose.model('Schedule', scheduleSchema);

const testSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    student: { ...student, index: true },
    questions: [{ question: String, options: [String], correctAnswer: Number }],
    /** null marks a question left blank */
    answers: { type: [Number], default: undefined },
    correct: Number,
    result: Number, // percentage
    submittedAt: Date,
  },
  { timestamps: true },
);
export const Test = mongoose.model('Test', testSchema);

const dailyStudySchema = new mongoose.Schema({
  student,
  date: { type: String, required: true }, // YYYY-MM-DD, the student's own calendar day
  completedBoxes: count,
  totalBoxes: count,
});
dailyStudySchema.index({ student: 1, date: 1 }, { unique: true });
export const DailyStudy = mongoose.model('DailyStudy', dailyStudySchema);
