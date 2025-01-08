// models/Grade.js
const mongoose = require('mongoose');

const gradeSchema = new mongoose.Schema({
    number: { type: Number, required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    subjects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }]
});

module.exports = mongoose.model('Grade', gradeSchema);
