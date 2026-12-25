const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = (time: Date | number = Date.now()) => fmt.format(time);
export const shift = (date: string, n: number) => new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const week = (date: string) => shift(date, -((new Date(date).getUTCDay() + 1) % 7));
export const overdueRange = (date: string) => ({ from: shift(date, -7), to: shift(date, -1) });
// Last millisecond of a local day, using the browser's timezone database.
export function endOfDay(date: string) {
  let lo = Date.parse(date), hi = lo + 86400000;
  while (hi - lo > 1) {
    const mid = Math.floor((hi + lo) / 2);
    if (today(mid) === date) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function deadline(due?: string | null, start?: number, minutes?: number | null) {
  const cutoff = due ? endOfDay(due) : Infinity;
  const timed = start != null && minutes ? start + minutes * 60000 : Infinity;
  const at = Math.min(cutoff, timed);
  return Number.isFinite(at) ? new Date(at) : undefined;
}

type Range = { from: string, to: string; };
export const days = ({ from, to }: Range) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
export const previous = (r: Range) => ({ from: shift(r.from, -days(r)), to: shift(r.from, -1) });
type Question = { correct: number, options: string[]; };

export function validAnswers(q: Question[], a: (number | null)[]) {
  return q.length === a.length && a.every((v, i) => v === null || Number.isInteger(v) && v >= 0 && v < q[i].options.length);
}

export function score(q: Question[], a: (number | null)[]) {
  let correct = 0, wrong = 0, penalty = 0;
  q.forEach(({ correct: key, options }, i) => {
    if (a[i] === key) correct++;
    else if (a[i] != null) {
      wrong++;
      penalty += 1 / (options.length - 1);
    }
  });
  return { correct, wrong, total: q.length, plain: 100 * correct / q.length, iranian: 100 * (correct - penalty) / q.length };
}


export function progress(r: Range, tasks: {
  date: string,
  lesson: string,
  minutes: number,
  done: boolean,
  correct: number,
  wrong: number;
}[], study: { date: string, minutes: number; }[], tests: { date: string, lesson?: string | null, score: ReturnType<typeof score>; }[]) {
  const inside = ({ date }: { date: string; }) => date >= r.from && date <= r.to;
  const daily: Record<string, number> = {};
  for (let i = 0; i < days(r); i++) daily[shift(r.from, i)] = 0;
  let studyMinutes = 0, planned = 0, done = 0, plannedMinutes = 0, doneMinutes = 0, correct = 0, wrong = 0;
  const lessons = new Map<string, { lesson: string, answers: number, correct: number; }>();
  function add(lesson: string, c: number, w: number) {
    const l = lessons.get(lesson) ?? { lesson, answers: 0, correct: 0 };
    l.answers += c + w;
    l.correct += c;
    lessons.set(lesson, l);
  }
  for (const s of study.filter(inside)) {
    daily[s.date] += s.minutes;
    studyMinutes += s.minutes;
  }
  for (const t of tasks.filter(inside)) {
    planned++;
    plannedMinutes += t.minutes;
    if (t.done) {
      done++;
      doneMinutes += t.minutes;
    }
    correct += t.correct;
    wrong += t.wrong;
    add(t.lesson, t.correct, t.wrong);
  }
  const scores = tests.filter(inside).map(({ date, lesson, score }) => {
    if (lesson) add(lesson, score.correct, score.wrong);
    return { date, lesson, score };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const mastery = Array.from(lessons.values()).filter(l => l.answers).map(l => ({ ...l, accuracy: 100 * l.correct / l.answers })).sort((a, b) => a.accuracy - b.accuracy);
  return {
    ...r,
    planned,
    done,
    plannedMinutes,
    doneMinutes,
    studyMinutes,
    daily,
    correct,
    wrong,
    accuracy: correct + wrong ? 100 * correct / (correct + wrong) : null,
    scores,
    mastery
  };
}

export function attention(last: number, overdue: number, scores: number[], now = Date.now()) {
  return [...(now - last >= 259200000 ? ['inactive'] : []), ...(overdue ? ['overdue'] : []), ...(scores[0] < scores[1] ? ['falling'] : [])];
}

/** Consecutive study days ending today, or yesterday while today is still open. */
export function streak(dates: string[], date: string) {
  const days = new Set(dates);
  let day = days.has(date) ? date : shift(date, -1), n = 0;
  for (; days.has(day); day = shift(day, -1)) n++;
  return n;
}
