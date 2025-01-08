// routes/testRoutes.js
const express = require('express');
const router = express.Router();
const { createTest, submitTest, getStudentTests, getOwnTests } = require('../controllers/testController');
const { protect, consultant, student } = require('../middleware/authMiddleware');
const { body, param } = require('express-validator');

// Create Test (Consultant Only)
router.post('/', protect, consultant, [
    body('title', 'Title is required').not().isEmpty(),
    body('questions', 'Questions must be an array').isArray({ min: 1 }),
    body('studentId', 'Invalid student ID').isMongoId()
], createTest);

// Submit Test Answers (Student Only)
router.post('/submit', protect, student, [
    body('testId', 'Invalid test ID').isMongoId(),
    body('answers', 'Answers must be an array').isArray()
], submitTest);

// Get Tests for a Student (Consultant Only)
router.get('/student/:studentId', protect, consultant, [
    param('studentId', 'Invalid student ID').isMongoId()
], getStudentTests);

// Get Own Tests (Student Only)
router.get('/my-tests', protect, student, getOwnTests);

module.exports = router;
