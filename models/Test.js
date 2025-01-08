// models/Test.js
const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    options: [{ type: String, required: true }],
    correctAnswer: { type: Number, required: true }
});

const testSchema = new mongoose.Schema({
    title: { type: String, required: true },
    questions: [questionSchema],
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    answers: [{ type: Number }],
    result: { type: Number } // Success percentage
});

module.exports = mongoose.model('Test', testSchema);
