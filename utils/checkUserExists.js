// utils/checkUserExists.js
const User = require('../models/User');

const checkUserExists = async (username) => {
    const user = await User.findOne({ username });
    return !!user;
};

module.exports = checkUserExists;
