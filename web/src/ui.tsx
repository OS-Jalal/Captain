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
