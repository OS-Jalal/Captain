// routes/passwordRoutes.js
const express = require('express');
const router = express.Router();
const { changePassword } = require('../controllers/passwordController');
const { protect } = require('../middleware/authMiddleware');
const { body } = require('express-validator');

// Change Password (All Authenticated Users)
router.put('/', protect, [
    body('currentPassword', 'Current password is required').not().isEmpty(),
    body('newPassword', 'New password must be at least 6 characters and include uppercase, lowercase, and a number')
        .isLength({ min: 6 })
        .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])/)
], changePassword);

module.exports = router;
