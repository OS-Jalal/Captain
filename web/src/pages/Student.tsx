import {useState} from 'react'
import {elapsed, week, today, shift} from '@captain/shared'
import {call, range, useQuery, useDraft, type Row, type Page} from '../api'
import {Action, Bubble, daysOf, Form, Num, Loading, duration, useTime, Ring} from '../ui'
import {fa, minutes, longDay, shortDate} from '../format'

function Timer({timer, planned, end}:{timer:Row, planned:number, end:()=>void}) {
  const now = useTime(), ms = elapsed(timer.ms, timer.since, now)
  return <>
    <div className="ring">
      <Ring minutes={planned} ms={ms}/>
      <div><bdi>{duration(ms)}</bdi><small>{planned?'از ' + minutes(planned):'زمان مطالعه'}</small></div>
    </div>
    <div className="line timer">
      <Action run={() => call('/timer/' + (timer.since?'pause':'resume'), {})}>{timer.since?'مکث':'ادامه'}</Action>
      <Action primary run={async() => {
        await call('/timer/finish', {});
        end()
      }}>پایان و ثبت نتیجه</Action>
      <Action run={async() => {if (confirm('زمان این مطالعه پاک بشه؟')) await call('/timer/discard', {})}}>لغو</Action>
    </div>
  </>
}

function Journey({done, total}:{done:number, total:number}) {
  const at = total?done / total * 100:0
  return <section className="card journey">
    <div className="line">
      <h2>سفر امروز</h2>
      <small>{total && done === total?'به مقصد رسیدی':'هر کار تموم‌شده کشتی رو جلو می‌بره'}</small>
    </div>
    <div className="sea" aria-hidden>
      <span className="wake" style={{width: at + '%'}}/>
      <svg viewBox="0 0 56 50" style={{insetInlineStart: at + '%'}}>
        <path d="M28 2V34H6z" fill="var(--rose)"/><path d="M31 10V34H48z" fill="var(--warm)"/><path d="M2 38H54L45 49H12z" fill="var(--peri)"/>
      </svg>
    </div>
  </section>
}

function Task({t, page, open, toggle}:{t:Row, page:Page, open:boolean, toggle:()=>void}) {
  const {me, home, items} = page
  const path = '/students/' + me._id + '/tasks/' + t._id + '/result'
  const [pending, set] = useState<boolean>(), [v, edit, clear] = useDraft<Row>(me._id, t._id, {})
  const done = pending ?? t.done, running = home.timer?.task === t._id
  const item = items.find(i => i._id === t.lesson)
  const book = items.find(i => i._id === items.find(i => i._id === item?.parent)?.parent)
  const start = async() => {
    await call('/timer/start', {task: t._id})
    if (page.route === 'week') location.hash = 'home'
  }
  return <article aria-label={item?.title}>
    <div className="task">
      <Action
        label={(done?'برگرداندن ':'انجام شد ') + item?.title}
        run={async() => {
          set(!done)
          try {await call(path, {done: !done, correct: t.correct, wrong: t.wrong}, 'PUT')}finally {set(undefined)}
        }}>
        <Bubble full={done} partial={running}/>
      </Action>
      <button aria-expanded={open} onClick={toggle}>
        <span>{item?.title}<small>{book?.title}{running?' · در حال مطالعه':done?' · انجام شد':''}</small></span>
        <small>{minutes(t.minutes)}{t.questionCount?' · ' + fa(t.questionCount) + ' تست':''}</small>
      </button>
    </div>
    {open && <section className="detail">
      <p>{t.note || 'یادداشتی نداری.'}</p>
      <div className="line">
        {!home.timer && <Action run={start}>شروع مطالعه</Action>}
        <a href={'#chat/' + t._id}>از مشاور بپرس</a>
        {t.test && <a href={'#tests/' + t.test}>باز کردن آزمون</a>}
      </div>
      <Form save={async() => {
          await call(path, {done: true, correct: +(v.correct ?? t.correct), wrong: +(v.wrong ?? t.wrong)}, 'PUT');
          clear();
          toggle()
        }}>
        <div className="line">
          {['correct', 'wrong'].map((k, i) => <Num key={k} title={i?'غلط':'درست'} name={k} value={v[k] ?? t[k]} set={n => edit({...v, [k]: n})}/>)}
          <button className="primary">ثبت نتیجه</button>
        </div>
      </Form>
    </section>}
  </article>
}

export default function Student(page:Page) {
  const {home, me, route} = page, {tasks, overdue, timer, tests, date} = home
  const [from, set] = useState(week(today())), [opened, open] = useState('')
  const weekly = route === 'week', to = shift(from, 6)
  const list = useQuery<Row[]>(weekly?'/students/' + me._id + '/tasks' + range(from, to):'')
  const all:Row[] = [...tasks, ...overdue], next = all.find(t => !t.done)
  const task = (t:Row) => <Task key={t._id} t={t} page={page} open={opened === t._id} toggle={() => open(opened === t._id?'':t._id)}/>
  if (weekly) return <>
    <div className="weekbar">
      <button onClick={() => set(shift(from, -7))}>هفتهٔ قبل</button>
      <strong>{shortDate(from)} تا {shortDate(to)}</strong>
      <button onClick={() => set(shift(from, 7))}>هفتهٔ بعد</button>
    </div>
    {!list?<Loading/>:daysOf(from).map(d => {
      const rows = list.filter(t => t.date === d)
      const selected = rows.find(t => t._id === opened)
      return <section className={'day ' + (d === date?'current':'')} key={d}>
        <h3>
          {longDay(d)}
          <small>{minutes(rows.reduce((n, t) => n + t.minutes, 0))} · {fa(rows.filter(t => t.done).length)} انجام شد</small>
        </h3>
        <div>
          {rows.length?<div className="sheetCells" role="group" aria-label={longDay(d)}>
            {rows.map(t => {
              const title = page.items.find(i => i._id === t.lesson)?.title
              const running = timer?.task === t._id
              return <button
                key={t._id}
                title={title}
                aria-expanded={opened === t._id}
                aria-label={title + '، ' + (t.done?'انجام شد':running?'در حال مطالعه':'ناتمام')}
                onClick={() => open(opened === t._id?'':t._id)}>
                <Bubble full={t.done} partial={running}/>
                <span>{title}</span>
              </button>
            })}
          </div>:<a href="#chat">برنامه‌ای نداری · گفتگو با مشاور</a>}
          {selected && task(selected)}
        </div>
      </section>
    })}
  </>
  const current = all.find(t => t._id === timer?.task)
  const title = (t:Row) => page.items.find(i => i._id === t.lesson)?.title
  const finished = tasks.filter((t:Row) => t.done).length
  return <>
    <div className="greet">
      <h2>{longDay(date)}</h2>
      <div className="line">
        {!!home.streak && <span className="chip">{fa(home.streak)} روز پیاپی</span>}
        <strong>{fa(finished)} از {fa(tasks.length)} انجام شده</strong>
      </div>
    </div>
    <div className="today">
      <section className="card dock" aria-label="زمان‌سنج">
        {timer?<>
          <strong>{current && title(current)}</strong>
          <Timer
            timer={timer}
            planned={current?.minutes ?? 0}
            end={() => {
              open(timer.task);
              requestAnimationFrame(() => document.querySelector('.detail')?.scrollIntoView({block: 'center'}))
            }}/>
        </>:next?<>
          <strong>قدم بعدی</strong>
          <div className="ring">
            <Ring minutes={next.minutes} ms={0}/>
            <div><bdi>{fa(next.minutes)}</bdi><small>دقیقه</small></div>
          </div>
          <Action primary run={async() => {
            await call('/timer/start', {task: next._id});
            open(next._id)
          }}>شروع مطالعه · {title(next)}
          </Action>
        </>:<>
          <strong>کاری برای الان نمونده</strong>
          <a className="primary" href="#week">برنامهٔ هفته رو ببین</a>
        </>}
      </section>
      <section>
        {tasks.map(task)}
        {!tasks.length && <p>هنوز برنامه نداری. <a href="#chat">به مشاور پیام بده</a></p>}
        {!!overdue.length && <><h2>از روزهای قبل</h2>{overdue.map(task)}</>}
        <h2>آزمون‌های باز</h2>
        {tests.map((t:Row) => <a className="row" key={t._id} href={'#tests/' + t._id}>
          {t.title}
          <small>{t.startedAt?'ادامهٔ آزمون':fa(t.questionCount) + ' سؤال'}</small>
        </a>)}
        {!tests.length && <a href="#tests">نتایج قبلی رو ببین</a>}
        <h2>گفتگو با مشاور</h2>
        <a className="row" href="#chat">{home.unread?fa(home.unread) + ' پیام تازه':'فرستادن پیام'}</a>
      </section>
      <Journey done={finished} total={tasks.length}/>
    </div>
  </>
}
