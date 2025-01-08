// controllers/progressController.js
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// Get Progress Summary (Consultant Only)
const getProgressSummary = asyncHandler(async (req, res) => {
    const { studentId } = req.params;

    const student = await User.findById(studentId)
        .select('testStats dailyStudy')
        .populate('tests');

    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // Ensure consultant owns the student
    if (student.consultant.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to view this student');
    }

    // Calculate average test score
    const averageScore = student.tests.length > 0
        ? student.tests.reduce((acc, test) => acc + test.result, 0) / student.tests.length
        : 0;

    // Calculate total completed boxes and total assigned boxes
    const totalCompletedBoxes = student.dailyStudy.reduce((acc, entry) => acc + entry.completedBoxes, 0);
    const totalAssignedBoxes = student.dailyStudy.reduce((acc, entry) => acc + entry.totalBoxes, 0);

    res.json({
        testStats: student.testStats,
        averageTestScore: averageScore.toFixed(2),
        totalCompletedBoxes,
        totalAssignedBoxes
    });
});

module.exports = { getProgressSummary };
