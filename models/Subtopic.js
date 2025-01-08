// models/Subtopic.js
const mongoose = require('mongoose');

const subtopicSchema = new mongoose.Schema({
    title: { type: String, required: true },
    lesson: { type: mongoose.Schema.Types.ObjectId, ref: 'Lesson', required: true }
});

module.exports = mongoose.model('Subtopic', subtopicSchema);
