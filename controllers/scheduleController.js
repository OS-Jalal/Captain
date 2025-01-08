// controllers/scheduleController.js
const Schedule = require('../models/Schedule');
const User = require('../models/User');
const Book = require('../models/Book');
const Lesson = require('../models/Lesson');
const asyncHandler = require('express-async-handler');

// Assign Weekly Schedule (Consultant Only)
const assignWeeklySchedule = asyncHandler(async (req, res) => {
    const { studentId, schedules } = req.body; // schedules: Array of { day, tasks: [{ bookId, lessonId, time, testCount }] }

    // Verify student
    const student = await User.findById(studentId);
    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // Ensure consultant owns the student
    if (student.consultant.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to assign schedule to this student');
    }

    // Validate and create schedules
    for (const sched of schedules) {
        const { day, tasks } = sched;

        const schedule = new Schedule({
            student: studentId,
            day,
            tasks: []
        });

        for (const task of tasks) {
            const { bookId, lessonId, time, testCount } = task;

            const book = await Book.findById(bookId);
            const lesson = await Lesson.findById(lessonId);

            if (!book || !lesson || !book.lessons.includes(lessonId)) {
                res.status(400);
                throw new Error('Invalid book or lesson ID');
            }

            schedule.tasks.push({
                book: bookId,
                lesson: lessonId,
                time,
                testCount
            });
        }

        await schedule.save();
        student.schedules.push(schedule._id);
    }

    await student.save();

    res.status(201).json({ message: 'Weekly schedule assigned successfully' });
});

// Get Weekly Schedule (Student and Consultant)
const getWeeklySchedule = asyncHandler(async (req, res) => {
    const { studentId } = req.params;

    const student = await User.findById(studentId).populate({
        path: 'schedules',
        populate: {
            path: 'tasks.book tasks.lesson',
            select: 'title'
        }
    });

    if (!student || student.role !== 'student') {
        res.status(404);
        throw new Error('Student not found');
    }

    // If the requester is a student, ensure they are accessing their own schedule
    if (req.user.role === 'student' && req.user._id.toString() !== studentId) {
        res.status(403);
        throw new Error('Not authorized to view this schedule');
    }

    // If the requester is a consultant, ensure they own the student
    if (req.user.role === 'consultant' && student.consultant.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to view this schedule');
    }

    res.json(student.schedules);
});

// Update Task Completion Status (Student Only)
const updateTaskStatus = asyncHandler(async (req, res) => {
    const { scheduleId, taskId, completed } = req.body;

    const schedule = await Schedule.findById(scheduleId);
    if (!schedule) {
        res.status(404);
        throw new Error('Schedule not found');
    }

    // Ensure the schedule belongs to the requester
    if (schedule.student.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Not authorized to update this schedule');
    }

    const task = schedule.tasks.id(taskId);
    if (!task) {
        res.status(404);
        throw new Error('Task not found');
    }

    task.completed = completed;
    await schedule.save();

    res.json({ message: 'Task status updated successfully' });
});

module.exports = { assignWeeklySchedule, getWeeklySchedule, updateTaskStatus };
