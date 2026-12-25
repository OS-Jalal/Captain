import {useEffect, useRef, useState} from 'react'
import {today, shift, type DTO} from '@captain/shared'
import {call, refresh, useDraft, useQuery, report, range, type Page, type Row} from '../api'
import {Action, Bubble, Form, Lesson, Num, Loading, Share, duration, useTime} from '../ui'
import {fa, percent, shortDate, toLatin} from '../format'
const question = () => ({prompt: '', options: ['', '', '', ''], correct: 0})
const labels:Row = {draft: 'پیش‌نویس', published: 'باز', submitted: 'نتیجه'}
type Props={p:Page, url:string, t:Row}

function Edit({t, p, url}:Props) {
  const [draft, set, clear] = useDraft<Row|null>(p.me._id, url, null)
  const v = draft || t
  const [preview, flip] = useState(false)
  const recent = useQuery<Row[]>('/students/' + p.student._id + '/tasks' + range(shift(today(), -60), today()))
  const change = (x:Row) => set({...v, ...x})
  const questions:DTO['exam']['questions'] = v.questions
  return <section className="narrow">
    {t._id && <Action primary disabled={!!draft} run={() => call(url + '/publish', {})}>انتشار آزمون</Action>}
    {draft && <small>تغییرات روی این دستگاه موندن. برای انتشار، پیش‌نویس رو ذخیره کن.</small>}
    <button onClick={() => flip(!preview)}>{preview?'ویرایش':'پیش‌نمایش'}</button>
    {preview?<>
      <h2>{v.title}</h2>
      {questions.map((q, i) => <article key={i}><h3>{q.prompt}</h3>{q.options.map((o, j) => <p key={j}><Bubble/> {o}</p>)}</article>)}
    </>:<Form
      save={async() => {
        const {title, lesson, due, limit} = v
        const saved = await call(url, {
          title,
          lesson: lesson || null,
          due: due || null,
          limit: limit?+limit:null,
          questions: questions.map(q => ({...q, explanation: q.explanation || undefined}))
        }, t._id?'PUT':'POST')
        clear();
        location.hash = p.base + 'tests/' + saved._id
      }}>
      <label>عنوان آزمون<input name="title" value={v.title} onChange={e => change({title: e.target.value})}/></label>
      <Lesson items={p.items} student={p.student} recent={recent || []} value={v.lesson} set={lesson => change({lesson})}/>
      <Num title="مهلت پاسخ به دقیقه (اختیاری)" name="limit" value={v.limit ?? ''} set={limit => change({limit})}/>
      <label>آخرین روز
        <select value={v.due || ''} onChange={e => change({due: e.target.value})}>
          <option value="">بدون تاریخ</option>
          {Array.from({length: 365}, (_, i) => shift(today(), i)).map(d => <option key={d} value={d}>{shortDate(d)}</option>)}
        </select>
      </label>
      {questions.map((q, i) => {
        const patch = (x:Row) => change({questions: questions.map((a, j) => i === j?{...q, ...x}:a)})
        const prefix = 'questions.' + i + '.'
        return <fieldset key={i}>
          <legend>سؤال {fa(i + 1)}</legend>
          <label>صورت سؤال
            <textarea name={prefix + 'prompt'} value={q.prompt} onChange={e => patch({prompt: e.target.value})}/>
          </label>
          {q.options.map((o, j) => <label key={j}>گزینهٔ {fa(j + 1)}
            <input name={prefix + 'options.' + j} value={o} onChange={e => patch({options: q.options.map((a, k) => j === k?e.target.value:a)})}/>
          </label>)}
          <button type="button" disabled={q.options.length >= 10} onClick={() => patch({options: [...q.options, '']})}>افزودن گزینه
          </button>
          <button type="button" disabled={q.options.length <= 2} onClick={() => patch({options: q.options.slice(0, -1), correct: 0})}>حذف آخرین گزینه
          </button>
          <label>گزینهٔ درست
            <select value={q.correct} onChange={e => patch({correct: +e.target.value})}>
              {q.options.map((_, j) => <option key={j} value={j}>{fa(j + 1)}</option>)}
            </select>
          </label>
          <label>توضیح
            <textarea name={prefix + 'explanation'} value={q.explanation || ''} onChange={e => patch({explanation: e.target.value})}/>
          </label>
          <button type="button" disabled={questions.length === 1} onClick={() => change({questions: questions.filter(a => a !== q)})}>حذف سؤال
          </button>
        </fieldset>
      })}
      <button type="button" disabled={questions.length >= 100} onClick={() => change({questions: [...questions, question()]})}>افزودن سؤال
      </button>
      <button className="primary">ذخیرهٔ پیش‌نویس</button>
    </Form>}
  </section>
}
type Answers=(number|null)[]
const queues = new Map<string, Promise<any>>()

function Take({t, url, p}:Props) {
  const [draft, store, clear] = useDraft<Answers|null>(p.me._id, url + ':' + t.startedAt, null)
  const [flags, flag, reset] = useDraft<number[]>(p.me._id, url + 'flags' + t.startedAt, [])
  const [answers, set] = useState<Answers>(t.answers), [i, go] = useState(0), [state, status] = useState(draft?'retry':'ok'), [summary, check] = useState(false)
  const last = useRef(t.answers), latest = useRef(answers)
  const now = useTime(), left = Date.parse(t.deadline) - now
  useEffect(() => {if (left <= 0) refresh()}, [left <= 0])
  useEffect(() => {
    if (state === 'ok' && !queues.has(url)) {
      last.current = latest.current = t.answers;
      set(t.answers)
    }
  }, [t.answers])

  function save(next:Answers) {
    latest.current = next;
    store(next);
    set(next);
    status('saving')
    const queue = (queues.get(url) || Promise.resolve()).then(() => call(url + '/answers', {answers: next}, 'PUT')).then(r => {
      last.current = r.answers
      if (queues.get(url) === queue) {
        clear(next);
        status('ok');
        set(r.answers);
        latest.current = r.answers
      }
    }).catch(e => {if (queues.get(url) === queue) {
      set(last.current);
      status('retry');
      report(e)
    }}).finally(() => {if (queues.get(url) === queue) queues.delete(url)})
    queues.set(url, queue)
  }
  const q = t.questions[i]

  function choose(j:number) {
    if (summary || state === 'retry' || j >= q.options.length) return
    const next = latest.current.slice();
    next[i] = next[i] === j?null:j;
    save(next)
  }
  useEffect(() => {
    const key = (e:KeyboardEvent) => {if (!e.repeat && /^\d$/.test(toLatin(e.key))) choose((+toLatin(e.key) || 10) - 1)}
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key)
  })
  const blanks = answers.flatMap((a, j) => a === null?[fa(j + 1)]:[])
  return <>
    <div className="line timer">
      <bdi>{t.deadline?duration(left):'بدون محدودیت'}</bdi>
      <span role="status">{state === 'ok'?'ذخیره شد':state === 'saving'?'در حال ذخیره':'ذخیره نشد'}</span>
      {state === 'retry' && draft && <button onClick={() => save(draft)}>ذخیرهٔ دوباره</button>}
    </div>
    <div className="columns">
      <section>
        {summary?<>
          <h2>{fa(blanks.length)} سؤال بی‌پاسخ</h2>
          <p>{blanks.join('، ')}</p>
          <button onClick={() => check(false)}>بازگشت به سؤال‌ها</button>
          <Action primary disabled={state !== 'ok'} run={async() => {
              await call(url + '/submit', {});
              reset();
              clear()
            }}>تحویل نهایی
          </Action>
        </>:<>
          <h3>سؤال {fa(i + 1)} از {fa(answers.length)}</h3>
          <p>{q.prompt}</p>
          {q.options.map((o:string, j:number) => <button key={j} className="option" disabled={state === 'retry'} aria-pressed={answers[i] === j} onClick={() => choose(j)}>
            <Bubble full={answers[i] === j}/>
            {fa(j + 1)} · {o}
          </button>)}
          <div className="line">
            <button aria-pressed={flags.includes(i)} onClick={() => flag(flags.includes(i)?flags.filter(n => n !== i):[...flags, i])}>نشان‌گذاری
            </button>
            {i + 1 < answers.length && <button className="primary" onClick={() => go(i + 1)}>سؤال بعد</button>}
            <button onClick={() => check(true)}>بررسی و تحویل</button>
          </div>
        </>}
      </section>
      <aside>
        <h3>پاسخ‌برگ</h3>
        {answers.map((a, j) => <button className={j === i?'current':''} aria-label={'سؤال ' + fa(j + 1)} key={j} onClick={() => {
            go(j);
            check(false)
          }}>
          {fa(j + 1)}
          <Bubble full={a !== null}/>
          {flags.includes(j) && '★'}
        </button>)}
      </aside>
    </div>
  </>
}

function Review({t, url, p}:Props) {
  const [changes, set, clearKey] = useDraft<number[]|null>(p.me._id, url + 'key', null)
  const key:number[] = changes || t.questions.map((q:Row) => q.correct)
  const coach = p.me.role === 'consultant'
  return <section className="narrow">
    <h2>بدون نمرهٔ منفی {percent(t.score.plain)} · با نمرهٔ منفی {percent(t.score.iranian)}</h2>
    <p>هر غلط به اندازهٔ یک تقسیم بر تعداد گزینه‌های نادرست از امتیازت کم می‌کنه. سفید جریمه نداره.</p>
    {t.corrected && <strong>کلید اصلاح شده</strong>}
    {t.questions.map((q:Row, i:number) => <article key={i}>
      <h3>{fa(i + 1)} · {q.prompt}</h3>
      <p>پاسخ ثبت‌شده · {q.options[t.answers[i]] ?? 'سفید'}</p>
      <p className="right">پاسخ درست · {q.options[q.correct]}</p>
      <p>{q.explanation}</p>
      {coach && <label>کلید سؤال {fa(i + 1)}
        <select value={key[i]} onChange={e => set(key.map((n, j) => i === j?+e.target.value:n))}>
          {q.options.map((o:string, j:number) => <option key={j} value={j}>{o}</option>)}
        </select>
      </label>}
    </article>)}
    {coach && <Action run={async() => {
      await call(url + '/correct', {key});
      clearKey()
    }}>اصلاح کلید</Action>}
  </section>
}

export default function Tests(p:Page) {
  const {arg, student, base, me} = p, coach = me.role === 'consultant', root = '/students/' + student._id + '/tests', url = root + '/' + arg
  const data = useQuery(arg === 'new'?'':arg?url:root)
  if (arg === 'new' && coach) return <Edit p={p} t={{title: '', questions: [question()]}} url={root}/>
  if (!data) return <Loading/>
  if (!arg) return <>
    {coach && <a className="primary" href={base + 'tests/new'}>ساخت آزمون</a>}
    {['published', 'draft', 'submitted'].map(k => {
      const list = data.filter((t:Row) => t.state === k).reverse()
      return !!list.length && <section key={k}>
        <h2>{labels[k]}</h2>
        {list.map((t:Row) => <a key={t._id} className="row" href={base + 'tests/' + t._id}>
          {t.title}
          <small>{fa(t.questionCount)} سؤال {t.due && ' · ' + shortDate(t.due)} {t.score && percent(t.score.plain)}</small>
        </a>)}
      </section>
    })}
    {!data.length && <p>هنوز آزمونی نداری. <a href={base + 'chat'}>گفتگو</a></p>}
  </>
  const props = {p, url, t: data}
  const send = (publish:boolean) => async(students:string[]) => {
    const r = await call('/share/test', {student: student._id, test: data._id, students, publish})
    return fa(r.shared) + ' نفر آزمون رو گرفتن' + (r.skipped?'، ' + fa(r.skipped) + ' نفر از قبل داشتن':'')
  }
  return <>
    <a href={base + 'tests'}>همهٔ آزمون‌ها</a>
    <h2>{data.title}</h2>
    {data.state === 'submitted'?<Review {...props}/>:coach?data.state === 'draft'?<Edit {...props}/>:<Action run={() => call(url + '/withdraw', {})}>برگرداندن به پیش‌نویس</Action>:data.startedAt?<Take {...props}/>:<>
      <p>
        {fa(data.questionCount)} سؤال · {data.limit?fa(data.limit) + ' دقیقه':'بدون محدودیت زمان'}
        {data.due && ' · تا ' + shortDate(data.due)}
      </p>
      <Action primary run={() => call(url + '/start', {})}>شروع آزمون</Action>
    </>}
    {coach && <Share
      title={data.state === 'draft'?'ساختن همین آزمون برای بقیه':'فرستادن همین آزمون برای بقیه'}
      action={data.state === 'draft'?'ساخت پیش‌نویس برای انتخاب‌شده‌ها':'انتشار برای انتخاب‌شده‌ها'}
      p={p}
      send={send(data.state !== 'draft')}/>}
  </>
}
