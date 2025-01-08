// routes/userRoutes.js
const express = require('express');
const router = express.Router();
const { getUserProfile, updateUserProfile } = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');

// Get and Update User Profile
router.route('/profile').get(protect, getUserProfile).put(protect, updateUserProfile);

module.exports = router;
