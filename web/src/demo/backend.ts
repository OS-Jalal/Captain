// The demo's server: the same requests as the real API, answered in the browser and kept in localStorage.
import { ApiError, type Backend } from '../api';
import { DAYS } from '../format';
import type { Curriculum, Message, Progress, Test, User } from '../types';
import { newId, seed, type State, type StoredTest } from './seed';

const KEY = 'captain-demo';
const channel = new BroadcastChannel(KEY); // keeps two tabs with different roles in step
const listeners = new Set<(message: Message) => void>();

function read(): State {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // damaged data: start again
  }
  const state = seed();
  write(state);
  return state;
}
const write = (state: State) => localStorage.setItem(KEY, JSON.stringify(state));

const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};
const LEVELS = ['categories', 'grades', 'books', 'chapters', 'lessons', 'subtopics'] as const;
const PARENT = [null, 'categoryId', 'gradeId', 'bookId', 'chapterId', 'lessonId'] as const;

const testJson = ({ studentId: _, ...t }: StoredTest, showAnswers: boolean): Test => ({
  ...t,
  questions: t.questions.map(({ correctAnswer, ...q }) => (showAnswers ? { ...q, correctAnswer } : q)),
});

function weekOf(state: State, studentId: string) {
  const { books, lessons } = state.curriculum;
  return DAYS.map((day) => {
    const row = state.schedules.find((s) => s.studentId === studentId && s.day === day);
    return {
      id: row?.id ?? null,
      day,
      tasks: (row?.tasks ?? []).map(({ bookId, lessonId, ...t }) => ({
        ...t,
        book: { id: bookId, title: books.find((b) => b.id === bookId)?.title },
        lesson: { id: lessonId, title: lessons.find((l) => l.id === lessonId)?.title },
      })),
    };
  });
}

function progressOf(state: State, studentId: string): Progress {
  const tests = state.tests.filter((t) => t.studentId === studentId);
  const done = tests.filter((t) => t.submittedAt);
  const days = state.study.filter((d) => d.studentId === studentId).sort((a, b) => a.date.localeCompare(b.date));
  const tasks = state.schedules.filter((s) => s.studentId === studentId).flatMap((s) => s.tasks);
  const sum = <T,>(list: T[], pick: (item: T) => number) => list.reduce((total, item) => total + pick(item), 0);
  const correctAnswers = sum(done, (t) => t.correct!);
  return {
    testStats: { totalTests: tests.length, submittedTests: done.length, correctAnswers, wrongAnswers: sum(done, (t) => t.answers!.filter((a) => a !== null).length) - correctAnswers },
    averageTestScore: done.length ? Math.round((sum(done, (t) => t.result!) / done.length) * 10) / 10 : null,
    totalCompletedBoxes: sum(days, (d) => d.completedBoxes),
    totalAssignedBoxes: sum(days, (d) => d.totalBoxes),
    tasks: { total: tasks.length, completed: tasks.filter((t) => t.completed).length },
    recentDays: days.slice(-14),
  };
}

function chatJson(state: State, chat: State['chats'][number]) {
  const person = (id: string) => ({ id, name: state.users.find((u) => u.id === id)!.name });
  return { id: chat.id, consultant: person(chat.consultantId), student: person(chat.studentId), lastMessage: state.messages.filter((m) => m.chatId === chat.id).at(-1) ?? null };
}

// Request bodies come from the typed pages, so they are not checked again here.
type Body = any;

function handle(state: State, method: string, path: string, body: Body, token: string | null): unknown {
  const route = `${method} ${path}`;
  if (route === 'POST /auth/login') {
    const user = state.users.find((u) => u.username === body.username) ?? fail(401, 'Wrong username or password');
    return { token: user.id, user };
  }
  const me: User = state.users.find((u) => u.id === token && u.active) ?? fail(401, 'Please sign in');
  const [root, id, sub] = path.slice(1).split('/');
  const myStudent = (studentId: string) => {
    const found = state.users.find((u) => u.id === studentId && u.role === 'student' && (u.id === me.id || u.consultant === me.id));
    return found ?? fail(404, 'Student not found');
  };

  switch (route) {
    case 'PUT /users/profile':
      return Object.assign(me, body);
    case 'GET /users':
      return state.users;
    case 'GET /curriculum':
      return state.curriculum;
    case 'GET /consultants/students':
      return state.users.filter((u) => u.consultant === me.id && u.active).map((u) => ({ ...u, progress: progressOf(state, u.id) }));
    case 'POST /schedules': {
      myStudent(body.studentId);
      for (const { day, tasks } of body.schedules) {
        let row = state.schedules.find((s) => s.studentId === body.studentId && s.day === day);
        if (!row) state.schedules.push((row = { id: newId(), studentId: body.studentId, day, tasks: [] }));
        const old = row.tasks;
        row.tasks = tasks.map((t: Body) => old.find((o) => o.id === t.id) ?? { ...t, id: newId(), correctAnswers: 0, wrongAnswers: 0, completed: false });
      }
      return weekOf(state, body.studentId);
    }
    case 'PUT /schedules/update-task': {
      const row = state.schedules.find((s) => s.id === body.scheduleId && s.studentId === me.id);
      const task = row?.tasks.find((t) => t.id === body.taskId) ?? fail(404, 'Task not found');
      if (body.correctAnswers + body.wrongAnswers > task.testCount) fail(400, 'More answers than planned questions');
      Object.assign(task, { completed: body.completed, correctAnswers: body.correctAnswers, wrongAnswers: body.wrongAnswers });
      return weekOf(state, me.id);
    }
    case 'GET /tests/my-tests':
      return state.tests.filter((t) => t.studentId === me.id).map((t) => testJson(t, Boolean(t.submittedAt)));
    case 'POST /tests': {
      const test: StoredTest = { ...body, studentId: myStudent(body.studentId).id, id: newId(), createdAt: new Date().toISOString(), submittedAt: null };
      state.tests.unshift(test);
      return testJson(test, true);
    }
    case 'POST /tests/submit': {
      const test = state.tests.find((t) => t.id === body.testId && t.studentId === me.id) ?? fail(404, 'Test not found');
      if (test.submittedAt) fail(409, 'This test was already submitted');
      const correct = test.questions.filter((q, i) => q.correctAnswer === body.answers[i]).length;
      Object.assign(test, { answers: body.answers, correct, result: Math.round((correct / test.questions.length) * 1000) / 10, submittedAt: new Date().toISOString() });
      return testJson(test, true);
    }
    case 'GET /daily-study':
      return state.study.filter((d) => d.studentId === me.id);
    case 'PUT /daily-study':
      state.study = [...state.study.filter((d) => d.studentId !== me.id || d.date !== body.date), { ...body, studentId: me.id }];
      return body;
    case 'GET /chats': {
      const order = (chatId: string) => state.messages.findLastIndex((m) => m.chatId === chatId);
      return state.chats.filter((c) => c.consultantId === me.id || c.studentId === me.id).sort((a, b) => order(b.id) - order(a.id)).map((c) => chatJson(state, c));
    }
    case 'POST /chats': {
      const student = myStudent(me.role === 'student' ? me.id : body.studentId);
      let chat = state.chats.find((c) => c.studentId === student.id);
      if (!chat) state.chats.push((chat = { id: newId(), consultantId: student.consultant!, studentId: student.id }));
      return chatJson(state, chat);
    }
    case 'POST /chats/message': {
      const message: Message = { id: newId(), chatId: body.chatId, senderId: me.id, message: body.message.trim(), timestamp: new Date().toISOString() };
      state.messages.push(message);
      channel.postMessage(message);
      setTimeout(() => listeners.forEach((fn) => fn(message)));
      return message;
    }
  }

  if (method === 'GET' && root === 'schedules') return weekOf(state, myStudent(id).id);
  if (method === 'GET' && root === 'progress') return progressOf(state, myStudent(id).id);
  if (method === 'GET' && root === 'tests' && id === 'student') return state.tests.filter((t) => t.studentId === myStudent(sub).id).map((t) => testJson(t, true));
  if (method === 'GET' && root === 'chats') return state.messages.filter((m) => m.chatId === id).slice(-50);
  if (method === 'PATCH' && root === 'users') return Object.assign(state.users.find((u) => u.id === id)!, body);

  const depth = LEVELS.indexOf(root as (typeof LEVELS)[number]);
  if (depth >= 0 && me.role === 'admin') {
    const all = state.curriculum as unknown as Record<keyof Curriculum, Record<string, unknown>[]>;
    const list = all[LEVELS[depth]];
    const label = depth === 0 ? 'name' : depth === 1 ? 'number' : 'title';
    const parent = PARENT[depth];
    const item = list.find((x) => x.id === id);
    if (method !== 'DELETE') {
      if (label === 'number' && ![10, 11, 12].includes(body.number)) fail(400, 'Grade must be 10, 11 or 12');
      const parentId = parent && (item ?? body)[parent];
      if (list.some((x) => x !== item && x[label] === body[label] && (!parent || x[parent] === parentId))) fail(409, 'Already exists');
    }
    if (method === 'POST') {
      const created = { ...body, id: newId() };
      list.push(created);
      return created;
    }
    if (!item) return fail(404, 'Not found');
    if (method === 'PUT') return Object.assign(item, body);
    const inUse = (depth < 5 && all[LEVELS[depth + 1]].some((x) => x[PARENT[depth + 1]!] === id)) || state.schedules.some((s) => s.tasks.some((t) => t.lessonId === id));
    if (inUse) fail(409, 'This item is still in use');
    list.splice(list.indexOf(item), 1);
    return null;
  }
  return fail(404, 'Not found');
}

export const demoBackend: Backend = {
  async request(method, path, body, token) {
    const state = read();
    const result = structuredClone(handle(state, method, path.replace(/^\/api/, '').split('?')[0], structuredClone(body), token));
    if (method !== 'GET') write(state);
    return result;
  },
  listen(_token, onMessage) {
    const fromOtherTab = (e: MessageEvent<Message>) => onMessage(e.data);
    listeners.add(onMessage);
    channel.addEventListener('message', fromOtherTab);
    return () => {
      listeners.delete(onMessage);
      channel.removeEventListener('message', fromOtherTab);
    };
  },
};
