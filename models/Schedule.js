// models/Schedule.js
const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    lesson: { type: mongoose.Schema.Types.ObjectId, ref: 'Lesson', required: true },
    time: { type: Number, required: true }, // Time in minutes
    testCount: { type: Number, default: 0 },
    correctAnswers: { type: Number, default: 0 },
    wrongAnswers: { type: Number, default: 0 },
    completed: { type: Boolean, default: false } // To track if the task is completed
});

const scheduleSchema = new mongoose.Schema({
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true }, // e.g., 'Monday'
    tasks: [taskSchema]
});

module.exports = mongoose.model('Schedule', scheduleSchema);
