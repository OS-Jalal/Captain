// controllers/testController.js
const Test = require('../models/Test');
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// Create Test (Consultant Only)
const createTest = asyncHandler(async (req, res) => {
    const { title, questions, studentId } = req.body;

    if (!title || !questions || !studentId) {
        res.status(400);
        throw new Error('Title, questions, and student ID are required');
    }

    // Verify student
    const student = await User.findById(studentId);
    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // Ensure consultant owns the student
    if (student.consultant.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to create test for this student');
    }

    const test = await Test.create({
        title,
        questions,
        student: studentId
    });

    student.tests.push(test._id);
    student.testStats.totalTests += 1;
    await student.save();

    res.status(201).json(test);
});

// Submit Test Answers (Student Only)
const submitTest = asyncHandler(async (req, res) => {
    const { testId, answers } = req.body;

    if (!testId || !answers) {
        res.status(400);
        throw new Error('Test ID and answers are required');
    }

    const test = await Test.findById(testId).populate('questions');
    if (!test) {
        res.status(404);
        throw new Error('Test not found');
    }

    if (test.student.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to submit this test');
    }

    if (test.answers && test.answers.length > 0) {
        res.status(400);
        throw new Error('Test already submitted');
    }

    // Validate answers length
    if (answers.length !== test.questions.length) {
        res.status(400);
        throw new Error('Number of answers does not match number of questions');
    }

    test.answers = answers;

    // Calculate result
    let correct = 0;
    test.questions.forEach((q, index) => {
        if (q.correctAnswer === answers[index]) {
            correct += 1;
        }
    });
    test.result = (correct / test.questions.length) * 100;
    await test.save();

    // Update user's test stats
    const student = await User.findById(req.user._id);
    student.testStats.correctAnswers += correct;
    student.testStats.wrongAnswers += (test.questions.length - correct);
    await student.save();

    res.json(test);
});

// Get Tests for a Student (Consultant Only)
const getStudentTests = asyncHandler(async (req, res) => {
    const { studentId } = req.params;

    const student = await User.findById(studentId).populate('tests');
    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // Ensure consultant owns the student
    if (student.consultant.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to view tests for this student');
    }

    res.json(student.tests);
});

// Get Own Tests (Student Only)
const getOwnTests = asyncHandler(async (req, res) => {
    const student = await User.findById(req.user._id).populate('tests');
    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    res.json(student.tests);
});

module.exports = { createTest, submitTest, getStudentTests, getOwnTests };
