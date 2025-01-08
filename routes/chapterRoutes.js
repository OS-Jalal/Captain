// routes/chapterRoutes.js
const express = require('express');
const router = express.Router();
const { createChapter, getChapters } = require('../controllers/chapterController');
const { protect, admin } = require('../middleware/authMiddleware');
const { body } = require('express-validator');

// ایجاد و دریافت فصل‌ها
router.route('/')
    .post(protect, admin, [
        body('title', 'Chapter title is required').not().isEmpty(),
        body('bookId', 'Invalid book ID').isMongoId()
    ], createChapter)
    .get(protect, getChapters);

module.exports = router;
