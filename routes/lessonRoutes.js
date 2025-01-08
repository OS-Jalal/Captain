// routes/lessonRoutes.js
const express = require('express');
const router = express.Router();
const { createLesson, getLessons } = require('../controllers/lessonController');
const { protect, admin } = require('../middleware/authMiddleware');

// Create and Get Lessons
router.route('/').post(protect, admin, createLesson).get(protect, getLessons);

module.exports = router;
