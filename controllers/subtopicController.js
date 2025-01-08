// controllers/subtopicController.js
const Subtopic = require('../models/Subtopic');
const Lesson = require('../models/Lesson');
const asyncHandler = require('express-async-handler');

// ایجاد ریزمباحث (Admin Only)
const createSubtopic = asyncHandler(async (req, res) => {
    const { title, lessonId } = req.body;

    if (!title || !lessonId) {
        res.status(400);
        throw new Error('Subtopic title and lesson ID are required');
    }

    const lesson = await Lesson.findById(lessonId);
    if (!lesson) {
        res.status(404);
        throw new Error('Lesson not found');
    }

    const subtopic = await Subtopic.create({ title, lesson: lessonId });

    lesson.subtopics.push(subtopic._id);
    await lesson.save();

    res.status(201).json(subtopic);
});

// دریافت همه ریزمباحث با فیلتر درس (اختیاری)
const getSubtopics = asyncHandler(async (req, res) => {
    const { lessonId } = req.query;
    let filter = {};
    if (lessonId) {
        filter.lesson = lessonId;
    }

    const subtopics = await Subtopic.find(filter);
    res.json(subtopics);
});

module.exports = { createSubtopic, getSubtopics };
