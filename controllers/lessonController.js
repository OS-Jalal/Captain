// controllers/lessonController.js
const Lesson = require('../models/Lesson');
const Book = require('../models/Book');
const asyncHandler = require('express-async-handler');

// Create Lesson (Admin Only)
const createLesson = asyncHandler(async (req, res) => {
    const { title, bookId } = req.body;

    if (!title || !bookId) {
        res.status(400);
        throw new Error('Lesson title and book ID are required');
    }

    const book = await Book.findById(bookId);
    if (!book) {
        res.status(404);
        throw new Error('Book not found');
    }

    const lesson = await Lesson.create({ title, book: bookId });

    book.lessons.push(lesson._id);
    await book.save();

    res.status(201).json(lesson);
});

// Get All Lessons
const getLessons = asyncHandler(async (req, res) => {
    const lessons = await Lesson.find()
        .populate({
            path: 'book',
            populate: { path: 'grade', populate: { path: 'category', select: 'name' } }
        });
    res.json(lessons);
});

module.exports = { createLesson, getLessons };
