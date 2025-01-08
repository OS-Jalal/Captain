// models/Lesson.js
const mongoose = require('mongoose');

const lessonSchema = new mongoose.Schema({
    title: { type: String, required: true },
    chapter: { type: mongoose.Schema.Types.ObjectId, ref: 'Chapter', required: true },
    subtopics: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subtopic' }]
});

module.exports = mongoose.model('Lesson', lessonSchema);
