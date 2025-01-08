// controllers/dailyStudyController.js
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// Get Daily Study Sessions (Student Only)
const getDailyStudy = asyncHandler(async (req, res) => {
    const studentId = req.user._id;

    const student = await User.findById(studentId).select('dailyStudy');

    res.json(student.dailyStudy);
});

// Update Daily Study Sessions (Student Only)
const updateDailyStudy = asyncHandler(async (req, res) => {
    const studentId = req.user._id;
    const { date, completedBoxes, totalBoxes } = req.body;

    const student = await User.findById(studentId);
    if (!student) {
        res.status(404);
        throw new Error('Student not found');
    }

    // Find if there's an entry for the given date
    const studyEntry = student.dailyStudy.find(entry => {
        return new Date(entry.date).toDateString() === new Date(date).toDateString();
    });

    if (studyEntry) {
        // Update existing entry
        studyEntry.completedBoxes = completedBoxes;
        studyEntry.totalBoxes = totalBoxes;
    } else {
        // Create new entry
        student.dailyStudy.push({
            date,
            completedBoxes,
            totalBoxes
        });
    }

    await student.save();

    res.json({ message: 'Daily study updated successfully' });
});

module.exports = { getDailyStudy, updateDailyStudy };
