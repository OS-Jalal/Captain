import { useState, type FormEvent } from 'react';
import { api, setSession } from '../api';
import { MAJOR_NAMES, fa, toLatin } from '../format';
import type { Role, Session } from '../types';
import { Alert, Field, useAction } from '../ui';

/** A piece of a filled answer sheet: the product in one picture. */
function Sheet() {
  const rows = [2, 0, 3, 1, 1, 3, 0, 2];
  return (
    <div className="sheet-art" aria-hidden="true">
      {rows.map((chosen, i) => (
        <div key={i}>
          <b>{fa(i + 1)}</b>
          {[0, 1, 2, 3].map((n) => (
            <i key={n} className={n === chosen ? 'bubble on' : 'bubble'} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Welcome({ children }: { children: React.ReactNode }) {
  return (
    <main className="welcome">
      <section className="pitch">
        <h1>کاپیتان</h1>
        <p>مشاورت برنامه‌ی هفته را می‌چیند، تو خانه‌ها را پر می‌کنی و هر دو می‌بینید کجای راهید.</p>
        <Sheet />
      </section>
      <section className="entry">{children}</section>
    </main>
  );
}

const go = (session: Session) => {
  window.location.hash = '';
  setSession(session);
};

export function DemoEntry() {
  const { busy, error, run } = useAction();
  const enter = (role: Role) => run(async () => go(await api<Session>('POST', '/auth/login', { username: role, password: 'demo' })));
  const roles: [Role, string, string][] = [
    ['student', 'دانش‌آموز', 'برنامه‌ی هفته را تیک بزن، آزمون بده و مطالعه‌ات را ثبت کن.'],
    ['consultant', 'مشاور', 'برای دانش‌آموزها برنامه و آزمون بساز و پیشرفتشان را ببین.'],
    ['admin', 'مدیر', 'کتاب‌ها، درس‌ها و کاربرها را مدیریت کن.'],
  ];
  return (
    <Welcome>
      <h2>با کدام نقش وارد می‌شوی؟</h2>
      <p>نسخه‌ی نمایشی است؛ ثبت‌نام و رمز نمی‌خواهد و هر وقت خواستی می‌توانی نقش را عوض کنی.</p>
      <div className="roles">
        {roles.map(([role, name, text]) => (
          <button key={role} disabled={busy} onClick={() => enter(role)}>
            <i className="bubble" aria-hidden="true" />
            <span>
              <strong>{name}</strong>
              {text}
            </span>
          </button>
        ))}
      </div>
      <Alert>{error}</Alert>
    </Welcome>
  );
}

export function SignIn({ mode }: { mode: string }) {
  if (mode === 'register' || mode === 'register/consultant') return <Register key={mode} role={mode === 'register' ? 'student' : 'consultant'} />;
  return <Login />;
}

function Login() {
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => go(await api<Session>('POST', '/auth/login', body)));
  };
  return (
    <Welcome>
      <h2>ورود</h2>
      <form onSubmit={submit}>
        <Field label="نام کاربری">{(id) => <input id={id} name="username" dir="ltr" autoComplete="username" autoCapitalize="none" required />}</Field>
        <Field label="رمز">{(id) => <input id={id} name="password" type="password" dir="ltr" autoComplete="current-password" required />}</Field>
        <Alert>{error}</Alert>
        <button className="btn" disabled={busy}>وارد شو</button>
      </form>
      <p>حساب نداری؟ <a href="#/register">به‌عنوان دانش‌آموز</a> یا <a href="#/register/consultant">به‌عنوان مشاور</a> ثبت‌نام کن.</p>
    </Welcome>
  );
}

function Register({ role }: { role: 'student' | 'consultant' }) {
  const { busy, error, run } = useAction();
  const [major, setMajor] = useState('Mathematics');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { branch, ...rest } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body = { ...rest, phone: toLatin(rest.phone), major, ...(branch && { branch }) };
    void run(async () => go(await api<Session>('POST', `/auth/register/${role}`, body)));
  };
  return (
    <Welcome>
      <h2>{role === 'student' ? 'ثبت‌نام دانش‌آموز' : 'ثبت‌نام مشاور'}</h2>
      <form onSubmit={submit}>
        {role === 'student' && (
          <Field label="کد مشاور" hint="این کد را از مشاورت بگیر؛ مثل B12R001">
            {(id, hint) => <input id={id} aria-describedby={hint} name="consultantCode" dir="ltr" required />}
          </Field>
        )}
        <Field label="نام و نام خانوادگی">{(id) => <input id={id} name="name" autoComplete="name" required maxLength={80} />}</Field>
        <Field label="تلفن همراه">{(id) => <input id={id} name="phone" type="tel" dir="ltr" autoComplete="tel" required />}</Field>
        <div className="pair">
          <Field label="جنسیت">{(id) => <select id={id} name="gender"><option value="female">دختر</option><option value="male">پسر</option></select>}</Field>
          <Field label="پایه">{(id) => <select id={id} name="gradeNumber" defaultValue="12">{[10, 11, 12].map((n) => <option key={n} value={n}>{fa(n)}</option>)}</select>}</Field>
          <Field label="رشته">
            {(id) => <select id={id} value={major} onChange={(e) => setMajor(e.target.value)}>{Object.entries(MAJOR_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          </Field>
        </div>
        {role === 'student' && <Field label="کلاس (اختیاری)">{(id) => <input id={id} name="branch" maxLength={60} />}</Field>}
        <Field label="نام کاربری">{(id) => <input id={id} name="username" dir="ltr" autoComplete="username" autoCapitalize="none" required />}</Field>
        <Field label="رمز" hint="دست‌کم ۸ نویسه با حرف بزرگ، حرف کوچک و رقم">
          {(id, hint) => <input id={id} aria-describedby={hint} name="password" type="password" dir="ltr" autoComplete="new-password" required />}
        </Field>
        <Alert>{error}</Alert>
        <button className="btn" disabled={busy}>ثبت‌نام کن</button>
      </form>
      <p>حساب داری؟ <a href="#/">وارد شو</a></p>
    </Welcome>
  );
}
