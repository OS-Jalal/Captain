// controllers/chatController.js
const Chat = require('../models/Chat');
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// Create New Chat
const createChat = asyncHandler(async (req, res) => {
    const { participantIds } = req.body;

    if (!participantIds || participantIds.length !== 2) {
        res.status(400);
        throw new Error('Invalid participant data');
    }

    // Verify users exist
    const users = await Promise.all(participantIds.map(id => User.findById(id)));
    if (users.includes(null)) {
        res.status(404);
        throw new Error('One or more users not found');
    }

    // Ensure one consultant and one student
    const roles = users.map(user => user.role);
    if (!roles.includes('consultant') || !roles.includes('student')) {
        res.status(400);
        throw new Error('Participants must include one consultant and one student');
    }

    let chat = await Chat.findOne({ participants: { $all: participantIds } });

    if (chat) {
        res.json(chat);
    } else {
        chat = await Chat.create({ participants: participantIds, messages: [] });
        res.status(201).json(chat);
    }
});

// Get User Chats
const getUserChats = asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const chats = await Chat.find({ participants: userId })
        .populate('participants', 'name username');
    res.json(chats);
});

// Send Message
const sendMessage = asyncHandler(async (req, res) => {
    const { chatId, message } = req.body;
    const userId = req.user._id;

    if (!chatId || !message) {
        res.status(400);
        throw new Error('Chat ID and message are required');
    }

    const chat = await Chat.findById(chatId);
    if (!chat) {
        res.status(404);
        throw new Error('Chat not found');
    }

    if (!chat.participants.includes(userId)) {
        res.status(403);
        throw new Error('Unauthorized access to chat');
    }

    chat.messages.push({ sender: userId, message });
    await chat.save();

    res.json(chat);
});

module.exports = { createChat, getUserChats, sendMessage };
