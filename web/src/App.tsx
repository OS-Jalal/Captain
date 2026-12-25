import {lazy, Suspense, useEffect, useState, useRef} from 'react'
import {call, demo, refresh, useQuery, type Row} from './api'
import {Loading, Action, Bubble, Icon, Logo} from './ui'
import {fa, ROLE_NAMES} from './format'
import {roles} from '@captain/shared'
const account = lazy(() => import('./pages/Account')), student = lazy(() => import('./pages/Student')), consultant = lazy(() => import('./pages/Consultant')), admin = lazy(() => import('./pages/Admin'))
const pages = {
  account,
  home: student,
  week: student,
  overview: consultant,
  plan: consultant,
  users: admin,
  curriculum: admin,
  audit: admin,
  tests: lazy(() => import('./pages/Tests')),
  chat: lazy(() => import('./pages/Chat')),
  progress: lazy(() => import('./pages/Progress'))
}
const names:Row = {
  account: 'حساب',
  home: 'امروز',
  week: 'هفته',
  overview: 'دانش‌آموزها',
  plan: 'برنامه',
  users: 'کاربرها',
  curriculum: 'درس‌ها',
  audit: 'رویدادها',
  tests: 'آزمون',
  chat: 'گفتگو',
  progress: 'پیشرفت'
}
const links:Row = {
  student: ['home', 'week', 'tests', 'progress', 'chat'],
  admin: ['users', 'curriculum', 'audit'],
  consultant: ['overview']
}

export function App() {
  const me = useQuery('/me'), [hash, change] = useState(location.hash), [problem, show] = useState(''), seen = useRef(false)
  const active = me && !me.forced && me.status === 'active', coach = me?.role === 'consultant', isAdmin = me?.role === 'admin'
  const home = useQuery(!active?'':coach?'/overview':isAdmin?'/admin/users?role=consultant&status=pending':'/today')
  const items = useQuery(active?'/curriculum':'')
  const [first, a, b, c] = hash.slice(1).split('/')
  const nested = active && coach && first === 's'
  const target = nested?home?.students.find((s:Row) => s.student._id === a):undefined
  const options:string[] = active?[...links[me.role], ...(target?['plan', 'tests', 'progress', 'chat']:[])]:[]
  const route = (active?(options.includes(nested?b:first)?nested?b:first:first === 'account'?first:options[0]):'account') as keyof typeof pages
  const View = pages[route], title = active?names[route]:me?'وضعیت حساب':demo?'نسخهٔ نمایشی':'ورود'
  const nav = [...options, 'account']
  const badges:Row = {
    users: home?.total,
    overview: home?.pending?.length + (coach?home?.students?.reduce((n:number, s:Row) => n + s.unread, 0):0),
    chat: coach?target?.unread:home?.unread,
    tests: home?.tests?.length
  }
  useEffect(() => {
    const navigate = () => {
      change(location.hash);
      show('')
    }
    const error = (e:any) => show(e.detail), offline = () => show('اینترنت قطع شده. بعد از اتصال دوباره تلاش کن.')
    const reload = () => {if (!document.hidden) {
      show('');
      refresh()
    }}
    window.addEventListener('hashchange', navigate);
    window.addEventListener('problem', error);
    window.addEventListener('offline', offline);
    window.addEventListener('online', reload);
    document.addEventListener('visibilitychange', reload)
    const logout = () => {seen.current = false}
    window.addEventListener('signedout', logout)
    const sync = (e:StorageEvent) => {
      if (demo && e.key === 'captain-v3') {
        const session = (value:string|null) => value && JSON.parse(value).sessions.find((s:Row) => s.current)?._id
        const changed = session(e.oldValue) !== session(e.newValue)
        if (changed) location.hash = ''
        refresh(changed)
      }
    }
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('problem', error);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', reload);
      document.removeEventListener('visibilitychange', reload);
      window.removeEventListener('storage', sync);
      window.removeEventListener('signedout', logout)
    }
  }, [])
  useEffect(() => {
    if (!me) return
    seen.current = true
    const t = setInterval(() => {if (!document.hidden) refresh()}, active?60000:5000)
    let close = () => {}, dead = false
    if (active && !demo) import('socket.io-client').then(({io}) => {
      if (dead) return
      const socket = io({transports: ['websocket']})
      socket.on('refresh', () => refresh()).on('disconnect', async() => {
        try {
          await call('/me');
          refresh()
        }catch(e:any) {if (e.code === 'UNAUTHENTICATED') refresh(true)}
      }).on('connect', () => refresh())
      close = () => {
        socket.removeAllListeners();
        socket.close()
      }
    })
    return () => {
      dead = true;
      clearInterval(t);
      close()
    }
  }, [me?._id, !!active])
  useEffect(() => {
    document.title = title + ' | کاپیتان';
    document.querySelector('main')?.focus();
    window.scrollTo(0, 0)
  }, [hash, title])
  const switchTo = async(role:string) => {
    await call('/role', {role});
    location.hash = ''
  }
  const ready = me !== undefined && (!active || home && items)
  return <>
    {(active || me) && <header>
      <a className="logo" href="#"><Logo/> کاپیتان</a>
      {active && <nav aria-label="بخش‌ها">
        {nav.map(k => <a key={k} aria-current={route === k?'page':undefined} href={'#' + (target && !['account', 'overview'].includes(k)?'s/' + a + '/':'') + k}>
          <Icon name={k}/>
          {names[k]}
          {!!badges[k] && <sup>{fa(badges[k])}</sup>}
        </a>)}
      </nav>}
      {me && <a href="#account" className="name">{me.name}</a>}
    </header>}
    <div className="page">
    {demo && <div className="demo">نسخهٔ نمایشی {me && <select aria-label="تغییر نقش" value={me.role} onChange={e => void switchTo(e.target.value)}>
        {roles.map(r => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
      </select>}
      <Action run={async() => {
          if (confirm('همهٔ تغییرات نمونه پاک بشه؟')) {
            await call('/reset', {});
            location.reload()
          }
        }}>بازنشانی
      </Action>
    </div>}
    {problem && <div className="problem" role="alert">{problem}<button onClick={() => {
      show('');
      refresh()
    }}>تلاش دوباره</button></div>}
    <main tabIndex={-1}>
      {active && <h1>{target?target.student.name + ' / ':''}{title}</h1>}
      {me === null && seen.current && <p>نشستت تموم شده. دوباره وارد شو.</p>}
      <Suspense fallback={<Loading/>}>
        {!ready?<Loading/>:!me && demo?<section className="welcome">
          <h1>کاپیتان</h1>
          <p>برنامهٔ این هفته رو از نگاه کی ببینیم؟</p>
          {roles.slice().reverse().map(r => <Action key={r} run={() => switchTo(r)}><Bubble/>{ROLE_NAMES[r]}</Action>)}
        </section>:<View
          key={hash + me?._id}
          {...{me, home, items, student: target?.student || me, route, base: target?'#s/' + a + '/':'#', arg: nested?c:a, extra: nested?'':b}}/>}
      </Suspense>
    </main>
    </div>
  </>
}
