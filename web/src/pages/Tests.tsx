import { useState } from 'react';
import { api } from '../api';
import { fa, percent, shortDate } from '../format';
import type { Test } from '../types';
import { Alert, ConfirmDialog, Empty, Loaded, useAction, useLoad } from '../ui';

export function TestsPage({ openId }: { openId: string }) {
  const tests = useLoad<Test[]>('/tests/my-tests');
  return (
    <Loaded from={tests}>
      {(list) => {
        const open = list.find((t) => t.id === openId);
        if (open?.submittedAt) return <Review test={open} back="#/tests" />;
        if (open) return <TakeTest key={open.id} test={open} onDone={(t) => tests.setData(list.map((x) => (x.id === t.id ? t : x)))} />;
        return (
          <>
            <h1>آزمون‌ها</h1>
            {list.length ? <TestList tests={list} href={(t) => `#/tests/${t.id}`} /> : <Empty title="هنوز آزمونی نداری">آزمون‌هایی که مشاورت می‌سازد این‌جا می‌آیند.</Empty>}
          </>
        );
      }}
    </Loaded>
  );
}

export function TestList({ tests, href }: { tests: Test[]; href: (test: Test) => string }) {
  return (
    <ul className="lines">
      {tests.map((t) => (
        <li key={t.id}>
          <a href={href(t)}>
            <span>
              <strong>{t.title}</strong>
              <small>{fa(t.questions.length)} سؤال، {t.submittedAt ? `تحویل ${shortDate(t.submittedAt)}` : `ساخته‌شده در ${shortDate(t.createdAt)}`}</small>
            </span>
            {t.submittedAt ? <b className="score">{percent(t.result!)}</b> : <em>منتظر پاسخ</em>}
          </a>
        </li>
      ))}
    </ul>
  );
}

function TakeTest({ test, onDone }: { test: Test; onDone: (test: Test) => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => test.questions.map(() => null));
  const [confirm, setConfirm] = useState(false);
  const { busy, error, run } = useAction();
  const blank = answers.filter((a) => a === null).length;
  const submit = async () => {
    const ok = await run(async () => onDone(await api('POST', '/tests/submit', { testId: test.id, answers })));
    if (!ok) setConfirm(false);
  };
  const choose = (question: number, option: number | null) => setAnswers(answers.map((a, i) => (i === question ? option : a)));
  return (
    <>
      <a className="back" href="#/tests">همه‌ی آزمون‌ها</a>
      <h1>{test.title}</h1>
      <div className="sheet">
        {test.questions.map((q, i) => (
          <fieldset key={i} className="row question">
            <legend>{fa(i + 1)}. {q.question}</legend>
            {q.options.map((option, k) => (
              <label key={k} className="check">
                <input type="radio" name={`q${i}`} checked={answers[i] === k} onChange={() => choose(i, k)} />
                <i className="bubble" aria-hidden="true">{fa(k + 1)}</i>
                <span>{option}</span>
              </label>
            ))}
            {answers[i] !== null && <button type="button" className="link" onClick={() => choose(i, null)}>پاک کردن پاسخ</button>}
          </fieldset>
        ))}
      </div>
      <Alert>{error}</Alert>
      <button className="btn" onClick={() => setConfirm(true)}>تحویل آزمون</button>
      {confirm && (
        <ConfirmDialog title="آزمون را تحویل می‌دهی؟" action="تحویل آزمون" busy={busy} onConfirm={submit} onClose={() => setConfirm(false)}>
          <p>{blank ? `${fa(blank)} سؤال بی‌پاسخ مانده. ` : ''}بعد از تحویل، پاسخ‌ها عوض نمی‌شوند.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

export function Review({ test, back }: { test: Test; back: string }) {
  const answers = test.answers ?? [];
  const blank = answers.filter((a) => a === null).length;
  return (
    <>
      <a className="back" href={back}>همه‌ی آزمون‌ها</a>
      <h1>{test.title}</h1>
      <p className="lead">
        {test.submittedAt
          ? `نتیجه ${percent(test.result!)}: ${fa(test.correct!)} درست، ${fa(answers.length - test.correct! - blank)} غلط و ${fa(blank)} بی‌پاسخ.`
          : 'هنوز تحویل داده نشده. گزینه‌ی درست هر سؤال پر شده است.'}
      </p>
      <div className="sheet">
        {test.questions.map((q, i) => (
          <section key={i} className="row question">
            <h2>{fa(i + 1)}. {q.question}</h2>
            <ul>
              {q.options.map((option, k) => {
                const right = k === q.correctAnswer;
                const wrong = k === answers[i] && !right;
                return (
                  <li key={k} className={right ? 'right' : wrong ? 'wrong' : undefined}>
                    <i className={right || wrong ? 'bubble on' : 'bubble'} aria-hidden="true">{fa(k + 1)}</i>
                    <span>{option}{right && <small>پاسخ درست</small>}{wrong && <small>پاسخ داده‌شده</small>}</span>
                  </li>
                );
              })}
            </ul>
            {test.submittedAt && answers[i] === null && <p className="none">بی‌پاسخ ماند.</p>}
          </section>
        ))}
      </div>
    </>
  );
}
