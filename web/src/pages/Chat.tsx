import {shift, today} from '@captain/shared'
import {useEffect, useRef, useState} from 'react'
import {call, range, report, uid, useDraft, useQuery, type Page, type Row} from '../api'
import {Form, Loading} from '../ui'
import {clock, shortDate, fa} from '../format'

export default function Chat(p:Page) {
  const {student, me, arg} = p
  const chats = useQuery<Row[]>('/chats')
  const id = me.role === 'student' && arg === 'old'?p.extra:student.chat
  const root = '/chats/' + id, path = root + '/messages'
  const list = useQuery<Row[]>(path), [prev, set] = useState<Row[]>([])
  const [draft, edit, clear] = useDraft<Row>(me._id, path + (arg || ''), {text: '', clientId: uid()})
  const tasks = useQuery<Row[]>('/students/' + student._id + '/tasks' + range(shift(today(), -54), shift(today(), 7)))
  const context = (ref:string) => {
    const t = tasks?.find(t => t._id === ref)
    return t?p.items.find(i => i._id === t.lesson)?.title + ' · ' + shortDate(t.date):'برنامه'
  }
  const end = useRef<HTMLDivElement>(null)
  const messages = [...new Map([...prev, ...list || []].map(m => [m._id, m])).values()].sort((a, b) => a.position - b.position)
  const n = list?.at(-1)?.position
  useEffect(() => {
    if (n) {
      end.current?.scrollIntoView({block: 'nearest'});
      call(root + '/read', {position: n}).catch(report)
    }
  }, [n])
  if (!list) return <Loading/>
  return <section className="narrow">
    {me.role === 'student' && chats?.filter(c => c._id !== student.chat).map((c, i) => <a key={c._id} href={'#chat/old/' + c._id}>گفتگوی قبلی {fa(i + 1)} </a>)}
    {messages[0]?.position > 1 && <button onClick={async() => {
        try {set([...(await call(path + '?before=' + messages[0].position)), ...messages])}catch(e) {report(e)}
      }}>پیام‌های قبلی
    </button>}
    {!messages.length && <p>با یک سلام شروع کن.</p>}
    {messages.map(m => <div key={m._id} className={'message ' + (m.sender === me._id?'mine':'')}>
      {m.task && <strong>دربارهٔ {context(m.task)}</strong>}
      {m.text}
      <small>{shortDate(m.at)} · {clock(m.at)}</small>
    </div>)}
    <div ref={end}/>
    {id === student.chat?<Form save={async() => {
        await call(path, {...draft, ...arg && {task: arg}});
        clear()
      }}>
      <label>
        {arg?'پرسش دربارهٔ این کار · ' + context(arg):'پیام'}
        <textarea name="text" value={draft.text} onChange={e => edit({text: e.target.value, clientId: uid()})}/>
      </label>
      <button className="primary">ارسال پیام</button>
    </Form>:<a href="#chat">گفتگوی فعلی</a>}
  </section>
}
