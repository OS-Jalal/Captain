import sample from '../../../server/scripts/curriculum.json';
import { DAYS, isoDay, today } from '../format';
import type { Curriculum, Day, Message, StudyDay, User } from '../types';

export interface StoredTask {
  id: string;
  bookId: string;
  lessonId: string;
  time: number;
  testCount: number;
  correctAnswers: number;
  wrongAnswers: number;
  completed: boolean;
}
export interface StoredTest {
  id: string;
  title: string;
  studentId: string;
  createdAt: string;
  submittedAt: string | null;
  questions: { question: string; options: string[]; correctAnswer: number }[];
  answers?: (number | null)[];
  correct?: number;
  result?: number;
}
export interface State {
  users: User[];
  curriculum: Curriculum;
  schedules: { id: string; studentId: string; day: Day; tasks: StoredTask[] }[];
  tests: StoredTest[];
  study: (StudyDay & { studentId: string })[];
  chats: { id: string; consultantId: string; studentId: string }[];
  messages: Message[];
}

export const newId = () => crypto.randomUUID();
const ago = (days: number, minutes = 0) => new Date(Date.now() - days * 86_400_000 - minutes * 60_000).toISOString();

function buildCurriculum(): Curriculum {
  const c: Curriculum = { categories: [], grades: [], books: [], chapters: [], lessons: [], subtopics: [] };
  for (const [name, grades] of Object.entries(sample)) {
    const categoryId = newId();
    c.categories.push({ id: categoryId, name });
    for (const [number, books] of Object.entries(grades)) {
      const gradeId = newId();
      c.grades.push({ id: gradeId, number: Number(number), categoryId });
      for (const [title, chapters] of Object.entries(books)) {
        const bookId = newId();
        c.books.push({ id: bookId, title, gradeId });
        for (const [title, lessons] of Object.entries(chapters)) {
          const chapterId = newId();
          c.chapters.push({ id: chapterId, title, bookId });
          for (const title of lessons as string[]) c.lessons.push({ id: newId(), title, chapterId });
        }
      }
    }
  }
  return c;
}

export function seed(): State {
  const curriculum = buildCurriculum();
  const consultant: User = { id: newId(), role: 'consultant', name: 'نرگس کاظمی', username: 'consultant', phone: '09120000001', gender: 'female', gradeNumber: 12, major: 'Mathematics', code: 'G12R001', active: true };
  const student = (name: string, username: string, code: string, branch: string): User => ({
    id: newId(), role: 'student', name, username, phone: '09120000002', gender: code[0] === 'G' ? 'female' : 'male', gradeNumber: 12, major: 'Mathematics', code, branch, active: true, consultant: consultant.id,
  });
  const students = [student('آرش رستگار', 'student', 'B12R002', 'الف'), student('هستی مرادی', 'hasti', 'G12R003', 'ب'), student('مانی شریف', 'mani', 'B12R004', 'الف')];
  const admin: User = { id: newId(), role: 'admin', name: 'مدیر سامانه', username: 'admin', active: true };

  // [day index, lesson index, minutes, questions]
  const plan = [
    [0, 0, 90, 20], [0, 8, 75, 15], [1, 1, 90, 20], [2, 3, 60, 15], [2, 14, 45, 0], [3, 9, 90, 25],
    [4, 4, 75, 20], [4, 15, 45, 10], [5, 5, 90, 0], [6, 10, 60, 30],
  ];
  const now = DAYS.indexOf(today());
  const share = [1, 0.8, 0.4];
  const schedules = students.flatMap((s, si) =>
    DAYS.map((day, di) => ({
      id: newId(),
      studentId: s.id,
      day,
      tasks: plan
        .filter(([d]) => d === di)
        .map(([, lesson, time, testCount], ti) => {
          const l = curriculum.lessons[lesson];
          // days that have passed are done, more or less, depending on the student
          const completed = di < now && ((di * 3 + ti * 5 + si) % 10) / 10 < share[si];
          const correctAnswers = completed ? Math.round(testCount * (0.8 - si * 0.12)) : 0;
          return { id: newId(), bookId: curriculum.chapters.find((c) => c.id === l.chapterId)!.bookId, lessonId: l.id, time, testCount, correctAnswers, wrongAnswers: completed ? Math.floor((testCount - correctAnswers) / 2) : 0, completed };
        }),
    })),
  );

  const motion = [
    { question: 'متحرکی با سرعت ثابت ۲۰ متر بر ثانیه حرکت می‌کند. در ۵ ثانیه چند متر جابه‌جا می‌شود؟', options: ['۴', '۲۵', '۱۰۰', '۲۰۰'], correctAnswer: 2 },
    { question: 'سطح زیر نمودار سرعت بر حسب زمان کدام کمیت را نشان می‌دهد؟', options: ['شتاب', 'جابه‌جایی', 'نیرو', 'تکانه'], correctAnswer: 1 },
    { question: 'خودرویی از حال سکون با شتاب ثابت ۲ متر بر مجذور ثانیه راه می‌افتد. سرعتش پس از ۶ ثانیه چند متر بر ثانیه است؟', options: ['۳', '۸', '۱۲', '۳۶'], correctAnswer: 2 },
  ];
  const functions = [
    { question: 'نمودار y = f(x − ۲) نسبت به نمودار f چه تغییری کرده است؟', options: ['۲ واحد به راست', '۲ واحد به چپ', '۲ واحد به بالا', '۲ واحد به پایین'], correctAnswer: 0 },
    { question: 'کدام تابع در همه‌ی اعداد حقیقی اکیداً صعودی است؟', options: ['x²', 'x³', '|x|', '−x'], correctAnswer: 1 },
    { question: 'دوره‌ی تناوب y = sin(۲x) کدام است؟', options: ['۴π', '۲π', 'π', 'π⁄۲'], correctAnswer: 2 },
    { question: 'مشتق تابع x² در نقطه‌ی x = ۳ چند است؟', options: ['۳', '۶', '۹', '۲'], correctAnswer: 1 },
  ];
  const submitted = (studentId: string, answers: (number | null)[], days: number): StoredTest => {
    const correct = functions.filter((q, i) => q.correctAnswer === answers[i]).length;
    return { id: newId(), title: 'تابع و مشتق', studentId, createdAt: ago(days + 1), submittedAt: ago(days), questions: functions, answers, correct, result: Math.round((correct / functions.length) * 1000) / 10 };
  };
  const tests: StoredTest[] = [
    { id: newId(), title: 'حرکت بر خط راست', studentId: students[0].id, createdAt: ago(1), submittedAt: null, questions: motion },
    submitted(students[0].id, [0, 1, 1, 1], 4),
    submitted(students[1].id, [0, 1, 2, null], 3),
  ];

  const study = students.flatMap((s, si) =>
    Array.from({ length: 10 }, (_, i) => ({ studentId: s.id, date: isoDay(-1 - i), totalBoxes: 4 + ((i + si) % 3), completedBoxes: Math.max(1, 4 + ((i + si) % 3) - ((i * 2 + si) % 4) - si) })),
  );
  study.push({ studentId: students[0].id, date: isoDay(), totalBoxes: 5, completedBoxes: 2 });

  const chat = { id: newId(), consultantId: consultant.id, studentId: students[0].id };
  const say = (senderId: string, message: string, timestamp: string): Message => ({ id: newId(), chatId: chat.id, senderId, message, timestamp });
  return {
    users: [admin, consultant, ...students],
    curriculum,
    schedules,
    tests,
    study,
    chats: [chat],
    messages: [
      say(students[0].id, 'سلام. تست‌های مثلثات را زدم ولی معادله‌ها وقتم را زیاد می‌گیرد.', ago(1, 50)),
      say(consultant.id, 'سلام آرش. اول ده تست بدون زمان بزن، بعد همان‌ها را با زمان تکرار کن.', ago(1, 35)),
      say(consultant.id, 'یک آزمون کوتاه حرکت هم برایت گذاشتم. تا آخر هفته تحویلش بده.', ago(1, 34)),
    ],
  };
}
