import { useState } from 'react';
import { api } from '../api';
import { DAY_NAMES, fa, isoDay, longDay, minutes, today, toNumber } from '../format';
import type { DayPlan, StudyDay, Task, User } from '../types';
import { Alert, Empty, Loaded, Stepper, useAction, useLoad } from '../ui';

export function WeekPage({ user }: { user: User }) {
  const week = useLoad<DayPlan[]>(`/schedules/${user.id}`);
  return (
    <>
      <h1>برنامه‌ی هفته</h1>
      <Loaded from={week}>{(days) => <Week days={days} onChange={week.setData} />}</Loaded>
    </>
  );
}

function Week({ days, onChange }: { days: DayPlan[]; onChange: (days: DayPlan[]) => void }) {
  const tasks = days.flatMap((d) => d.tasks);
  if (!tasks.length) return <Empty title="هنوز برنامه‌ای نداری">وقتی مشاورت برنامه را بچیند، همین‌جا می‌بینی. می‌توانی از بخش گفتگو به او پیام بدهی.</Empty>;
  const done = tasks.filter((t) => t.completed);
  const left = tasks.filter((t) => !t.completed).reduce((sum, t) => sum + t.time, 0);
  return (
    <>
      <p className="lead">
        {left ? `${fa(done.length)} کار از ${fa(tasks.length)} کار را انجام داده‌ای. ${minutes(left)} دیگر مانده.` : 'همه‌ی کارهای این هفته را انجام داده‌ای.'}
      </p>
      <div className="sheet">
        {days.map((d) => (
          <section key={d.day} className={d.day === today() ? 'row today' : 'row'} aria-labelledby={d.day}>
            <h2 id={d.day}>
              {DAY_NAMES[d.day]}
              {d.day === today() && <small>امروز</small>}
            </h2>
            {d.tasks.length ? (
              <ul className="tasks">{d.tasks.map((t) => <TaskRow key={t.id} task={t} scheduleId={d.id!} onChange={onChange} />)}</ul>
            ) : (
              <p className="none">کاری برای این روز نیست.</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function TaskRow({ task, scheduleId, onChange }: { task: Task; scheduleId: string; onChange: (days: DayPlan[]) => void }) {
  const { busy, error, run } = useAction();
  const [counts, setCounts] = useState([task.correctAnswers, task.wrongAnswers]);
  const changed = counts[0] !== task.correctAnswers || counts[1] !== task.wrongAnswers;
  const save = (completed: boolean) =>
    run(async () => onChange(await api('PUT', '/schedules/update-task', { scheduleId, taskId: task.id, completed, correctAnswers: counts[0], wrongAnswers: counts[1] })));
  return (
    <li className={task.completed ? 'done' : undefined}>
      <label className="check">
        <input type="checkbox" checked={task.completed} disabled={busy} onChange={(e) => save(e.target.checked)} />
        <i className="bubble" aria-hidden="true" />
        <span>
          <strong>{task.lesson.title}</strong>
          <small>{task.book.title}، {minutes(task.time)}{task.testCount > 0 && ` و ${fa(task.testCount)} تست`}</small>
        </span>
      </label>
      {task.testCount > 0 && (
        <form className="counts" onSubmit={(e) => { e.preventDefault(); void save(task.completed); }}>
          {['درست', 'غلط'].map((name, i) => (
            <label key={name}>
              {name}
              <input inputMode="numeric" value={fa(counts[i])} onFocus={(e) => e.target.select()} onChange={(e) => setCounts(counts.map((c, k) => (k === i ? Math.min(1000, toNumber(e.target.value)) : c)))} />
            </label>
          ))}
          {changed && <button className="btn small" disabled={busy}>ثبت نتیجه</button>}
        </form>
      )}
      <Alert>{error}</Alert>
    </li>
  );
}

export function StudyPage() {
  const days = useLoad<StudyDay[]>('/daily-study');
  return (
    <>
      <h1>مطالعه‌ی روزانه</h1>
      <p className="lead">برای هر روز تعداد باکس‌ها را مشخص کن و هر باکسی را که خواندی پر کن.</p>
      <Loaded from={days}>
        {(list) => {
          const recent = Array.from({ length: 7 }, (_, i) => isoDay(-i));
          const update = (day: StudyDay) => days.setData([...list.filter((d) => d.date !== day.date), day]);
          return (
            <div className="sheet">
              {recent.map((date, i) => (
                <StudyRow key={date} isToday={i === 0} day={list.find((d) => d.date === date) ?? { date, completedBoxes: 0, totalBoxes: 0 }} onSaved={update} />
              ))}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

function StudyRow({ day, isToday, onSaved }: { day: StudyDay; isToday: boolean; onSaved: (day: StudyDay) => void }) {
  const { busy, error, run } = useAction();
  const save = (completedBoxes: number, totalBoxes: number) =>
    run(async () => onSaved(await api('PUT', '/daily-study', { date: day.date, completedBoxes: Math.min(completedBoxes, totalBoxes), totalBoxes })));
  return (
    <section className={isToday ? 'row today' : 'row'} aria-label={longDay(day.date)}>
      <h2>
        {longDay(day.date)}
        {isToday && <small>امروز</small>}
      </h2>
      <div className="study">
        <div className="bubbles big">
          {Array.from({ length: day.totalBoxes }, (_, i) => {
            const on = i < day.completedBoxes;
            return <button key={i} disabled={busy} className={on ? 'bubble on' : 'bubble'} aria-pressed={on} aria-label={`باکس ${fa(i + 1)}`} onClick={() => save(on && i + 1 === day.completedBoxes ? i : i + 1, day.totalBoxes)} />;
          })}
          {!day.totalBoxes && <span className="none">باکسی ثبت نشده.</span>}
        </div>
        <Stepper label="تعداد باکس‌ها" value={day.totalBoxes} max={24} onChange={(total) => save(day.completedBoxes, total)} />
      </div>
      <Alert>{error}</Alert>
    </section>
  );
}
