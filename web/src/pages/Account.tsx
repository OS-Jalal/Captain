import {useState} from 'react'
import {demo, call, draftsClear, useQuery, type Page, type Row} from '../api'
import {Action, Form, Copy} from '../ui'
import {setTheme} from '../theme'
import {fa, MAJOR_NAMES, ROLE_NAMES, shortDate, clock, toLatin} from '../format'
import {grades, majors} from '@captain/shared'

function Code({set}:{set:(s:string)=>void}) {
  const [code, edit] = useState(''), [name, show] = useState('')
  return <>
    <label>کد مشاور
      <input name="code" value={code} onChange={e => {
        edit(toLatin(e.target.value));
        show('');
        set('')
      }}/>
    </label>
    <Action
      run={async() => {
        const r = await call('/lookup?code=' + encodeURIComponent(code));
        if ((document.querySelector('[name=code]') as HTMLInputElement)?.value === code) {
          show(r.name);
          set(code)
        }
      }}>بررسی کد
    </Action>
    {name && <p role="status"><strong>مشاور شما {name}</strong></p>}
  </>
}
const password = <label>رمز جدید
  <input type="password" name="password" autoComplete="new-password"/>
  <small>حداقل ۸ نویسه با حروف بزرگ و کوچک انگلیسی و عدد، بدون نام کاربری</small>
</label>

export default function Account({me}:Page) {
  const [role, set] = useState(''), [code, confirmCode] = useState(''), [msg, show] = useState('')
  const sessions = useQuery<Row[]>(me && !me.forced?'/sessions':'')
  const pending = me?.status === 'pending', declined = me?.status === 'declined'
  if (!me) return <section className="narrow">
    <h1>{role?'ثبت‌نام':'ورود به کاپیتان'}</h1>
    <p>مشاور برنامهٔ هفته رو می‌چینه، دانش‌آموز حباب‌ها رو پر می‌کنه.</p>
    <div className="line">
      {['', 'student', 'consultant'].map(r => <button aria-pressed={role === r} key={r} onClick={() => {
          set(r);
          confirmCode('')
        }}>
        {r?'ثبت‌نام ' + ROLE_NAMES[r as 'student']:'ورود'}
      </button>)}
    </div>
    <Form
      key={role}
      save={async v => {
        if (role) await call('/register/' + role, {...v, ...(role === 'student'?{gradeNumber: +v.gradeNumber}:{})})
        await call('/login', {username: v.username, password: v.password})
      }}>
      {role && <label>نام و نام خانوادگی<input name="name"/></label>}
      <label>نام کاربری<input dir="ltr" name="username" autoComplete="username"/></label>
      {role?password:<label>رمز<input type="password" name="password" autoComplete="current-password"/></label>}
      {role === 'student' && <>
        <label>پایه
          <select defaultValue="12" name="gradeNumber">{grades.map(n => <option key={n} value={n}>{fa(n)}</option>)}</select>
        </label>
        <label>رشته<select name="major">{majors.map(m => <option key={m} value={m}>{MAJOR_NAMES[m]}</option>)}</select></label>
        <Code set={confirmCode}/>
      </>}
      <button className="primary" disabled={role === 'student' && !code}>{role?'ثبت‌نام و ورود':'وارد شو'}</button>
    </Form>
  </section>
  return <section className="narrow">
    <h2>{me.name} · {ROLE_NAMES[me.role as 'admin']}</h2>
    {!me.forced && <Form save={async v => {
        await call('/me', v, 'PATCH');
        show('نامت تغییر کرد')
      }}>
      <label>نام و نام خانوادگی<input name="name" defaultValue={me.name}/></label>
      <button>ذخیرهٔ نام</button>
    </Form>}
    {me.code && <Copy text={me.code}/>}
    {!me.forced && (pending || declined) && <>
      <h1>{pending?'منتظر تأیید هستی':'درخواستت پذیرفته نشد'}</h1>
      <p>{pending?'بعد از تأیید، این صفحه خودکار به‌روز می‌شه.':'با مشاورت هماهنگ کن.'}</p>
      {declined && <><Code set={confirmCode}/><Action disabled={!code} run={() => call('/request', {code})}>ارسال درخواست</Action></>}
    </>}
    {!me.forced && <label>نور برگه
      <select defaultValue={document.documentElement.dataset.theme || ''} onChange={e => setTheme(e.target.value)}>
        <option value="">همراه دستگاه</option>
        <option value="day">روز</option>
        <option value="night">شب</option>
      </select>
    </label>}
    <h2>{me.forced?'برای ادامه رمزت رو عوض کن':'تغییر رمز'}</h2>
    {demo && <small>رمز اولیهٔ نمونه <bdi>Sample123</bdi></small>}
    <Form save={async(v, f) => {
        await call('/password', v);
        f.reset();
        show('رمز تغییر کرد')
      }}>
      <label>رمز فعلی<input type="password" name="current" autoComplete="current-password"/></label>
      {password}
      <button>تغییر رمز</button>
    </Form>
    <p role="status">{msg}</p>
    {sessions && <>
      <h2>دستگاه‌ها</h2>
      {sessions.map(s => <div key={s._id} className="row">
        <span>
          {({Edg: 'اج', Chrome: 'کروم', Firefox: 'فایرفاکس', Safari: 'سافاری', Other: 'دستگاه دیگه', curl: 'خط فرمان'} as Row)[s.device] || s.device} · {shortDate(s.created)}، {clock(s.created)}
        </span>
        {s.current?'همین دستگاه':<Action run={() => call('/sessions/' + s._id, undefined, 'DELETE')}>پایان نشست</Action>}
      </div>)}
      <Action run={() => call('/logout-others', {})}>خروج از دستگاه‌های دیگه</Action>
    </>}
    <Action run={async() => {
      await call('/logout', {});
      draftsClear(me._id);
      location.hash = ''
    }}>خروج از حساب</Action>
  </section>
}
