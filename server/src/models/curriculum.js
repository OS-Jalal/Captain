import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Each level only points to its parent. Children are found with a query, so the two sides cannot disagree.
function level(name, label, parent) {
  const fields = { [label]: { type: label === 'number' ? Number : String, required: true } };
  if (parent) fields[parent] = { type: ObjectId, ref: parent[0].toUpperCase() + parent.slice(1), required: true };
  const schema = new mongoose.Schema(fields);
  schema.index(parent ? { [parent]: 1, [label]: 1 } : { [label]: 1 }, { unique: true });
  return mongoose.model(name, schema);
}

export const Category = level('Category', 'name');
export const Grade = level('Grade', 'number', 'category');
export const Book = level('Book', 'title', 'grade');
export const Chapter = level('Chapter', 'title', 'book');
export const Lesson = level('Lesson', 'title', 'chapter');
export const Subtopic = level('Subtopic', 'title', 'lesson');

export const LEVELS = [
  { path: 'categories', Model: Category, label: 'name' },
  { path: 'grades', Model: Grade, label: 'number', parent: 'category' },
  { path: 'books', Model: Book, label: 'title', parent: 'grade' },
  { path: 'chapters', Model: Chapter, label: 'title', parent: 'book' },
  { path: 'lessons', Model: Lesson, label: 'title', parent: 'chapter' },
  { path: 'subtopics', Model: Subtopic, label: 'title', parent: 'lesson' },
];
