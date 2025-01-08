// routes/authRoutes.js
const express = require('express');
const router = express.Router();
const { registerConsultant, registerStudent, authUser } = require('../controllers/authController');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');

// Rate limiter for login to prevent brute-force attacks
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // max 10 login attempts per windowMs
    message: 'Too many login attempts. Please try again later.'
});

// Validate Consultant Registration
router.post('/register/consultant', [
    body('name', 'Name is required').not().isEmpty(),
    body('username', 'Username is required').not().isEmpty(),
    body('phone', 'Invalid phone number').isMobilePhone(),
    body('gender', 'Gender must be either male or female').isIn(['male', 'female']),
    body('gradeNumber', 'Grade number must be 10, 11, or 12').isIn([10, 11, 12]),
    body('major', 'Major must be Mathematics, Experimental, or Humanities').isIn(['Mathematics', 'Experimental', 'Humanities']),
    body('password', 'Password must be at least 6 characters and include uppercase, lowercase, and a number')
        .isLength({ min: 6 })
        .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])/)
], registerConsultant);

// Validate Student Registration
router.post('/register/student', [
    body('name', 'Name is required').not().isEmpty(),
    body('username', 'Username is required').not().isEmpty(),
    body('phone', 'Invalid phone number').isMobilePhone(),
    body('gender', 'Gender must be either male or female').isIn(['male', 'female']),
    body('gradeNumber', 'Grade number must be 10, 11, or 12').isIn([10, 11, 12]),
    body('major', 'Major must be Mathematics, Experimental, or Humanities').isIn(['Mathematics', 'Experimental', 'Humanities']),
    body('password', 'Password must be at least 6 characters and include uppercase, lowercase, and a number')
        .isLength({ min: 6 })
        .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])/),
    body('branch', 'Branch is required').not().isEmpty(),
    body('consultant', 'Invalid consultant ID').isMongoId()
], registerStudent);

// Validate Login
router.post('/login', loginLimiter, [
    body('username', 'Username is required').not().isEmpty(),
    body('password', 'Password is required').not().isEmpty()
], authUser);

module.exports = router;
