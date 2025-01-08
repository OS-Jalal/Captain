// controllers/consultantController.js
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// Get Assigned Students (Consultant Only)
const getAssignedStudents = asyncHandler(async (req, res) => {
    const consultantId = req.user._id;

    const students = await User.find({ consultant: consultantId }).select('-password');

    res.json(students);
});

// Get Student Progress (Consultant Only)
const getStudentProgress = asyncHandler(async (req, res) => {
    const { studentId } = req.params;
    const consultantId = req.user._id;

    const student = await User.findById(studentId)
        .select('-password')
        .populate('tests schedules');

    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // Ensure consultant owns the student
    if (student.consultant.toString() !== consultantId.toString()) {
        res.status(403);
        throw new Error('Not authorized to view this student');
    }

    res.json({
        testStats: student.testStats,
        schedules: student.schedules
    });
});

module.exports = { getAssignedStudents, getStudentProgress };
