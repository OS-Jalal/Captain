// routes/scheduleRoutes.js
const express = require('express');
const router = express.Router();
const { assignWeeklySchedule, getWeeklySchedule, updateTaskStatus } = require('../controllers/scheduleController');
const { protect, consultant, student } = require('../middleware/authMiddleware');
const { body, param } = require('express-validator');

// Assign Weekly Schedule (Consultant Only)
router.post('/', protect, consultant, [
    body('studentId', 'Invalid student ID').isMongoId(),
    body('schedules', 'Schedules must be an array').isArray({ min: 1 }),
    body('schedules.*.day', 'Day is required').not().isEmpty(),
    body('schedules.*.tasks', 'Tasks must be an array').isArray({ min: 1 }),
    body('schedules.*.tasks.*.bookId', 'Invalid book ID').isMongoId(),
    body('schedules.*.tasks.*.lessonId', 'Invalid lesson ID').isMongoId(),
    body('schedules.*.tasks.*.time', 'Time must be a positive number').isInt({ min: 1 }),
    body('schedules.*.tasks.*.testCount', 'Test count must be a non-negative number').optional().isInt({ min: 0 })
], assignWeeklySchedule);

// Get Weekly Schedule (Student and Consultant)
router.get('/:studentId', protect, [
    param('studentId', 'Invalid student ID').isMongoId()
], getWeeklySchedule);

// Update Task Status (Student Only)
router.put('/update-task', protect, student, [
    body('scheduleId', 'Invalid schedule ID').isMongoId(),
    body('taskId', 'Invalid task ID').isMongoId(),
    body('completed', 'Completed must be a boolean').isBoolean()
], updateTaskStatus);

module.exports = router;
