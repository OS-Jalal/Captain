// routes/categoryRoutes.js
const express = require('express');
const router = express.Router();
const { createCategory, getCategories } = require('../controllers/categoryController');
const { protect, admin } = require('../middleware/authMiddleware');

// Create and Get Categories
router.route('/').post(protect, admin, createCategory).get(protect, getCategories);

module.exports = router;
