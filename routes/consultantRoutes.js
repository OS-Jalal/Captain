// routes/consultantRoutes.js
const express = require('express');
const router = express.Router();
const { getAssignedStudents, getStudentProgress } = require('../controllers/consultantController');
const { protect, consultant } = require('../middleware/authMiddleware');
const { param } = require('express-validator');

// Get Assigned Students
router.get('/students', protect, consultant, getAssignedStudents);

// Get Specific Student Progress
router.get('/students/:studentId/progress', protect, consultant, [
    param('studentId', 'Invalid student ID').isMongoId()
], getStudentProgress);

module.exports = router;
