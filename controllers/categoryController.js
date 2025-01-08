// controllers/categoryController.js
const Category = require('../models/Category');
const asyncHandler = require('express-async-handler');

// Create Category (Admin Only)
const createCategory = asyncHandler(async (req, res) => {
    const { name } = req.body;

    if (!name) {
        res.status(400);
        throw new Error('Category name is required');
    }

    const categoryExists = await Category.findOne({ name });

    if (categoryExists) {
        res.status(400);
        throw new Error('Category already exists');
    }

    const category = await Category.create({ name });

    res.status(201).json(category);
});

// Get All Categories
const getCategories = asyncHandler(async (req, res) => {
    const categories = await Category.find().populate('grades');
    res.json(categories);
});

module.exports = { createCategory, getCategories };
