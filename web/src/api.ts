import type { Message, Session } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** What the pages talk to: the real server, or the in-browser one of the demo. */
export interface Backend {
  request(method: string, path: string, body: unknown, token: string | null): Promise<unknown>;
  listen(token: string, onMessage: (message: Message) => void): () => void;
}

export const DEMO = import.meta.env.MODE === 'demo';
const backend: Promise<Backend> = import.meta.env.MODE === 'demo' ? import('./demo/backend').then((m) => m.demoBackend) : import('./server').then((m) => m.serverBackend);

const KEY = 'captain-session';
let session: Session | null = null;
try {
  session = JSON.parse(localStorage.getItem(KEY) ?? 'null');
} catch {
  // a damaged entry just means signing in again
}
let onChange: (session: Session | null) => void = () => {};

export const getSession = () => session;
export const onSession = (fn: typeof onChange) => {
  onChange = fn;
};
export function setSession(next: Session | null) {
  session = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  onChange(next);
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = session?.token ?? null;
  try {
    return (await (await backend).request(method, `/api${path}`, body, token)) as T;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && token && session?.token === token) setSession(null);
    throw error;
  }
}

export function listen(onMessage: (message: Message) => void) {
  let stop = () => {};
  let cancelled = false;
  void backend.then((b) => {
    if (!cancelled && session) stop = b.listen(session.token, onMessage);
  });
  return () => {
    cancelled = true;
    stop();
  };
}

const MESSAGES: Record<string, string> = {
  'Wrong username or password': 'نام کاربری یا رمز اشتباه است.',
  'Username is already taken': 'این نام کاربری قبلاً ثبت شده. یکی دیگر انتخاب کن.',
  'No consultant has this code': 'مشاوری با این کد پیدا نشد. کد را دوباره از مشاورت بپرس.',
  'Current password is wrong': 'رمز فعلی اشتباه است.',
  'Invalid phone number': 'شماره‌ی تلفن را با رقم و بدون فاصله وارد کن؛ مثل 09123456789.',
  'Username must be 3 to 30 characters: letters, digits, dot or underscore': 'نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، رقم، نقطه یا زیرخط باشد.',
  'Password must have at least 8 characters': 'رمز باید دست‌کم ۸ نویسه باشد.',
  'Password needs an uppercase letter, a lowercase letter and a digit': 'رمز باید حرف بزرگ و کوچک انگلیسی و رقم داشته باشد.',
  'Password is too long': 'رمز خیلی طولانی است.',
  'Already exists': 'موردی با همین نام از قبل هست.',
  'This item is still in use': 'این مورد زیرمجموعه دارد یا در برنامه‌ای استفاده شده. اول آن‌ها را بردار.',
  'More answers than planned questions': 'جمع درست و غلط از تعداد تست‌ها بیشتر است.',
  'This test was already submitted': 'این آزمون قبلاً تحویل داده شده.',
};

export function explain(error: unknown) {
  if (!(error instanceof ApiError)) return 'ارتباط با سرور برقرار نشد. اینترنتت را چک کن و دوباره امتحان کن.';
  if (MESSAGES[error.message]) return MESSAGES[error.message];
  if (error.status === 401) return 'نشستت تمام شده. دوباره وارد شو.';
  if (error.status === 429) return 'تعداد تلاش‌ها زیاد بود. یک ربع دیگر امتحان کن.';
  if (error.status === 404) return 'این مورد پیدا نشد؛ شاید حذف شده باشد.';
  if (error.status === 400) return 'یکی از مقدارها درست نیست. فرم را بازبینی کن.';
  return 'سرور نتوانست این کار را انجام دهد. کمی بعد دوباره امتحان کن.';
}
