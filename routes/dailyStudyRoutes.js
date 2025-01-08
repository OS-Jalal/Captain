// routes/dailyStudyRoutes.js
const express = require('express');
const router = express.Router();
const { getDailyStudy, updateDailyStudy } = require('../controllers/dailyStudyController');
const { protect, student } = require('../middleware/authMiddleware');
const { body } = require('express-validator');

// Get Daily Study Sessions
router.get('/', protect, student, getDailyStudy);

// Update Daily Study Sessions
router.put('/', protect, student, [
    body('date', 'Invalid date').isISO8601(),
    body('completedBoxes', 'Completed boxes must be a number').isInt({ min: 0 }),
    body('totalBoxes', 'Total boxes must be a number').isInt({ min: 0 })
], updateDailyStudy);

module.exports = router;
