import {useState} from 'react'
import {shift, today, week} from '@captain/shared'
import {range, useQuery, type Page, type Row} from '../api'
import {Strip, Loading} from '../ui'
import {fa, minutes, percent, shortDate} from '../format'

function Chart({title, data}:{title:string, data:[string, number][]}) {
  const max = Math.max(1, ...data.map(d => Math.abs(d[1]))), w = 320 / data.length
  return <>
    <h3>{title}</h3>
    {!data.length?<p>هنوز نتیجه‌ای ثبت نشده.</p>:<>
      <svg viewBox="0 0 320 100" role="img" aria-label={title}>
        {data.map(([d, n], i) => <rect key={i} x={320 - w * (i + .85)} width={w * .7} y={95 - 90 * n / max} height={Math.max(1, 90 * n / max)} fill="currentColor">
          <title>{shortDate(d)} · {fa(n)}</title>
        </rect>)}
      </svg>
      <details>
        <summary>جزئیات به تفکیک روز</summary>
        {data.map(([d, n], i) => <p key={i}>{shortDate(d)} · {fa(n)}</p>)}
      </details>
    </>}
  </>
}

export default function Progress({student, items, me, base, home}:Page) {
  const [days, set] = useState(7), root = '/students/' + student._id, from = week(today())
  const data = useQuery(root + '/progress' + range(shift(today(), 1 - days), today()))
  const tasks = useQuery(root + '/tasks' + range(from, shift(from, 6)))
  return <>
    <div className="line">
      {[7, 14, 30, 60].map(n => <button key={n} aria-pressed={days === n} onClick={() => set(n)}>{fa(n)} روز</button>)}
    </div>
    {!data?<Loading/>:<div className="columns">
      <section>
        <h2>مطالعهٔ روزانه به دقیقه</h2>
        {[data.current, data.previous].map((r, i) => <div className="row" key={i}>
          {i?'دورهٔ قبل':'این دوره'} · {minutes(r.studyMinutes)}
          <span>{fa(r.done)} از {fa(r.planned)} کار</span>
        </div>)}
        <Chart title="زمان مطالعه" data={Object.entries(data.current.daily)}/>
        <Chart title="درصد آزمون‌ها بدون نمرهٔ منفی" data={data.current.scores.map((s:Row) => [s.date, s.score.plain])}/>
      </section>
      <aside>
        <h2>این هفته</h2>
        <Strip tasks={tasks || []} timer={home.timer}/>
        <h2>درس‌های نیازمند مرور</h2>
        {data.current.mastery.filter((m:Row) => m.accuracy < 80).map((m:Row) => <div className="row" key={m.lesson}>
          {items.find(i => i._id === m.lesson)?.title} · {percent(m.accuracy)}
          {me.role === 'consultant' && <a href={base + 'plan/' + m.lesson}>برنامهٔ مرور</a>}
        </div>)}
        {!data.current.mastery.some((m:Row) => m.accuracy < 80) && <a href={base + 'tests'}>آزمون‌ها رو ببین</a>}
      </aside>
    </div>}
  </>
}
