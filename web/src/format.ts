import type { Day, Major, Role } from './types';

export const DAYS: Day[] = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const DAY_NAMES: Record<Day, string> = {
  Saturday: 'شنبه',
  Sunday: 'یکشنبه',
  Monday: 'دوشنبه',
  Tuesday: 'سه‌شنبه',
  Wednesday: 'چهارشنبه',
  Thursday: 'پنجشنبه',
  Friday: 'جمعه',
};
export const MAJOR_NAMES: Record<Major, string> = { Mathematics: 'ریاضی', Experimental: 'تجربی', Humanities: 'انسانی' };
export const ROLE_NAMES: Record<Role, string> = { admin: 'مدیر', consultant: 'مشاور', student: 'دانش‌آموز' };

export const fa = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 1, useGrouping: false });
export const percent = (n: number) => `${fa(n)}٪`;
/** Reads Persian and Arabic digits too. */
export const toNumber = (text: string) => Number(toLatin(text).replace(/\D/g, '')) || 0;
export const toLatin = (text: string) => text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export function minutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h && `${fa(h)} ساعت`, (m || !h) && `${fa(m)} دقیقه`].filter(Boolean).join(' و ');
}

/** The local calendar day as YYYY-MM-DD, `offset` days from today. */
export function isoDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
export const today = () => DAYS[(new Date().getDay() + 1) % 7];
const dayFormat = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' });
const dateFormat = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' });
export const longDay = (iso: string) => dayFormat.format(new Date(`${iso}T12:00:00`));
export const shortDate = (iso: string) => dateFormat.format(new Date(iso));
export const clock = (iso: string) => timeFormat.format(new Date(iso));
