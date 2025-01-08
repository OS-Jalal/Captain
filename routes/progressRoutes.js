// routes/progressRoutes.js
const express = require('express');
const router = express.Router();
const { getProgressSummary } = require('../controllers/progressController');
const { protect, consultant } = require('../middleware/authMiddleware');
const { param } = require('express-validator');

// Get Progress Summary for a Student
router.get('/:studentId', protect, consultant, [
    param('studentId', 'Invalid student ID').isMongoId()
], getProgressSummary);

module.exports = router;
