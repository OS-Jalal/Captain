export type Role = 'admin' | 'consultant' | 'student';
export type Major = 'Mathematics' | 'Experimental' | 'Humanities';
export type Day = 'Saturday' | 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';

export interface User {
  id: string;
  role: Role;
  name: string;
  username: string;
  phone?: string;
  gender?: 'male' | 'female';
  gradeNumber?: number;
  major?: Major;
  code?: string;
  branch?: string;
  active: boolean;
  consultant?: string;
}
export interface Session {
  token: string;
  user: User;
}

export interface Task {
  id: string;
  book: { id: string; title: string };
  lesson: { id: string; title: string };
  time: number;
  testCount: number;
  correctAnswers: number;
  wrongAnswers: number;
  completed: boolean;
}
export interface DayPlan {
  id: string | null;
  day: Day;
  tasks: Task[];
}

export interface Question {
  question: string;
  options: string[];
  correctAnswer?: number;
}
export interface Test {
  id: string;
  title: string;
  createdAt: string;
  submittedAt: string | null;
  questions: Question[];
  answers?: (number | null)[];
  correct?: number;
  result?: number;
}

export interface StudyDay {
  date: string;
  completedBoxes: number;
  totalBoxes: number;
}
export interface Progress {
  testStats: { totalTests: number; submittedTests: number; correctAnswers: number; wrongAnswers: number };
  averageTestScore: number | null;
  totalCompletedBoxes: number;
  totalAssignedBoxes: number;
  tasks: { total: number; completed: number };
  recentDays: StudyDay[];
}
export type Student = User & { progress: Progress };

export interface Curriculum {
  categories: { id: string; name: string }[];
  grades: { id: string; number: number; categoryId: string }[];
  books: { id: string; title: string; gradeId: string }[];
  chapters: { id: string; title: string; bookId: string }[];
  lessons: { id: string; title: string; chapterId: string }[];
  subtopics: { id: string; title: string; lessonId: string }[];
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  message: string;
  timestamp: string;
}
export interface Chat {
  id: string;
  consultant: { id: string; name: string };
  student: { id: string; name: string };
  lastMessage: Message | null;
}
