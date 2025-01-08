// routes/chatRoutes.js
const express = require('express');
const router = express.Router();
const { createChat, getUserChats, sendMessage } = require('../controllers/chatController');
const { protect } = require('../middleware/authMiddleware');

// Create Chat, Get Chats, Send Message
router.post('/', protect, createChat);
router.get('/', protect, getUserChats);
router.post('/message', protect, sendMessage);

module.exports = router;
