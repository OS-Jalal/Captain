import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { ROLE_NAMES, fa, toNumber } from '../format';
import type { Curriculum, User } from '../types';
import { Alert, Empty, Loaded, useAction, useLoad } from '../ui';

const LEVELS = [
  { key: 'categories', one: 'رشته', label: 'name' },
  { key: 'grades', one: 'پایه', label: 'number', parent: 'categoryId' },
  { key: 'books', one: 'کتاب', label: 'title', parent: 'gradeId' },
  { key: 'chapters', one: 'فصل', label: 'title', parent: 'bookId' },
  { key: 'lessons', one: 'درس', label: 'title', parent: 'chapterId' },
  { key: 'subtopics', one: 'ریزمبحث', label: 'title', parent: 'lessonId' },
] as const;
type Item = { id: string } & Record<string, string | number>;

const itemsAt = (data: Curriculum, depth: number, parentId?: string) => {
  const { key, ...level } = LEVELS[depth];
  const all = data[key] as unknown as Item[];
  return 'parent' in level ? all.filter((x) => x[level.parent] === parentId) : all;
};
const nameOf = (item: Item, depth: number) => (LEVELS[depth].label === 'number' ? fa(Number(item.number)) : String(item[LEVELS[depth].label]));

export function CurriculumPage() {
  const data = useLoad<Curriculum>('/curriculum');
  const [trail, setTrail] = useState<{ id: string; name: string }[]>([]);
  const depth = trail.length;
  const level = LEVELS[depth];
  const parentId = trail.at(-1)?.id;
  return (
    <>
      <h1>کتاب‌ها و درس‌ها</h1>
      <nav className="trail" aria-label="مسیر">
        <button className="link" disabled={!depth} onClick={() => setTrail([])}>همه‌ی رشته‌ها</button>
        {trail.map((t, i) => (
          <button key={t.id} className="link" disabled={i === depth - 1} onClick={() => setTrail(trail.slice(0, i + 1))}>{LEVELS[i].one}: {t.name}</button>
        ))}
      </nav>
      <Loaded from={data}>
        {(c) => {
          const items = itemsAt(c, depth, parentId);
          return (
            <>
              {items.length ? (
                <ul className="lines edit">
                  {items.map((item) => (
                    <Row key={item.id} depth={depth} item={item} childCount={depth < 5 ? itemsAt(c, depth + 1, item.id).length : undefined} onOpen={() => setTrail([...trail, { id: item.id, name: nameOf(item, depth) }])} onChange={data.reload} />
                  ))}
                </ul>
              ) : (
                <Empty title="این‌جا هنوز خالی است">اولین مورد را همین پایین اضافه کن.</Empty>
              )}
              <AddItem key={`${depth}-${parentId}`} depth={depth} parentId={parentId} onAdded={data.reload} />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

const valueFor = (depth: number, text: string) => ({ [LEVELS[depth].label]: LEVELS[depth].label === 'number' ? toNumber(text) : text });

function Row({ depth, item, childCount, onOpen, onChange }: { depth: number; item: Item; childCount?: number; onOpen: () => void; onChange: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const { busy, error, run } = useAction();
  const { key } = LEVELS[depth];
  const name = nameOf(item, depth);
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('name'));
    if (await run(async () => { await api('PUT', `/${key}/${item.id}`, valueFor(depth, text)); await onChange(); })) setEditing(false);
  };
  return (
    <li>
      {editing ? (
        <form className="inline" onSubmit={rename}>
          <input name="name" aria-label="نام تازه" defaultValue={name} required maxLength={160} autoFocus />
          <button className="btn small" disabled={busy}>ذخیره</button>
          <button type="button" className="link" onClick={() => setEditing(false)}>بی‌خیال</button>
        </form>
      ) : (
        <div className="item">
          {childCount === undefined ? (
            <strong>{name}</strong>
          ) : (
            <button className="open" onClick={onOpen}>
              <strong>{name}</strong>
              <small>{childCount ? `${fa(childCount)} ${LEVELS[depth + 1].one}` : 'خالی'}</small>
            </button>
          )}
          <button className="link" aria-label={`تغییر نام ${name}`} onClick={() => setEditing(true)}>تغییر نام</button>
          <button className="link" aria-label={`حذف ${name}`} disabled={busy} onClick={() => run(async () => { await api('DELETE', `/${key}/${item.id}`); await onChange(); })}>حذف</button>
        </div>
      )}
      <Alert>{error}</Alert>
    </li>
  );
}

function AddItem({ depth, parentId, onAdded }: { depth: number; parentId?: string; onAdded: () => Promise<void> }) {
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const level = LEVELS[depth];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parent = 'parent' in level ? { [level.parent]: parentId } : {};
    if (await run(async () => { await api('POST', `/${level.key}`, { ...valueFor(depth, text), ...parent }); await onAdded(); })) setText('');
  };
  return (
    <form className="inline" onSubmit={submit}>
      <input aria-label={`${level.one} تازه`} placeholder={level.label === 'number' ? 'پایه: ۱۰، ۱۱ یا ۱۲' : `نام ${level.one}`} value={text} required maxLength={160} onChange={(e) => setText(e.target.value)} />
      <button className="btn" disabled={busy}>افزودن {level.one}</button>
      <Alert>{error}</Alert>
    </form>
  );
}

export function UsersPage({ me }: { me: User }) {
  const users = useLoad<User[]>('/users');
  const { busy, error, run } = useAction();
  const toggle = (user: User) =>
    run(async () => {
      const next = await api<User>('PATCH', `/users/${user.id}`, { active: !user.active });
      users.setData(users.data!.map((u) => (u.id === next.id ? next : u)));
    });
  return (
    <>
      <h1>کاربران</h1>
      <p className="lead">کاربر غیرفعال نمی‌تواند وارد شود، ولی اطلاعاتش می‌ماند.</p>
      <Alert>{error}</Alert>
      <Loaded from={users}>
        {(list) => (
          <ul className="lines edit">
            {list.map((u) => (
              <li key={u.id}>
                <div className="item">
                  <span className={u.active ? undefined : 'off'}>
                    <strong>{u.name}</strong>
                    <small>{ROLE_NAMES[u.role]}، <bdi dir="ltr">{u.username}</bdi>{!u.active && '، غیرفعال'}</small>
                  </span>
                  {u.id !== me.id && <button className="link" disabled={busy} aria-label={`${u.active ? 'غیرفعال' : 'فعال'} کردن ${u.name}`} onClick={() => toggle(u)}>{u.active ? 'غیرفعال کن' : 'فعال کن'}</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </>
  );
}
