// models/Chapter.js
const mongoose = require('mongoose');

const chapterSchema = new mongoose.Schema({
    title: { type: String, required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    lessons: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Lesson' }]
});

module.exports = mongoose.model('Chapter', chapterSchema);
