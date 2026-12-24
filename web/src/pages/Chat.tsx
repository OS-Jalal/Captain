import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, explain, listen } from '../api';
import { clock, shortDate } from '../format';
import type { Chat, Message, User } from '../types';
import { Alert, Empty, Loaded, useAction, useLoad } from '../ui';

export function ChatPage({ user, openId }: { user: User; openId?: string }) {
  if (user.role === 'student') return <Opened user={user} />;
  return openId ? <Opened key={openId} user={user} studentId={openId} /> : <ChatList />;
}

function ChatList() {
  const chats = useLoad<Chat[]>('/chats');
  useEffect(() => listen(() => void chats.reload()), [chats.reload]);
  return (
    <>
      <h1>گفتگو</h1>
      <Loaded from={chats}>
        {(list) =>
          list.length ? (
            <ul className="lines">
              {list.map((c) => (
                <li key={c.id}>
                  <a href={`#/chat/${c.student.id}`}>
                    <span>
                      <strong>{c.student.name}</strong>
                      <small className="clip">{c.lastMessage?.message ?? 'هنوز پیامی نیست'}</small>
                    </span>
                    {c.lastMessage && <em>{shortDate(c.lastMessage.timestamp)}</em>}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="هنوز گفتگویی نداری">از صفحه‌ی هر دانش‌آموز می‌توانی به او پیام بدهی.</Empty>
          )
        }
      </Loaded>
    </>
  );
}

function Opened({ user, studentId }: { user: User; studentId?: string }) {
  const [chat, setChat] = useState<Chat>();
  const [error, setError] = useState('');
  useEffect(() => {
    api<Chat>('POST', '/chats', studentId ? { studentId } : {}).then(setChat, (e) => setError(explain(e)));
  }, [studentId]);
  if (error) return <Alert>{error}</Alert>;
  if (!chat) return <p className="loading" role="status">در حال آماده‌سازی…</p>;
  return (
    <>
      {studentId && <a className="back" href="#/chat">همه‌ی گفتگوها</a>}
      <h1>{studentId ? chat.student.name : `گفتگو با ${chat.consultant.name}`}</h1>
      <Thread user={user} chatId={chat.id} />
    </>
  );
}

const PAGE = 50;

function Thread({ user, chatId }: { user: User; chatId: string }) {
  const [messages, setMessages] = useState<Message[]>();
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const end = useRef<HTMLDivElement>(null);
  const add = useCallback((m: Message) => {
    if (m.chatId === chatId) setMessages((list = []) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
  }, [chatId]);

  useEffect(() => {
    void run(async () => {
      const list = await api<Message[]>('GET', `/chats/${chatId}/messages`);
      setMore(list.length === PAGE);
      setMessages((live = []) => [...list, ...live.filter((m) => !list.some((x) => x.id === m.id))]);
    });
    return listen(add);
  }, [chatId, add]);

  const last = messages?.at(-1)?.id;
  useEffect(() => {
    // braces matter: newer browsers return a promise here, which React would take for a cleanup function
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [last]);

  const older = () =>
    run(async () => {
      const list = await api<Message[]>('GET', `/chats/${chatId}/messages?before=${messages![0].id}`);
      setMore(list.length === PAGE);
      setMessages([...list, ...messages!]);
    });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    void run(async () => {
      add(await api<Message>('POST', '/chats/message', { chatId, message: text }));
      setText('');
    });
  };
  return (
    <div className="thread">
      <div className="messages" role="log" aria-label="پیام‌ها" tabIndex={0}>
        {more && <button className="link" disabled={busy} onClick={older}>پیام‌های قبلی</button>}
        {messages?.length === 0 && <p className="none">اولین پیام را تو بنویس.</p>}
        {messages?.map((m, i) => {
          const day = shortDate(m.timestamp);
          return (
            <div key={m.id}>
              {(i === 0 || shortDate(messages[i - 1].timestamp) !== day) && <p className="day">{day}</p>}
              <div className={m.senderId === user.id ? 'message mine' : 'message'}>
                <p>{m.message}</p>
                <time dateTime={m.timestamp}>{clock(m.timestamp)}</time>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <Alert>{error}</Alert>
      <form onSubmit={send}>
        <input aria-label="متن پیام" placeholder="پیامت را بنویس" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={busy || !text.trim()}>بفرست</button>
      </form>
    </div>
  );
}
