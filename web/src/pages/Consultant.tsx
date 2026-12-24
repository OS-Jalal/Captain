import { useMemo, useState, type FormEvent } from 'react';
import { api } from '../api';
import { DAYS, DAY_NAMES, MAJOR_NAMES, fa, longDay, minutes, percent, toNumber } from '../format';
import type { Curriculum, Day, DayPlan, Progress, Student, Test, User } from '../types';
import { Alert, Bubbles, Empty, Loaded, useAction, useLoad } from '../ui';
import { Review, TestList } from './Tests';

export function StudentsPage({ user }: { user: User }) {
  const students = useLoad<Student[]>('/consultants/students');
  return (
    <>
      <h1>دانش‌آموزها</h1>
      <p className="lead">کد مشاوره‌ات <b className="code" dir="ltr">{user.code}</b> است. دانش‌آموزها موقع ثبت‌نام آن را وارد می‌کنند.</p>
      <Loaded from={students}>
        {(list) =>
          list.length ? (
            <ul className="lines students">
              {list.map((s) => (
                <li key={s.id}>
                  <a href={`#/students/${s.id}`}>
                    <span>
                      <strong>{s.name}</strong>
                      <small>پایه‌ی {fa(s.gradeNumber!)} {MAJOR_NAMES[s.major!]}{s.branch && `، کلاس ${s.branch}`}</small>
                    </span>
                    <TaskSummary progress={s.progress} />
                    <b className="score">{s.progress.averageTestScore === null ? <small>بی‌آزمون</small> : percent(s.progress.averageTestScore)}</b>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="هنوز دانش‌آموزی نداری">کد بالا را به دانش‌آموزهایت بده تا با آن ثبت‌نام کنند.</Empty>
          )
        }
      </Loaded>
    </>
  );
}

const TaskSummary = ({ progress: { tasks } }: { progress: Progress }) =>
  tasks.total ? <Bubbles filled={tasks.completed} total={tasks.total} label={`${fa(tasks.completed)} کار از ${fa(tasks.total)} کار این هفته انجام شده`} /> : <small>برنامه‌ای ندارد</small>;

const TABS = [['', 'برنامه'], ['tests', 'آزمون‌ها'], ['progress', 'پیشرفت']] as const;

export function StudentPage({ path }: { path: string }) {
  const [id, tab = '', item] = path.split('/');
  const students = useLoad<Student[]>('/consultants/students');
  return (
    <Loaded from={students}>
      {(list) => {
        const student = list.find((s) => s.id === id);
        if (!student) return <Empty title="این دانش‌آموز پیدا نشد"><a href="#/students">همه‌ی دانش‌آموزها</a></Empty>;
        return (
          <>
            <a className="back" href="#/students">همه‌ی دانش‌آموزها</a>
            <div className="title">
              <h1>{student.name}</h1>
              <a className="btn quiet" href={`#/chat/${id}`}>پیام بده</a>
            </div>
            <nav className="tabs" aria-label="بخش‌های دانش‌آموز">
              {TABS.map(([key, name]) => (
                <a key={key} href={`#/students/${id}${key && `/${key}`}`} aria-current={tab === key ? 'page' : undefined}>{name}</a>
              ))}
            </nav>
            {tab === 'tests' ? <StudentTests id={id} item={item} /> : tab === 'progress' ? <ProgressView id={id} /> : <Planner id={id} />}
          </>
        );
      }}
    </Loaded>
  );
}

// ---- weekly plan editor

type Draft = { key: string; id?: string; bookId: string; lessonId: string; title: string; book: string; time: number; testCount: number; completed: boolean };
type Drafts = Record<Day, Draft[]>;

const toDrafts = (days: DayPlan[]) =>
  Object.fromEntries(
    days.map((d) => [d.day, d.tasks.map((t) => ({ key: t.id, id: t.id, bookId: t.book.id, lessonId: t.lesson.id, title: t.lesson.title, book: t.book.title, time: t.time, testCount: t.testCount, completed: t.completed }))]),
  ) as Drafts;

function Planner({ id }: { id: string }) {
  const week = useLoad<DayPlan[]>(`/schedules/${id}`);
  const curriculum = useLoad<Curriculum>('/curriculum');
  return <Loaded from={week}>{(days) => <Loaded from={curriculum}>{(c) => <PlanEditor id={id} days={days} curriculum={c} />}</Loaded>}</Loaded>;
}

function PlanEditor({ id, days, curriculum }: { id: string; days: DayPlan[]; curriculum: Curriculum }) {
  const [plan, setPlan] = useState(() => toDrafts(days));
  const [changed, setChanged] = useState<Day[]>([]);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const update = (day: Day, tasks: Draft[]) => {
    setPlan({ ...plan, [day]: tasks });
    setChanged([...new Set([...changed, day])]);
    setSaved(false);
  };
  const save = () =>
    run(async () => {
      const schedules = changed.map((day) => ({ day, tasks: plan[day].map(({ id, bookId, lessonId, time, testCount }) => ({ id, bookId, lessonId, time, testCount })) }));
      setPlan(toDrafts(await api<DayPlan[]>('POST', '/schedules', { studentId: id, schedules })));
      setChanged([]);
      setSaved(true);
    });
  if (!curriculum.lessons.length) return <Empty title="هنوز درسی تعریف نشده">مدیر باید اول کتاب‌ها و درس‌ها را وارد کند.</Empty>;
  return (
    <>
      <div className="sheet">
        {DAYS.map((day) => (
          <section key={day} className="row" aria-labelledby={day}>
            <h2 id={day}>
              {DAY_NAMES[day]}
              {plan[day].length > 0 && <small>{minutes(plan[day].reduce((s, t) => s + t.time, 0))}</small>}
            </h2>
            <ul className="tasks">
              {plan[day].map((t) => (
                <li key={t.key} className={t.completed ? 'done' : undefined}>
                  <span className="check">
                    <i className={t.completed ? 'bubble on' : 'bubble'} role="img" aria-label={t.completed ? 'انجام‌شده' : 'انجام‌نشده'} />
                    <span>
                      <strong>{t.title}</strong>
                      <small>{t.book}، {minutes(t.time)}{t.testCount > 0 && ` و ${fa(t.testCount)} تست`}</small>
                    </span>
                  </span>
                  <button className="link" disabled={busy} aria-label={`حذف ${t.title} از ${DAY_NAMES[day]}`} onClick={() => update(day, plan[day].filter((x) => x !== t))}>حذف</button>
                </li>
              ))}
            </ul>
            <AddTask day={day} curriculum={curriculum} onAdd={(t) => update(day, [...plan[day], t])} />
          </section>
        ))}
      </div>
      <Alert>{error}</Alert>
      <div className="save-bar" data-show={changed.length > 0 || saved}>
        <span role="status">{changed.length ? `${changed.map((d) => DAY_NAMES[d]).join('، ')} تغییر کرده.` : saved ? 'برنامه ذخیره شد.' : ''}</span>
        {changed.length > 0 && <button className="btn" disabled={busy} onClick={save}>ذخیره‌ی برنامه</button>}
      </div>
    </>
  );
}

function AddTask({ day, curriculum, onAdd }: { day: Day; curriculum: Curriculum; onAdd: (task: Draft) => void }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(
    () =>
      curriculum.chapters
        .map((c) => ({ ...c, book: curriculum.books.find((b) => b.id === c.bookId)!, lessons: curriculum.lessons.filter((l) => l.chapterId === c.id) }))
        .filter((c) => c.lessons.length),
    [curriculum],
  );
  if (!open) return <button className="link add" aria-label={`افزودن کار به ${DAY_NAMES[day]}`} onClick={() => setOpen(true)}>افزودن کار</button>;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const group = groups.find((g) => g.lessons.some((l) => l.id === data.get('lesson')))!;
    const lesson = group.lessons.find((l) => l.id === data.get('lesson'))!;
    onAdd({
      key: crypto.randomUUID(),
      bookId: group.book.id,
      lessonId: lesson.id,
      title: lesson.title,
      book: group.book.title,
      time: Math.min(1440, Math.max(1, toNumber(String(data.get('time'))))),
      testCount: Math.min(1000, toNumber(String(data.get('tests')))),
      completed: false,
    });
    setOpen(false);
  };
  return (
    <form className="add-task" onSubmit={submit}>
      <label>
        درس
        <select name="lesson" autoFocus>
          {groups.map((g) => (
            <optgroup key={g.id} label={`${g.book.title}: ${g.title}`}>{g.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>
          ))}
        </select>
      </label>
      <label>دقیقه<input name="time" inputMode="numeric" defaultValue="۹۰" /></label>
      <label>تست<input name="tests" inputMode="numeric" defaultValue="۲۰" /></label>
      <button className="btn small">اضافه کن</button>
      <button type="button" className="link" onClick={() => setOpen(false)}>بی‌خیال</button>
    </form>
  );
}

// ---- tests

function StudentTests({ id, item }: { id: string; item?: string }) {
  const tests = useLoad<Test[]>(`/tests/student/${id}`);
  const base = `#/students/${id}/tests`;
  return (
    <Loaded from={tests}>
      {(list) => {
        if (item === 'new') return <NewTest studentId={id} onDone={() => { void tests.reload(); window.location.hash = base; }} back={base} />;
        const open = list.find((t) => t.id === item);
        if (open) return <Review test={open} back={base} />;
        return (
          <>
            <a className="btn" href={`${base}/new`}>آزمون تازه</a>
            {list.length ? <TestList tests={list} href={(t) => `${base}/${t.id}`} /> : <Empty title="هنوز آزمونی نساخته‌ای">چند سؤال چهارگزینه‌ای بنویس؛ نتیجه خودکار حساب می‌شود.</Empty>}
          </>
        );
      }}
    </Loaded>
  );
}

type DraftQuestion = { key: string; question: string; options: string[]; correctAnswer: number };
const blank = (): DraftQuestion => ({ key: crypto.randomUUID(), question: '', options: ['', '', '', ''], correctAnswer: 0 });

function NewTest({ studentId, onDone, back }: { studentId: string; onDone: () => void; back: string }) {
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState(() => [blank()]);
  const { busy, error, run } = useAction();
  const change = (i: number, part: Partial<DraftQuestion>) => setQuestions(questions.map((q, k) => (k === i ? { ...q, ...part } : q)));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('POST', '/tests', { title, studentId, questions: questions.map(({ question, options, correctAnswer }) => ({ question, options, correctAnswer })) });
      onDone();
    });
  };
  return (
    <form onSubmit={submit}>
      <a className="back" href={back}>همه‌ی آزمون‌ها</a>
      <div className="field">
        <label htmlFor="test-title">عنوان آزمون</label>
        <input id="test-title" value={title} maxLength={160} required onChange={(e) => setTitle(e.target.value)} />
      </div>
      <p className="lead">بیضی کنار گزینه‌ی درست را پر کن.</p>
      <div className="sheet">
        {questions.map((q, i) => (
          <fieldset key={q.key} className="row question">
            <legend>سؤال {fa(i + 1)}</legend>
            <textarea aria-label={`متن سؤال ${fa(i + 1)}`} rows={2} required maxLength={1000} value={q.question} onChange={(e) => change(i, { question: e.target.value })} />
            {q.options.map((option, k) => (
              <div key={k} className="check">
                <label>
                  <input type="radio" name={q.key} checked={q.correctAnswer === k} aria-label={`گزینه‌ی ${fa(k + 1)} درست است`} onChange={() => change(i, { correctAnswer: k })} />
                  <i className="bubble" aria-hidden="true">{fa(k + 1)}</i>
                </label>
                <input aria-label={`گزینه‌ی ${fa(k + 1)}`} required maxLength={300} value={option} onChange={(e) => change(i, { options: q.options.map((o, n) => (n === k ? e.target.value : o)) })} />
              </div>
            ))}
            {questions.length > 1 && <button type="button" className="link" onClick={() => setQuestions(questions.filter((x) => x !== q))}>حذف سؤال {fa(i + 1)}</button>}
          </fieldset>
        ))}
      </div>
      <Alert>{error}</Alert>
      <div className="actions">
        <button className="btn" disabled={busy}>ساختن آزمون</button>
        <button type="button" className="btn quiet" disabled={questions.length >= 100} onClick={() => setQuestions([...questions, blank()])}>سؤال بعدی</button>
      </div>
    </form>
  );
}

// ---- progress

function ProgressView({ id }: { id: string }) {
  const progress = useLoad<Progress>(`/progress/${id}`);
  return (
    <Loaded from={progress}>
      {({ testStats: t, averageTestScore, totalCompletedBoxes, totalAssignedBoxes, tasks, recentDays }) => (
        <>
          <dl className="facts">
            <div>
              <dt>برنامه‌ی این هفته</dt>
              <dd>{tasks.total ? `${fa(tasks.completed)} کار از ${fa(tasks.total)} کار انجام شده` : 'هنوز برنامه‌ای ندارد'}</dd>
            </div>
            <div>
              <dt>آزمون‌ها</dt>
              <dd>{averageTestScore === null ? 'هنوز آزمونی تحویل نداده' : `میانگین ${percent(averageTestScore)} در ${fa(t.submittedTests)} آزمون؛ ${fa(t.correctAnswers)} درست و ${fa(t.wrongAnswers)} غلط`}</dd>
            </div>
            <div>
              <dt>مطالعه</dt>
              <dd>{totalAssignedBoxes ? `${fa(totalCompletedBoxes)} باکس از ${fa(totalAssignedBoxes)} باکس خوانده شده` : 'هنوز مطالعه‌ای ثبت نکرده'}</dd>
            </div>
          </dl>
          {recentDays.length > 0 && (
            <>
              <h2>باکس‌های روزهای اخیر</h2>
              <ul className="days">
                {[...recentDays].reverse().map((d) => (
                  <li key={d.date}>
                    <span>{longDay(d.date)}</span>
                    <Bubbles filled={d.completedBoxes} total={d.totalBoxes} label={`${fa(d.completedBoxes)} از ${fa(d.totalBoxes)} باکس`} />
                    <small>{fa(d.completedBoxes)} از {fa(d.totalBoxes)}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Loaded>
  );
}
