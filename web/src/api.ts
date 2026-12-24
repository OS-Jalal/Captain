import {useEffect, useState, useSyncExternalStore} from 'react'

export const demo = import.meta.env.MODE === 'demo'

export type Row=Record<string, any>

export const uid = () => crypto.randomUUID()
const cache = new Map<string, any>(), requests = new Map<string, Promise<void>>()
const listeners = new Set<()=>void>()

function update() {listeners.forEach(f => f())}
let version = 0, rotating = false

export function refresh(clear=false) {
  if (rotating) return
  version++;
  requests.clear()
  if (clear) cache.clear()
  update()
}

export function draftsClear(id:string) {
  for (const k of Object.keys(localStorage)) if (k.startsWith('draft:' + id + ':')) localStorage.removeItem(k)
}

export function useDraft<T>(id:string, name:string, initial:T) {
  const key = 'draft:' + id + ':' + name
  const [value, set] = useState<T>(() => JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial)

  function save(next:T) {
    localStorage.setItem(key, JSON.stringify(next));
    set(next)
  }
 // A response from a previous mount must not erase a newer edit.

  function clear(expected=value) {
    const saved = localStorage.getItem(key)
    if (saved !== null && saved !== JSON.stringify(expected)) return
    localStorage.removeItem(key)
    set(initial)
  }
  return [value, save, clear] as const
}

export async function call(path:string, data?:Row, method=data?'POST':'GET') {
  const rotate = ['/login', '/logout', '/password', '/role', '/reset'].includes(path)
  let succeeded = false
  if (rotate) rotating = true
  try {
    const result = await transport(path, data, method)
    if (path === '/logout') window.dispatchEvent(new Event('signedout'))
    succeeded = true
    if (!rotate && method !== 'GET') {
      if (path.endsWith('/result')) {
        for (const [key, value] of cache) {
          const replace = (rows:Row[]) => rows.map(row => row._id === result._id?result:row)
          if (key === '/today') cache.set(key, {...value, tasks: replace(value.tasks), overdue: replace(value.overdue).filter(t => !t.done)})
          if (key.includes('/tasks?')) cache.set(key, replace(value))
        }
      }
      refresh()
    }
    return result
  }catch(e:any) {
    if (e.code === 'UNAUTHENTICATED' && path !== '/me') refresh(true)
    if (e.code === 'STATE') refresh()
    throw e
  }finally {
 if (rotate) {
    rotating = false;
    refresh(succeeded)
  }
 }
}
async function transport(path:string, data:Row|undefined, method:string) {
  let result
  if (import.meta.env.MODE === 'demo') {
    result = await (await import('./demo/backend')).request(method, path, data)
  }else {
    const res = await fetch('/api' + path, {method, headers: {'Content-Type': 'application/json'}, body: data?JSON.stringify(data):undefined})
    result = await res.json()
    if (!res.ok) {
 throw {...result, rid: res.headers.get('X-Request-Id')}
 }
  }
  return result
}

function subscribe(fn:()=>void) {
  listeners.add(fn);
  return () => {listeners.delete(fn)}
}

// Only the admin directory needs to join records from multiple pages.
async function query(path:string){
  if(path!=='admin-directory')return call(path)
  const {users,total}=await call('/admin/users')
  for(let page=2;users.length<total;page++){
    const more=await call('/admin/users?page='+page)
    if(!more.users.length)break
    users.push(...more.users)
  }
  return users as Row[]
}

export function useQuery<T=any>(path:string):T|undefined {
  const v = useSyncExternalStore(subscribe, () => version)
  const data = useSyncExternalStore(subscribe, () => cache.get(path))
  useEffect(() => {
    if (rotating || !path || requests.has(path)) return
    requests.set(path, query(path).then(x => {
 if (version === v) {
      cache.set(path, x);
      update()
    }
 }).catch(e => {
      if (version !== v) return
      if (path === '/me' && e.code === 'UNAUTHENTICATED') {
        cache.clear()
        cache.set(path, null)
      }
 else report(e)
      update()
    }))
  }, [path, v])
  return data
}
const errors:Row = {
  ORIGIN: 'از نشانی اصلی سایت وارد شو.',
  PASSWORD_CHANGE: 'برای ادامه رمز رو عوض کن.',
  COPY_KEY: 'هفته رو دوباره باز کن و کپی کن.',
  INTERNAL: 'سرور پاسخ نداد. کمی بعد دوباره تلاش کن.',
  INVALID: 'اطلاعات رو بررسی کن و دوباره بفرست.',
  LOGIN_FAILED: 'نام کاربری یا رمز درست نیست. دوباره امتحان کن.',
  NOT_FOUND: 'پیدا نشد. کد یا دسترسی رو بررسی کن.',
  USERNAME_TAKEN: 'این نام قبلاً ثبت شده. یکی دیگه بنویس.',
  PASSWORD_USERNAME: 'نام کاربری رو از رمز حذف کن.',
  PASSWORD_WRONG: 'رمز فعلی درست نیست. دوباره وارد کن.',
  HAS_STUDENTS: 'اول دانش‌آموزها رو منتقل کن.',
  COUNT: 'جمع درست و غلط رو با تعداد سؤال‌ها بررسی کن.',
  STATE: 'وضعیت تغییر کرده. برگه رو دوباره بررسی کن.',
  LIMIT: 'کمی صبر کن و دوباره تلاش کن.',
  IN_USE: 'هنوز استفاده می‌شه. بایگانی کن.',
  TIMER_RUNNING: 'اول زمان‌سنج قبلی رو ببند.',
  HAS_RESULTS: 'نتیجه ثبت شده. دوباره حذف رو بررسی کن.',
  CONFLICT: 'این مورد تکراریه. تغییرش بده.',
  OPTION: 'گزینه‌ها رو بررسی کن.',
  PARENT: 'شاخهٔ بالاتر رو بررسی کن.',
  TOO_LARGE: 'حجم زیاده. متن رو کوتاه کن.',
  UNAUTHENTICATED: 'نشستت تموم شده. دوباره وارد شو.'
}

export const describe = (e:any) => errors[e.code] || 'ارتباط برقرار نشد. اینترنت رو بررسی کن و دوباره تلاش کن.'

export function report(e:any) {
  if (e.code === 'STATE') refresh()
  window.dispatchEvent(new CustomEvent('problem', {detail: describe(e)}))
}

export function range(from:string, to:string) {return '?from=' + from + '&to=' + to}

export type Page={me:Row, student:Row, base:string, route:string, arg:string, extra:string, items:Row[], home:any}
