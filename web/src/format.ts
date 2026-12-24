import type {Role, majors} from '@captain/shared';
type Major=typeof majors[number];

export const MAJOR_NAMES: Record<Major, string> = { Mathematics: 'ریاضی', Experimental: 'تجربی', Humanities: 'انسانی' };

export const ROLE_NAMES: Record<Role, string> = { admin: 'مدیر', consultant: 'مشاور', student: 'دانش‌آموز' };

export const fa = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 1, useGrouping: false });

export const percent = (n: number) => `${fa(n)}٪`;
/** Reads Persian and Arabic digits too. */

export const toNumber = (text: string) => Number(toLatin(text).replace(/\D/g, '')) || 0;

export const toLatin = (text: string) => text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Shows the digits of a stored title in Persian. */
export const faDigits = (text = '') => text.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);

export function minutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total %   60;
  return [h && `${fa(h)} ساعت`, (m || !h) && `${fa(m)} دقیقه`].filter(Boolean).join(' و ');
}
const dayFormat = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long' });
const dateFormat = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' });

export const longDay = (iso: string) => dayFormat.format(new Date(`${iso}T12:00:00Z`));

export const shortDate = (iso: string) => dateFormat.format(new Date(iso));

export const clock = (iso: string) => timeFormat.format(new Date(iso));
