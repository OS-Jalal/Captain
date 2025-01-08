// routes/bookRoutes.js
const express = require('express');
const router = express.Router();
const { createBook, getBooks } = require('../controllers/bookController');
const { protect, admin } = require('../middleware/authMiddleware');

// Create and Get Books
router.route('/').post(protect, admin, createBook).get(protect, getBooks);

module.exports = router;
