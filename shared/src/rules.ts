export const sessionMinutes = 360;
export const timerActions = ['pause', 'resume', 'finish', 'discard'] as const;
export type Timer = { ms: number, since?: number | null };

export function elapsed(ms: number, since?: number | null, now = Date.now()) {
  return Math.min(sessionMinutes * 60000, ms + (since == null ? 0 : Math.max(0, now - since)));
}

// A paused timer still occupies the student's single open session.
export function timerUpdate(timer: Timer, action: Exclude<typeof timerActions[number], 'discard'>, now = Date.now()) {
  const ms = elapsed(timer.ms, timer.since, now);
  if (action === 'resume' && (timer.since != null || ms >= sessionMinutes * 60000)) return null;
  if (action === 'pause' && timer.since == null) return null;
  const running = action !== 'finish';
  return { running, ms, since: action === 'resume' ? now : null, minutes: running ? 0 : Math.ceil(ms / 60000) };
}

export function canWithdraw(answers: (number | null)[]) {
  return answers.every(v => v == null);
}

export function studentQuestions<T extends {prompt: string, options: string[]}>(questions: T[], started: boolean) {
  if (!started) return { questionCount: questions.length };
  return { questions: questions.map(({prompt, options}) => ({prompt, options})) };
}

export function validResult(r: {correct: number, wrong: number}, max: number) {
  return r.correct + r.wrong <= max;
}
