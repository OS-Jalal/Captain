// utils/createUserResponse.js
const generateToken = require('./generateToken');

const createUserResponse = (res, user) => {
    res.status(201).json({
        _id: user._id,
        name: user.name,
        username: user.username,
        role: user.role,
        branch: user.branch || null,
        consultant: user.consultant || null,
        token: generateToken(user._id),
    });
};

module.exports = createUserResponse;
