// controllers/gradeController.js
const Grade = require('../models/Grade');
const Category = require('../models/Category');
const asyncHandler = require('express-async-handler');

// Create Grade (Admin Only)
const createGrade = asyncHandler(async (req, res) => {
    const { number, categoryId } = req.body;

    if (!number || !categoryId) {
        res.status(400);
        throw new Error('Grade number and category ID are required');
    }

    const category = await Category.findById(categoryId);
    if (!category) {
        res.status(404);
        throw new Error('Category not found');
    }

    const gradeExists = await Grade.findOne({ number, category: categoryId });
    if (gradeExists) {
        res.status(400);
        throw new Error('Grade already exists');
    }

    const grade = await Grade.create({ number, category: categoryId });

    category.grades.push(grade._id);
    await category.save();

    res.status(201).json(grade);
});

// Get All Grades
const getGrades = asyncHandler(async (req, res) => {
    const grades = await Grade.find()
        .populate('books')
        .populate({
            path: 'category',
            select: 'name'
        });
    res.json(grades);
});

module.exports = { createGrade, getGrades };
