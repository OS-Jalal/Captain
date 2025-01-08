// controllers/chapterController.js
const Chapter = require('../models/Chapter');
const Book = require('../models/Book');
const asyncHandler = require('express-async-handler');

// ایجاد فصل (Admin Only)
const createChapter = asyncHandler(async (req, res) => {
    const { title, bookId } = req.body;

    if (!title || !bookId) {
        res.status(400);
        throw new Error('Chapter title and book ID are required');
    }

    const book = await Book.findById(bookId);
    if (!book) {
        res.status(404);
        throw new Error('Book not found');
    }

    const chapter = await Chapter.create({ title, book: bookId });

    book.chapters.push(chapter._id);
    await book.save();

    res.status(201).json(chapter);
});

// دریافت همه فصل‌ها با فیلتر کتاب (اختیاری)
const getChapters = asyncHandler(async (req, res) => {
    const { bookId } = req.query;
    let filter = {};
    if (bookId) {
        filter.book = bookId;
    }

    const chapters = await Chapter.find(filter).populate('lessons');
    res.json(chapters);
});

module.exports = { createChapter, getChapters };
