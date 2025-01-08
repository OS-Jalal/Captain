// models/Category.js
const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
    name: { type: String, required: true },
    grades: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Grade' }]
});

module.exports = mongoose.model('Category', categorySchema);
