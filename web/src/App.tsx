import { useEffect, useState, type ReactNode } from 'react';
import { DEMO, getSession, onSession, setSession } from './api';
import { ROLE_NAMES } from './format';
import type { Role, User } from './types';
import { useHash } from './ui';
import { Account } from './pages/Account';
import { CurriculumPage, UsersPage } from './pages/Admin';
import { ChatPage } from './pages/Chat';
import { StudentPage, StudentsPage } from './pages/Consultant';
import { DemoEntry, SignIn } from './pages/SignIn';
import { StudyPage, WeekPage } from './pages/Student';
import { TestsPage } from './pages/Tests';

type Page = { path: string; name: string; view: (user: User, rest: string) => ReactNode };

const PAGES: Record<Role, Page[]> = {
  student: [
    { path: 'week', name: 'برنامه', view: (u) => <WeekPage user={u} /> },
    { path: 'study', name: 'مطالعه', view: () => <StudyPage /> },
    { path: 'tests', name: 'آزمون', view: (_, id) => <TestsPage openId={id} /> },
    { path: 'chat', name: 'گفتگو', view: (u) => <ChatPage user={u} /> },
  ],
  consultant: [
    { path: 'students', name: 'دانش‌آموزها', view: (u, id) => (id ? <StudentPage key={id} path={id} /> : <StudentsPage user={u} />) },
    { path: 'chat', name: 'گفتگو', view: (u, id) => <ChatPage user={u} openId={id} /> },
  ],
  admin: [
    { path: 'curriculum', name: 'کتاب‌ها و درس‌ها', view: () => <CurriculumPage /> },
    { path: 'users', name: 'کاربران', view: (u) => <UsersPage me={u} /> },
  ],
};

export function App() {
  const [session, update] = useState(getSession);
  const hash = useHash();
  useEffect(() => onSession(update), []);

  if (!session) return DEMO ? <DemoEntry /> : <SignIn mode={hash} />;
  const { user } = session;
  const pages = PAGES[user.role];
  const [path, ...rest] = hash.split('/');
  const page = pages.find((p) => p.path === path) ?? pages[0];
  const account = path === 'account';

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>رفتن به محتوا</a>
      <header className="top">
        <a className="brand" href={`#/${pages[0].path}`}>کاپیتان</a>
        <nav aria-label="بخش‌ها">
          {pages.map((p) => (
            <a key={p.path} href={`#/${p.path}`} aria-current={!account && p === page ? 'page' : undefined}>{p.name}</a>
          ))}
        </nav>
        <a className="me" href="#/account" aria-current={account ? 'page' : undefined}>
          <span>{user.name}</span>
          <small>{ROLE_NAMES[user.role]}</small>
        </a>
      </header>
      {DEMO && (
        <p className="demo-bar">
          این نسخه‌ی نمایشی است و همه‌چیز فقط در مرورگر خودت ذخیره می‌شود.
          <button className="link" onClick={() => { setSession(null); window.location.hash = ''; }}>عوض کردن نقش</button>
        </p>
      )}
      <main id="main" tabIndex={-1}>{account ? <Account user={user} /> : page.view(user, rest.join('/'))}</main>
    </div>
  );
}
