// controllers/authController.js
const User = require('../models/User');
const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const checkUserExists = require('../utils/checkUserExists');
const createUserResponse = require('../utils/createUserResponse');
const generateRegistrationCode = require('../utils/generateCode');

// Register Consultant
const registerConsultant = asyncHandler(async (req, res) => {
    const { name, username, phone, gender, gradeNumber, major, password } = req.body;

    // Generate unique registration code
    const code = await generateRegistrationCode(gender, gradeNumber, major);

    const userExists = await checkUserExists(username);
    if (userExists) {
        return res.status(400).json({ message: 'Username already exists' });
    }

    const user = await User.create({
        role: 'consultant',
        name,
        username,
        phone,
        code,
        password
    });

    createUserResponse(res, user);
});

// Register Student
const registerStudent = asyncHandler(async (req, res) => {
    const { name, username, phone, gender, gradeNumber, major, password, branch, consultant } = req.body;

    // Generate unique registration code
    const code = await generateRegistrationCode(gender, gradeNumber, major);

    const userExists = await checkUserExists(username);
    if (userExists) {
        return res.status(400).json({ message: 'Username already exists' });
    }

    const consultantExists = await User.findById(consultant);
    if (!consultantExists || consultantExists.role !== 'consultant') {
        return res.status(400).json({ message: 'Invalid consultant' });
    }

    const user = await User.create({
        role: 'student',
        name,
        username,
        phone,
        code,
        password,
        branch,
        consultant
    });

    createUserResponse(res, user);
});

// Authenticate User
const authUser = asyncHandler(async (req, res) => {
    const { username, password } = req.body;

    const user = await User.findOne({ username });

    if (user && (await user.matchPassword(password))) {
        res.json({
            _id: user._id,
            name: user.name,
            username: user.username,
            role: user.role,
            token: jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' }),
        });
    } else {
        res.status(401);
        throw new Error('Invalid username or password');
    }
});

module.exports = { registerConsultant, registerStudent, authUser };
