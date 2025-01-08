// routes/gradeRoutes.js
const express = require('express');
const router = express.Router();
const { createGrade, getGrades } = require('../controllers/gradeController');
const { protect, admin } = require('../middleware/authMiddleware');

// Create and Get Grades
router.route('/').post(protect, admin, createGrade).get(protect, getGrades);

module.exports = router;
