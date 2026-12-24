import { useState, type FormEvent } from 'react';
import { DEMO, api, getSession, setSession } from '../api';
import { toLatin } from '../format';
import type { Session, User } from '../types';
import { Alert, Field, useAction } from '../ui';

export function Account({ user }: { user: User }) {
  const profile = useAction();
  const password = useAction();
  const [saved, setSaved] = useState('');

  const saveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { name, phone } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaved('');
    const ok = await profile.run(async () => {
      const next = await api<User>('PUT', '/users/profile', { name, ...(phone && { phone: toLatin(phone) }) });
      setSession({ ...getSession()!, user: next });
    });
    if (ok) setSaved('مشخصات ذخیره شد.');
  };
  const savePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setSaved('');
    const ok = await password.run(async () => setSession(await api<Session>('PUT', '/password', Object.fromEntries(new FormData(form)))));
    if (!ok) return;
    form.reset();
    setSaved('رمز عوض شد و دستگاه‌های دیگر از حساب بیرون رفتند.');
  };
  return (
    <div className="narrow">
      <h1>حساب من</h1>
      <p role="status" className="saved">{saved}</p>
      <form onSubmit={saveProfile}>
        <Field label="نام و نام خانوادگی">{(id) => <input id={id} name="name" defaultValue={user.name} required maxLength={80} />}</Field>
        <Field label="تلفن همراه">{(id) => <input id={id} name="phone" type="tel" dir="ltr" defaultValue={user.phone} />}</Field>
        <Alert>{profile.error}</Alert>
        <button className="btn" disabled={profile.busy}>ذخیره‌ی مشخصات</button>
      </form>
      {!DEMO && (
        <form onSubmit={savePassword}>
          <h2>رمز</h2>
          <Field label="رمز فعلی">{(id) => <input id={id} name="currentPassword" type="password" dir="ltr" autoComplete="current-password" required />}</Field>
          <Field label="رمز تازه" hint="دست‌کم ۸ نویسه با حرف بزرگ، حرف کوچک و رقم">
            {(id, hint) => <input id={id} aria-describedby={hint} name="newPassword" type="password" dir="ltr" autoComplete="new-password" required />}
          </Field>
          <Alert>{password.error}</Alert>
          <button className="btn" disabled={password.busy}>عوض کردن رمز</button>
        </form>
      )}
      <button className="btn quiet" onClick={() => { setSession(null); window.location.hash = ''; }}>خروج از حساب</button>
    </div>
  );
}
