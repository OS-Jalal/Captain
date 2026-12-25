import {useState} from 'react'
import {roles, statuses, levels} from '@captain/shared'
import {call, useQuery, type Page, type Row} from '../api'
import {Form, Action, Copy, Loading} from '../ui'
import {fa, faDigits, minutes, ROLE_NAMES, shortDate, clock} from '../format'
const words:Row = {
  ...ROLE_NAMES,
  rename: 'تغییر نام',
  seed: 'راه‌اندازی اولیه',
  'admin.create': 'ساخت حساب مدیر',
  active: 'پذیرفته',
  declined: 'رد شده',
  pending: 'منتظر تأیید',
  true: 'غیرفعال',
  false: 'فعال',
  approve: 'تأیید مشاور',
  disable: 'غیرفعال کردن',
  enable: 'فعال کردن',
  reset: 'بازنشانی رمز',
  transfer: 'انتقال دانش‌آموز',
  create: 'افزودن درس',
  update: 'ویرایش درس',
  delete: 'حذف درس',
  register: 'ثبت‌نام',
  login: 'ورود',
  logout: 'خروج',
  'login.failed': 'ورود ناموفق',
  'password.failed': 'تغییر ناموفق رمز',
  'password.change': 'تغییر رمز',
  'logout.others': 'خروج از دستگاه‌های دیگر',
  'session.revoke': 'پایان نشست'
}

function Tree({items}:Page) {
  const [id, set] = useState('')
  const current = items.find(i => i._id === id)
  const usage = useQuery(id?'/curriculum/' + id + '/usage':'')
  const level = current?levels[levels.indexOf(current.level) + 1]:levels[0]
  return <section className="narrow">
    <button onClick={() => set('')}>همهٔ شاخه‌ها</button>
    {current && <>
      <button onClick={() => set(current.parent || '')}>یک سطح بالاتر</button>
      <h2>{faDigits(current.title)}</h2>
      {usage && <p>{fa(usage.children)} زیرشاخه، {fa(usage.tasks)} کار و {fa(usage.tests)} آزمون</p>}
      <Action run={() => call('/curriculum/' + id, {archived: !current.archived}, 'PATCH')}>
        {current.archived?'بازگردانی':'بایگانی'}
      </Action>
      <Form key={id} save={v => call('/curriculum/' + id, v, 'PATCH')}>
        <label>عنوان<input name="title" defaultValue={current.title}/></label>
        <button>تغییر عنوان</button>
      </Form>
    </>}
    {items.filter(i => (i.parent || '') === id).map(i => <button className="row" key={i._id} onClick={() => set(i._id)}>{faDigits(i.title)}{i.archived && ' · بایگانی'}</button>)}
    {level && <Form save={async(v, f) => {
        await call('/curriculum', {...v, level, parent: id || undefined});
        f.reset()
      }}>
      <label>عنوان تازه<input name="title"/></label>
      <button>افزودن شاخه</button>
    </Form>}
  </section>
}

export default function Admin(p:Page) {
  const [filters, set] = useState<Row>({}), [page, move] = useState(1), [pass, show] = useState(''), [selected, select] = useState<string[]>([])
  const audit = p.route === 'audit', users = p.route === 'users'
  const data = useQuery(users || audit?'/admin/' + p.route + '?' + new URLSearchParams({...filters, page: String(page)}):'')
  const stats = useQuery(users?'/admin/stats':'')
  const directory = useQuery<Row[]>(audit || selected.length?'admin-directory':'') || []
  const coaches = directory.filter(u=>u.status==='active' && !u.disabled && u.role==='consultant')
  const title = (id:string) => directory.find(u=>u._id===id)?.name || p.items.find(t=>t._id===id)?.title
  if (!users && !audit) return <Tree {...p}/>
  const filter = (k:string, v:string) => {
    move(1);
    const next = {...filters, [k]: v};
    if (!v) delete next[k];
    set(next)
  }
  return <>
    {users && <>
      {stats && <dl className="stats">
        {([['دانش‌آموز فعال', fa(stats.students)], ['مشاور فعال', fa(stats.consultants)], ['کار انجام‌شدهٔ هفته', fa(stats.done) + ' از ' + fa(stats.planned)], ['مطالعهٔ این هفته', minutes(stats.studyMinutes)]]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>}
      {p.home.users.map((u:Row) => <div key={u._id} className="row current">
        {u.name} · منتظر تأیید مشاور
        <Action primary run={() => call('/admin/users/' + u._id + '/approve', {})}>تأیید مشاور</Action>
      </div>)}
      <div className="line">
        <label>جست‌وجو<input type="search" onChange={e => filter('q', e.target.value.trim())}/></label>
        {Object.entries({role: roles, status: statuses, disabled: ['true', 'false']}).map(([k, arr], i) => <label key={k}>
          {['نقش', 'درخواست', 'دسترسی'][i]}
          <select onChange={e => filter(k, e.target.value)}>
            <option value="">همه</option>
            {arr.map(v => <option key={v} value={v}>{words[v]}</option>)}
          </select>
        </label>)}
      </div>
      {!!selected.length && <Form save={async v => {
          await call('/admin/transfer', {students: selected, ...v});
          select([])
        }}>
        <label>مشاور جدید
          <select name="consultant">{coaches.map((u:Row) => <option value={u._id} key={u._id}>{u.name}</option>)}</select>
        </label>
        <button>انتقال {fa(selected.length)} دانش‌آموز</button>
      </Form>}
      {pass && <div className="problem">رمز موقت فقط همین بار نمایش داده می‌شه
        <Copy text={pass}/>
        <button onClick={() => show('')}>بستن</button>
      </div>}
    </>}
    {!data?<Loading/>:audit?data.map((e:Row) => <div className="row" key={e._id}><span>{words[e.event] || 'تغییر حساب'}<small>{[title(e.actor),title(e.target)].filter(Boolean).join(' · ')}</small></span><span>{shortDate(e.at)} · {clock(e.at)}</span></div>):data.users.map((u:Row) => {
      const url = '/admin/users/' + u._id
      return <div key={u._id} className="row">
        <label className="line">
          {u.role === 'student' && <input
            type="checkbox"
            checked={selected.includes(u._id)}
            onChange={e => select(e.target.checked?[...selected, u._id]:selected.filter(s => s !== u._id))}/>}
          {u.name} · {words[u.role]} · {words[u.status]}
        </label>
        <div>
          <Action run={async() => {if (confirm('رمز قبلی باطل بشه؟')) show((await call(url + '/reset', {})).password)}}>بازنشانی رمز
          </Action>
          {p.me._id !== u._id && <Action run={() => call(url + '/disable', {disabled: !u.disabled})}>{u.disabled?'فعال کردن':'غیرفعال کردن'}</Action>}
        </div>
      </div>
    })}
    <button disabled={page === 1} onClick={() => move(page - 1)}>قبلی</button>
    {fa(page)}
    <button disabled={!data || (audit?data.length < 50:data.total <= page * 50)} onClick={() => move(page + 1)}>بعدی</button>
  </>
}
