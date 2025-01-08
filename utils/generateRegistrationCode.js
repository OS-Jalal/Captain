// utils/generateRegistrationCode.js
const User = require('../models/User');

const generateRegistrationCode = async (gender, gradeNumber, major) => {
    const genderInitial = gender === 'male' ? 'B' : 'G';
    const gradeCodeMap = {
        10: '10',
        11: '11',
        12: '12'
    };
    const majorCodeMap = {
        Mathematics: 'R',
        Experimental: 'T',
        Humanities: 'E'
    };

    const gradeCode = gradeCodeMap[gradeNumber];
    const majorCode = majorCodeMap[major];

    if (!gradeCode || !majorCode) {
        throw new Error('Invalid grade number or major');
    }

    // Count existing users to determine sequence number
    const count = await User.countDocuments() + 1;
    const sequenceNumber = count.toString().padStart(3, '0');

    return `${genderInitial}${gradeCode}${majorCode}${sequenceNumber}`;
};

module.exports = generateRegistrationCode;