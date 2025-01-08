// models/User.js
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = mongoose.Schema({
    role: { type: String, enum: ['admin', 'consultant', 'student'], required: true },
    name: { type: String, required: true },
    username: { type: String, unique: true, required: true },
    phone: { type: String, required: true },
    code: { type: String, required: true },
    password: { type: String, required: true },
    branch: { type: String }, // Only for students
    consultant: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Only for students
    tests: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Test' }],
    schedules: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Schedule' }],
    testStats: {
        totalTests: { type: Number, default: 0 },
        correctAnswers: { type: Number, default: 0 },
        wrongAnswers: { type: Number, default: 0 }
    },
    dailyStudy: [{
        date: { type: Date, required: true },
        completedBoxes: { type: Number, default: 0 },
        totalBoxes: { type: Number, default: 0 }
    }]
});

// Hash password before saving
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
});

// Compare entered password with hashed password
userSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
