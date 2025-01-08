// routes/subtopicRoutes.js
const express = require('express');
const router = express.Router();
const { createSubtopic, getSubtopics } = require('../controllers/subtopicController');
const { protect, admin } = require('../middleware/authMiddleware');
const { body } = require('express-validator');

// ایجاد و دریافت ریزمباحث
router.route('/')
    .post(protect, admin, [
        body('title', 'Subtopic title is required').not().isEmpty(),
        body('lessonId', 'Invalid lesson ID').isMongoId()
    ], createSubtopic)
    .get(protect, getSubtopics);

module.exports = router;
