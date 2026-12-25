import test from 'node:test';
import assert from 'node:assert/strict';
import { deadline, today, week, shift, previous, schemas, score, validAnswers, progress, attention, password, safePassword, elapsed, streak } from './index.ts';
test('Tehran Friday midnight and leap day', () => {
  const friday = today(new Date('2026-01-02T20:29:59Z')), saturday = today(new Date('2026-01-02T20:30:00Z'));
  assert.equal(friday, '2026-01-02');
  assert.equal(week(friday), '2025-12-27');
  assert.equal(week(saturday), '2026-01-03');
  assert.equal(deadline(friday, Date.parse('2026-01-02T20:25Z'), 10)?.toISOString(), '2026-01-02T20:29:59.999Z');
  assert.equal(deadline(friday, Date.parse('2026-01-02T20:25Z'), 1)?.toISOString(), '2026-01-02T20:26:00.000Z');
  assert.equal(shift('2024-03-01', -1), '2024-02-29');
  assert.deepEqual(previous({ from: '2024-03-01', to: '2024-03-02' }), { from: '2024-02-28', to: '2024-02-29' });
  const from = '2025-01-01';
  for (const [to, ok] of [[shift(from, 61), true], [shift(from, 62), false], ['2025-02-29', false], [shift(from, -1), false]] as const) assert.equal(schemas.range.safeParse({ from, to }).success, ok);
});
test('negative marking excludes blanks and uses each option count', () => {
  const q = [2, 4, 3].map(n => ({ correct: 0, options: Array(n).fill('a') }));
  assert.ok(!validAnswers(q, [2, 0, null]));
  assert.ok(validAnswers(q, [0, 3, null]));
  const r = score(q, [0, 3, null]);
  assert.equal(r.plain, 100 / 3);
  assert.ok(Math.abs(r.iranian - 200 / 9) < 1e-8);
  assert.ok(!schemas.exam.safeParse({ title: 'title', questions: [{ prompt: 'a', options: ['a', 'b'] }] }).success);
});
test('weighted mastery, empty days and attention', () => {
  const date = '2026-01-02', lesson = 'x';
  const p = progress({ from: date, to: shift(date, 1) }, [{ date, lesson, minutes: 20, correct: 1, wrong: 2, done: false }], [], [{ date, lesson, score: { correct: 1, wrong: 0, total: 1, plain: 100, iranian: 100 } }]);
  assert.equal(p.mastery[0].accuracy, 50);
  assert.equal(p.mastery[0].answers, 4);
  assert.equal(p.doneMinutes, 0);
  assert.deepEqual(Object.values(p.daily), [0, 0]);
  assert.deepEqual(attention(0, 1, [10, 20]), ['inactive', 'overdue', 'falling']);
  assert.equal(elapsed(500, 1000, 100000000), 21600000);
});
test('password byte limit and username', () => {
  assert.ok(!password.safeParse('Ab1' + 'آ'.repeat(35)).success);
  assert.ok(!safePassword('Example123', 'example'));
  assert.ok(!schemas.consultant.safeParse({name: 'name', username: 'example', password: 'Example123'}).success);
  assert.ok(!password.safeParse('abcdefgh').success);
});
test('streak counts back from today, or from yesterday before any study', () => {
  assert.equal(streak(['2026-01-01', '2026-01-02', '2025-12-30'], '2026-01-02'), 2);
  assert.equal(streak(['2026-01-01', '2025-12-31'], '2026-01-02'), 2);
  assert.equal(streak(['2025-12-31'], '2026-01-02'), 0);
  assert.equal(streak([], '2026-01-02'), 0);
});
