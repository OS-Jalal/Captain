import {useEffect, useState, type ReactNode} from 'react'
import {describe, report, type Row} from './api'
import {fa, toNumber, longDay} from './format'
import {shift, today, week} from '@captain/shared'

export function Action({
  run,
  children,
  primary=false,
  label,
  disabled=false}:{run:()=>Promise<any>, children:ReactNode, primary?:boolean, label?:string, disabled?:boolean
}) {
  const [busy, set] = useState(false)
  return <button
    type="button"
    aria-label={label}
    disabled={disabled || busy}
    className={primary?'primary':''}
    onClick={async() => {
      set(true);
      try {await run()}catch(e) {report(e)}finally {set(false)}
    }}>
    {busy?<Loading/>:children}
  </button>
}

export function Form({save, children}:{save:(v:Row, f:HTMLFormElement)=>Promise<any>, children:ReactNode}) {
  const [busy, set] = useState(false), [error, show] = useState('')
  return <form
    noValidate
    onSubmit={async e => {
      e.preventDefault()
      const f = e.currentTarget
      if (busy) return
      f.querySelectorAll('.error').forEach(x => x.remove())
      show('');
      set(true)
      try {await save(Object.fromEntries(new FormData(f)), f)}
 catch(e:any) {
        const fields = Array.isArray(e.fields)?e.fields:[{field: ({
          PASSWORD_WRONG: 'current',
          PASSWORD_USERNAME: 'password',
          USERNAME_TAKEN: 'username',
          COUNT: 'wrong',
          NOT_FOUND: 'code'
        } as Row)[e.code]}]
        let first:HTMLElement|undefined
        for (const field of new Set<string>(fields.map((issue:Row) => issue.field))) {
          if (!field) continue
          const el = f.elements.namedItem(field)
          if (el instanceof  HTMLElement) {
            first ??= el
            const msg = document.createElement('small');
            msg.className = 'error'
            msg.textContent = e.code === 'INVALID'?({
              password: 'حداقل ۸ نویسه با حروف بزرگ و کوچک انگلیسی و عدد',
              username: '۳ تا ۳۰ حرف انگلیسی، عدد، نقطه یا زیرخط',
              minutes: 'زمان مثبت وارد کن'
            } as Row)[field] || 'این قسمت رو کامل و درست وارد کن.':describe(e)
            msg.setAttribute('role', 'alert');
            el.after(msg)
          }
        }
        if (!first) show(describe(e))
        requestAnimationFrame(() => (first || f.querySelector('input,textarea,select') as HTMLElement)?.focus())
      }finally {set(false)}
    }}>
    <fieldset disabled={busy}>{children}{error && <p role="alert">{error}</p>}</fieldset>
  </form>
}

export function Bubble({full=false, partial=false}:{full?:boolean, partial?:boolean}) {
  return <i aria-hidden className={'bubble ' + (full?'full':partial?'partial':'')}/>
}

export const Loading = () => <span role="status" aria-label="در حال دریافت" className="loading"><Bubble full/></span>

export const daysOf = (date=week(today())) => Array.from({length: 7}, (_, i) => shift(date, i))

export function Strip({tasks, timer}:{tasks:Row[], timer?:Row}) {
  return <span className="strip" aria-label="برنامهٔ این هفته">
    {daysOf().map((d, i) => <span key={d} title={longDay(d)} className={d === today()?'current':''}>
      {'شیدسچپج'[i]}
      <span>{tasks.filter(t => t.date === d).map(t => <Bubble key={t._id} full={t.done} partial={timer?.task === t._id}/>)}</span>
    </span>)}
  </span>
}

export function Num({title, name, value, set}:{title:string, name:string, value:number|string, set:(n:number|string)=>void}) {
  return <label>
    {title}
    <input inputMode="numeric" name={name} value={value === ''?'':fa(+value)} onChange={e => set(e.target.value?toNumber(e.target.value):'')}/>
  </label>
}

export function useTime() {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t)
  }, [])
  return now
}

export function duration(ms:number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => fa(n).padStart(2, '۰')).join(':')
}

export function Copy({text}:{text:string}) {
  const [done, set] = useState(false)
  return <span>
    <bdi>{text}</bdi>
    <Action run={async() => {
      await navigator.clipboard.writeText(text);
      set(true)
    }}>{done?'کپی شد':'کپی'}</Action>
  </span>
}

export function Lesson({items, student, recent, value, set}:{items:Row[], student:Row, recent:Row[], value:string, set:(v:string)=>void}) {
  const [q, search] = useState(''), [all, toggle] = useState(false)
  const byId = Object.fromEntries(items.map(i => [i._id, i]))
  const list = items.filter(i => i.level === 'lesson').map(i => {
    const path = [i]
    while (byId[path.at(-1)!.parent]) path.push(byId[path.at(-1)!.parent])
    const title = path.slice(0, 3).reverse().map(x => x.title).join(' · ')
    const match = (!student.gradeNumber || +path[3]?.title === student.gradeNumber) && (!student.major || path[4]?.title.includes(({Mathematics: 'ریاضی', Experimental: 'تجربی', Humanities: 'انسانی'} as Row)[student.major]))
    return {
      ...i,
      _id: i._id,
      title,
      show: !path.some(x => x.archived) && (all || match) && title.includes(q),
      rank: recent.findLastIndex(t => t.lesson === i._id)
    }
  }).sort((a, b) => b.rank - a.rank)
  return <>
    <label>جست‌وجوی درس<input type="search" value={q} onChange={e => search(e.target.value)}/></label>
    <label className="line">
      <input type="checkbox" checked={all} onChange={() => toggle(!all)}/>همهٔ پایه‌ها و رشته‌ها
    </label>
    <label>درس
      <select name="lesson" value={value || ''} onChange={e => set(e.target.value)}>
        <option value="">انتخاب درس</option>
        {list.filter(i => i.show || i._id === value).map(i => <option key={i._id} value={i._id}>{i.title}</option>)}
      </select>
    </label>
  </>
}

const icons:Row = {
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  week: 'M4 6h16v14H4zM4 10h16M9 3v5M15 3v5',
  tests: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  progress: 'M4 20V11M10 20V5M16 20v-7M22 20H2',
  chat: 'M4 5h16v11H9l-5 4z',
  account: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  overview: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 11a3 3 0 100-6M17 14c3 0 4 3 4 6',
  plan: 'M5 4h14v17H5zM8 9l2 2 4-4M8 16h8',
  users: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M18 8v6M15 11h6',
  curriculum: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
  audit: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z'
}

export const Icon = ({name}:{name:string}) => <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>

export const Logo = () => <svg aria-hidden viewBox="0 0 32 32">
  <path d="M17 2v18H5z" fill="var(--rose)"/><path d="M19 8v12h9z" fill="var(--warm)"/><path d="M2 23h28l-5 7H7z" fill="var(--accent)"/>
</svg>

/** One answer bubble per minute of the task (at most sixty), filled as study time passes. */
export function Ring({minutes, ms}:{minutes:number, ms:number}) {
  const count = Math.max(12, Math.min(60, minutes || 45))
  const filled = minutes ? Math.floor(Math.min(1, ms / (minutes * 60000)) * count) : 0
  return <svg viewBox="0 0 360 360" role="img" aria-label="پیشرفت زمان مطالعه">
    {Array.from({length: count}, (_, i) => {
      const turn = i / count * 360, r = turn * Math.PI / 180
      const x = 180 + 164 * Math.sin(r), y = 180 - 164 * Math.cos(r)
      return <ellipse key={i} className={i < filled?'on':''} cx={x} cy={y} rx={count > 45?7:10} ry="6" transform={`rotate(${turn} ${x} ${y})`}/>
    })}
  </svg>
}

/** Pick several of the advisor's other students and send them something. */
export function Share({title, action, p, send}:{title:string, action:string, p:{home:any, student:Row}, send:(students:string[])=>Promise<string>}) {
  const [picked, pick] = useState<string[]>([]), [message, show] = useState('')
  const others:Row[] = p.home.students.map((s:Row) => s.student).filter((u:Row) => u._id !== p.student._id)
  if (!others.length) return null
  return <details className="share card">
    <summary>{title}</summary>
    <fieldset aria-label="دانش‌آموزهای گیرنده">
      {others.map(u => <label key={u._id} className="line">
        <input type="checkbox" checked={picked.includes(u._id)} onChange={e => {
          show('')
          pick(e.target.checked?[...picked, u._id]:picked.filter(x => x !== u._id))
        }}/>{u.name}
      </label>)}
    </fieldset>
    <Action primary disabled={!picked.length} run={async() => {
      show(await send(picked))
      pick([])
    }}>{action}</Action>
    <p role="status">{message}</p>
  </details>
}
