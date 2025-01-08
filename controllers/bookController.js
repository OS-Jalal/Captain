// controllers/bookController.js
const Book = require('../models/Book');
const Grade = require('../models/Grade');
const asyncHandler = require('express-async-handler');

// Create Book (Admin Only)
const createBook = asyncHandler(async (req, res) => {
    const { title, gradeId } = req.body;

    if (!title || !gradeId) {
        res.status(400);
        throw new Error('Book title and grade ID are required');
    }

    const grade = await Grade.findById(gradeId);
    if (!grade) {
        res.status(404);
        throw new Error('Grade not found');
    }

    // ایجاد کتاب با فیلد grade
    const book = await Book.create({ title, grade: gradeId });

    // افزودن کتاب به آرایه‌ی books در سند grade
    grade.books.push(book._id);
    await grade.save();

    res.status(201).json(book);
});

// Get All Books with Optional Grade Filter
const getBooks = asyncHandler(async (req, res) => {
    const { gradeId } = req.query;
    let filter = {};
    if (gradeId) {
        filter.grade = gradeId;
    }

    const books = await Book.find(filter)
        .populate('chapters') // بستگی دارد آیا می‌خواهید chapters را پاپیولیت کنید
        .populate({
            path: 'grade',
            populate: { path: 'category', select: 'name' }
        });
    res.json(books);
});

module.exports = { createBook, getBooks };
