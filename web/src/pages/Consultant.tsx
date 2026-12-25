import {useState} from 'react'
import {week, today, shift} from '@captain/shared'
import {call, range, useQuery, useDraft, uid, type Page, type Row} from '../api'
import {Action, Bubble, Copy, Form, Lesson, Num, Strip, Loading, Share, daysOf} from '../ui'
import {fa, minutes, percent, longDay, shortDate} from '../format'
const reason:Row = {overdue: 'کار عقب‌افتاده', inactive: 'سه روزه نیومده', falling: 'افت نمره'}

function Summary({s}:{s:Row}) {
  const u = s.student
  const root = '#s/' + u._id + '/'
  return <div className="summary">
    <div><a href={root + 'plan'}>{u.name}</a><small>{s.reasons.map((r:string) => reason[r]).join('، ')}</small></div>
    <Strip tasks={s.week}/>
    <span>{minutes(s.studyMinutes)}<small>{s.latest?'آخرین نمره ' + percent(s.latest.plain):'بدون نمره'}</small></span>
    <div className="line"><a href={root + 'plan'}>برنامه</a><a href={root + 'chat'}>پیام {!!s.unread && fa(s.unread)}</a></div>
  </div>
}

function Overview({home, me}:Page) {
  const [q, set] = useState(''), [sort, choose] = useState('studyMinutes')
  const list = home.students.filter((s:Row) => s.student.name.includes(q)).sort((a:Row, b:Row) => sort === 'name'?a.student.name.localeCompare(b.student.name, 'fa'):b[sort] - a[sort])
  return <>
    <div className="line">کد مشاور <Copy text={me.code}/></div>
    {home.pending.map((u:Row) => <div className="row current" key={u._id}>درخواست {u.name}
      <Action primary run={() => call('/requests/' + u._id, {accept: true})}>پذیرش</Action>
      <Action run={() => call('/requests/' + u._id, {accept: false})}>رد درخواست</Action>
    </div>)}
    <div className="line">
      <label>جست‌وجو<input type="search" value={q} onChange={e => set(e.target.value)}/></label>
      <label>مرتب‌سازی
        <select value={sort} onChange={e => choose(e.target.value)}>
          <option value="studyMinutes">زمان مطالعه</option>
          <option value="name">نام</option>
          <option value="unread">پیام تازه</option>
        </select>
      </label>
    </div>
    {[true, false].map(flag => {
      const group = list.filter((s:Row) => !!s.reasons.length === flag)
      return group.length?<section key={String(flag)}>
        <h2>{flag?'نیاز به پیگیری':'برنامهٔ این هفته'}</h2>
        {group.map((s:Row) => <Summary key={s.student._id} s={s}/>)}
      </section>:null
    })}
    {!list.length && <p>{q?'اسم کوتاه‌تری بنویس.':'کدت رو به دانش‌آموزها بده تا درخواست بفرستن.'}</p>}
  </>
}

function Editor({p, t, rows, path, close}:{p:Page, t:Row, rows:Row[], path:string, close:()=>void}) {
  const tests = useQuery<Row[]>(path.replace('/tasks', '/tests'))
  const [v, set, clear] = useDraft<Row>(p.me._id, path + (t._id || t.date) + (p.arg || ''), t)
  const recent = useQuery<Row[]>(path + range(shift(today(), -60), today()))
  const change = (x:Row) => set({...v, ...x})
  return <Form
    save={async() => {
      const {date, lesson, note, subtopic, test} = v
      await call(path + (t._id?'/' + t._id:''), {
        date,
        lesson,
        note,
        subtopic: subtopic || null,
        test: test || null,
        order: v.order,
        minutes: +v.minutes,
        questionCount: +v.questionCount
      }, t._id?'PATCH':'POST')
      clear();
      close()
    }}>
    <label>روز
      <select autoFocus name="date" value={v.date} onChange={e => change({date: e.target.value})}>
        {daysOf(week(t.date)).map(d => <option key={d} value={d}>{longDay(d)}</option>)}
      </select>
    </label>
    <Lesson items={p.items} student={p.student} recent={recent || rows} value={v.lesson} set={lesson => change({lesson, subtopic: null})}/>
    <label>ریزموضوع
      <select value={v.subtopic || ''} onChange={e => change({subtopic: e.target.value})}>
        <option value="">بدون ریزموضوع</option>
        {p.items.filter(i => i.parent === v.lesson && !i.archived).map(i => <option key={i._id} value={i._id}>{i.title}</option>)}
      </select>
    </label>
    <div className="line">
      {['minutes', 'questionCount'].map((k, i) => <Num key={k} name={k} title={i?'تعداد تست':'دقیقه'} value={v[k]} set={x => change({[k]: x})}/>)}
    </div>
    <label>یادداشت<textarea value={v.note || ''} onChange={e => change({note: e.target.value})}/></label>
    <label>آزمون مرتبط
      <select value={v.test || ''} onChange={e => change({test: e.target.value})}>
        <option value="">بدون آزمون</option>
        {tests?.filter(t => t.state !== 'draft').map(t => <option key={t._id} value={t._id}>{t.title}</option>)}
      </select>
    </label>
    <button className="primary">ذخیرهٔ برنامه</button>
    <button type="button" onClick={() => {
      clear();
      close()
    }}>لغو</button>
  </Form>
}

export default function Consultant(p:Page) {
  const [from, set] = useState(week(today())), [edit, open] = useState(p.arg?today():'')
  const path = '/students/' + p.student._id + '/tasks', to = shift(from, 6)
  const rows = useQuery<Row[]>(p.route === 'plan'?path + range(from, to):'')
  const [copy, setCopy] = useState(uid)
  const [day, select] = useState(today())
  const choose = (date:string) => {
    open('');
    select(date)
  }
  if (p.route === 'overview') return <Overview {...p}/>
  const move = (n:number) => {
    set(shift(from, n));
    choose(shift(day, n));
    setCopy(uid())
  }
  return <>
    <div className="line">
      <button onClick={() => move(-7)}>هفتهٔ قبل</button>
      {shortDate(from)} تا {shortDate(to)}
      <button onClick={() => move(7)}>هفتهٔ بعد</button>
      <Action
        run={async() => {
          if (confirm('کارهای هفتهٔ قبل به این هفته اضافه بشن؟')) {
            await call(path + '/copy-week', {from: shift(from, -7), to: from, key: copy});
            setCopy(uid())
          }
        }}>کپی هفتهٔ قبل
      </Action>
    </div>
    {!rows?<Loading/>:<div className="planner">
      <section aria-label="روزهای هفته" className="picker">
        {daysOf(from).map((d, i) => {
          const list = rows.filter(t => t.date === d)
          return <button key={d} aria-label={longDay(d)} aria-pressed={day === d} onClick={() => choose(d)}>
            <span>{longDay(d)}<small>{minutes(list.reduce((n, t) => n + t.minutes, 0))}</small></span>
            <b>{'شیدسچپج'[i]}<br/>{shortDate(d).split(' ')[0]}</b>
            <span>{list.map(t => <Bubble key={t._id} full={t.done}/>)}</span>
          </button>
        })}
      </section>
      {[day].map(d => {
        const tasks = rows.filter(t => t.date === d), order = (tasks.at(-1)?.order ?? 0) + 10
        return <section key={d} aria-label={longDay(d)}>
          <div className="row">
            <h3>{longDay(d)}<small>{minutes(tasks.reduce((n, t) => n + t.minutes, 0))}</small></h3>
            {edit !== d && <button className="primary" onClick={() => open(d)}>افزودن کار</button>}
          </div>
          {edit === d && <Editor
            t={{date: d, order, lesson: p.arg || '', minutes: 45, questionCount: 10, note: p.arg?'مرور':''}}
            rows={rows}
            path={path}
            p={p}
            close={() => open('')}/>}
          {tasks.map((t, i) => {
            const url = path + '/' + t._id
            return <article key={t._id} aria-label={p.items.find(x => x._id === t.lesson)?.title}>
              {edit === t._id?<Editor t={t} p={p} rows={rows} path={path} close={() => open('')}/>:<>
                <button onClick={() => open(t._id)}><Bubble full={t.done}/>{p.items.find(x => x._id === t.lesson)?.title}</button>
                <small>{minutes(t.minutes)} · {fa(t.questionCount)} تست</small>
                <p>{t.note}</p>
                {t.recorded && <strong>{t.done?'انجام شد':'ناتمام'} · {fa(t.correct)} درست و {fa(t.wrong)} غلط</strong>}
                <div className="tools">
                  <button onClick={() => open(t._id)}>ویرایش</button>
                  <Action
                    disabled={!i}
                    run={async() => {
                      const sorted = tasks.slice();
                      sorted.splice(i, 1);
                      sorted.splice(i - 1, 0, t)
                      for (const [j, row] of sorted.entries()) if (row.order !== j * 10) await call(path + '/' + row._id, {order: j * 10}, 'PATCH')
                    }}>بالاتر
                  </Action>
                  <Action run={() => call(url + '/duplicate', {date: d, order})}>تکرار</Action>
                  <Action
                    run={async() => {
                      if (confirm(t.recorded?'نتیجهٔ ثبت‌شده هم پاک می‌شه. حذف بشه؟':'این کار حذف بشه؟')) await call(url + (t.recorded?'?force=true':''), undefined, 'DELETE')
                    }}>حذف
                  </Action>
                </div>
              </>}
            </article>
          })}
        </section>
      })}
    </div>}
    {!!rows?.length && <Share
      title="فرستادن برنامهٔ این هفته برای بقیه"
      action="فرستادن برنامه"
      p={p}
      send={async students => {
        const r = await call('/share/week', {student: p.student._id, from, students, key: uid()})
        return fa(r.tasks) + ' کار برای ' + fa(r.students) + ' دانش‌آموز اضافه شد'
      }}/>}
  </>
}
