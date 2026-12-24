// node e2e.mjs demo [url] | server [--mobile]
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {seed} from './src/demo/seed.ts'
const args = process.argv.slice(2), mobile = args.includes('--mobile')
const [mode='demo', given] = args.filter(a => !a.startsWith('--'))
const server = mode === 'server', shots = 'shots/' + mode + (mobile?'-mobile':'')
mkdirSync(shots, {recursive: true})
const password = 'Aa1' + randomBytes(12).toString('hex')
const cleanup = []
let url = given
try {
  if (server) {
    const {MongoMemoryServer} = await import('mongodb-memory-server')
    const {default: mongoose} = await import('mongoose')
    const {default: bcrypt} = await import('bcryptjs')
    const {createServer} = await import('../server/src/app.ts')
    const models = await import('../server/src/models.ts')
    const mongo = await MongoMemoryServer.create()
    cleanup.push(() => mongo.stop())
    await mongoose.connect(mongo.getUri())
    cleanup.push(() => mongoose.disconnect())
    const db = seed(), hash = await bcrypt.hash(password, 5)
    db.users.forEach(u => u.password = hash)
    for (const [name, rows] of Object.entries({
      User: db.users,
      Item: db.items,
      Task: db.tasks,
      Exam: db.tests,
      Chat: db.chats,
      Message: db.messages,
      Study: db.study,
      Audit: db.audit
    })) {
      await models[name].init();
      await models[name].insertMany(rows)
    }
    const port = mobile?3068:3066
    url = 'http://127.0.0.1:' + port
    const app = createServer(url)
    await new Promise(resolve => app.server.listen(port, '127.0.0.1', resolve))
    cleanup.push(() => app.io.close())
  }else if (!url) {
    const {preview} = await import('vite')
    const p = await preview({build: {outDir: 'dist-demo'}, preview: {host: '127.0.0.1', port: 3067}, base: process.env.BASE ?? '/'})
    cleanup.push(() => p.close());
    url = p.resolvedUrls.local[0]
  }
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH?{executablePath: process.env.PW_CHROMIUM_PATH}:process.platform === 'win32'?{channel: 'msedge'}:{})
  cleanup.push(() => browser.close())
  const viewport = mobile?{width: 375, height: 812}:{width: 1280, height: 850}
  const page = await browser.newPage({viewport, isMobile: mobile, hasTouch: mobile})
  page.setDefaultTimeout(5000)
  const issues = []
  const username = {student: 'student0', consultant: 'coach', admin: 'admin'}
  const signIn = async(name, secret=password) => {
    await field('نام کاربری').fill(name)
    await field('رمز').fill(secret)
    await click('وارد شو')
  }
  const logout = async() => {
    if (await page.locator('nav').count()) await nav('حساب');
    await click('خروج از حساب');
    await see('وارد شو')
  }
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error' && !(m.location().url.endsWith('/api/me') && m.text().includes('401'))) issues.push([m.location(), m.text()])
  })
  page.on('dialog', d => d.accept())
  const button = name => page.getByRole('button', {name, exact: typeof name === 'string'}).first()
  const click = name => button(name).click()
  const nav = name => page.locator('nav a').filter({hasText: name}).first().click()
  const field = name => page.getByLabel(name, {exact: true}).first()
  const see = text => page.getByText(text).first().waitFor()
  const link = name => page.getByRole('link', {name, exact: true}).first().click()
  async function shot(name) {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(170)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth -  document.documentElement.clientWidth)
    assert.ok(wide <= 0, name + ' overflow ' + wide)
    await page.screenshot({path: shots + '/' + name + '.png', fullPage: true})
    if (!name.endsWith('320')) {
      const current = await page.evaluate(() => document.documentElement.dataset.theme)
      await page.emulateMedia({colorScheme: current === 'night'?'light':'dark'})
      await page.evaluate(() => delete document.documentElement.dataset.theme)
      await page.screenshot({path: shots + '/' + name + '-alternate.png', fullPage: true})
      await page.emulateMedia({colorScheme: 'light'})
      if (current) await page.evaluate(t => document.documentElement.dataset.theme = t, current)
    }
    console.log(name)
    assert.deepEqual(issues, [])
  }
  async function enter(role) {
    if (server) {
      if (await page.locator('nav').count()) await logout()
      await signIn(username[role])
    }else if (await page.locator('nav').count()) await field('تغییر نقش').selectOption(role)
 else await click('دانش‌آموز')
    await see({student: 'آزمون‌های باز', consultant: 'نیاز به پیگیری', admin: 'تأیید مشاور'}[role])
  }
  async function narrow(name) {
    await page.setViewportSize({width: 320, height: 680});
    await shot(name + '-320');
    await page.setViewportSize(viewport)
  }
  await page.goto(url)
  await see(server?'وارد شو':'برنامهٔ این هفته')
  await shot('welcome')
  if (server) {
    await click('ثبت‌نام دانش‌آموز')
    await field('کد مشاور').fill('CAPTAIN');
    await click('بررسی کد');
    await see('مشاور شما')
    await shot('register');
    await click('ورود')
  }
  await enter('student')
  await shot('today');
  await narrow('today')
  await click(/^انجام شد آشنایی/)
  await click(/^برگرداندن آشنایی/)
  await page.locator('article').filter({hasText: 'آشنایی با مفهوم مشتق'}).getByRole('button', {expanded: false}).first().click()
  await link('از مشاور بپرس');
  await see('پرسش دربارهٔ این کار')
  await nav('امروز')
  await click(/^شروع مطالعه ·/)
  await click('مکث');
  await shot('timer');
  await click('ادامه')
  await click('پایان و ثبت نتیجه')
  await field('درست').fill('۸');
  await field('غلط').fill('۲');
  await click('ثبت نتیجه')
  await nav('هفته');
  await see('انجام شد');
  await shot('week')
  await click('هفتهٔ قبل');
  await click('هفتهٔ بعد')
  await nav('آزمون');
  await see('آزمون کوتاه');
  await shot('tests')
  await page.getByText('آزمون کوتاه').first().click()
  await click('شروع آزمون');
  await click('نشان‌گذاری')
  await page.keyboard.press('1');
  await click('سؤال بعد');
  await page.keyboard.press('2')
  await see('ذخیره شد');
  await shot('taking');
  await page.reload()
  await click('بررسی و تحویل');
  await see('۱ سؤال بی‌پاسخ');
  await shot('blanks')
  await click('تحویل نهایی');
  await see('پاسخ درست');
  await shot('review')
  await nav('پیشرفت');
  await click('۳۰ روز');
  await see('زمان مطالعه');
  await shot('progress')
  await nav('گفتگو');
  await field('پیام').fill('آزمون رو دادم.');
  await click('ارسال پیام');
  await see('آزمون رو دادم.');
  await shot('chat')
  await nav('حساب');
  await see('دستگاه‌ها');
  await shot('account')
  await page.getByRole('combobox', {name: 'نور برگه', exact: true}).selectOption('night')
  await nav('امروز');
  await see('آزمون‌های باز');
  await shot('today-night')
  await enter('consultant');
  await shot('overview');
  await narrow('overview')
  await click('پذیرش');
  await button('پذیرش').waitFor({state: 'hidden'})
  await field('جست‌وجو').fill('رها');
  await link('رها نیک‌پی')
  await see('افزودن کار');
  await shot('planner');
  await narrow('planner')
  await click('افزودن کار');
  await page.getByRole('combobox', {name: 'درس', exact: true}).selectOption({index: 1})
  await field('یادداشت').fill('مرور نکات');
  await shot('edit')
  await nav('گفتگو');
  await see('ارسال پیام');
  await nav('برنامه');
  await click('افزودن کار')
  assert.equal(await page.getByRole('textbox', {name: 'یادداشت'}).inputValue(), 'مرور نکات')
  await click('ذخیرهٔ برنامه')
  await see('مرور نکات')
  const added = page.locator('article').filter({hasText: 'مرور نکات'}).first()
  await added.getByText('بالاتر').click()
  await page.waitForTimeout(300)
  await added.getByText('تکرار').click()
  await page.getByText('مرور نکات', {exact: true}).nth(1).waitFor()
  await added.getByText('حذف').click()
  await page.getByText('مرور نکات', {exact: true}).nth(1).waitFor({state: 'hidden'})
  await added.getByText('ویرایش').click()
  await page.getByRole('combobox', {name: 'روز', exact: true}).selectOption({index: 1})
  await click('ذخیرهٔ برنامه')
  await click('هفتهٔ بعد')
  await click('کپی هفتهٔ قبل')
  await page.locator('.planner article').first().waitFor()
  await nav('پیشرفت');
  await link('برنامهٔ مرور');
  await see('ذخیرهٔ برنامه');
  await shot('plan-review')
  await nav('گفتگو');
  await see('آزمون رو دادم.');
  await shot('coach-chat')
  await nav('آزمون');
  await link('ساخت آزمون')
  await field('عنوان آزمون').fill('آزمون فردا')
  await page.reload()
  assert.equal(await field('عنوان آزمون').inputValue(), 'آزمون فردا')
  await field('صورت سؤال').fill('دو به علاوه دو؟')
  for (const [i, n] of ['۴', '۵', '۶', '۷'].entries()) await field('گزینهٔ ' + ['۱', '۲', '۳', '۴'][i]).fill(n)
  await shot('draft');
  await click('پیش‌نمایش');
  await shot('preview');
  await click('ویرایش')
  await click('ذخیرهٔ پیش‌نویس');
  await click('انتشار آزمون');
  await click('برگرداندن به پیش‌نویس')
  await see('انتشار آزمون');
  await link('همهٔ آزمون‌ها');
  await page.getByText('آزمون کوتاه').first().click()
  await click('اصلاح کلید');
  await see('کلید اصلاح شده');
  await shot('correct')
  await enter('admin');
  await shot('users');
  await narrow('admin')
  await click('تأیید مشاور');
  await button('تأیید مشاور').waitFor({state: 'hidden'});
  await field('جست‌وجو').fill('پویان');
  await see('پویان سپهر ·')
  await click('بازنشانی رمز');
  await see('رمز موقت');
  const temporary = await page.locator('.problem bdi').textContent()
  await click('بستن')
  await click('غیرفعال کردن');
  await click('فعال کردن');
  await button('غیرفعال کردن').waitFor()
  await page.getByRole('checkbox').first().check();
  await page.getByRole('combobox', {name: 'مشاور جدید', exact: true}).selectOption({label: 'نیما پرتو'})
  await click(/انتقال .* دانش‌آموز/);
  await button(/انتقال .* دانش‌آموز/).waitFor({state: 'hidden'})
  await nav('درس‌ها');
  await click('ریاضی و فیزیک');
  await see('زیرشاخه');
  await shot('tree')
  await click('بایگانی');
  await click('بازگردانی')
  await nav('رویدادها');
  await see('ویرایش درس');
  await shot('audit')
  await nav('حساب');
  await page.getByRole('combobox', {name: 'نور برگه', exact: true}).selectOption('day')
  await nav('کاربرها');
  await see('جست‌وجو');
  await shot('users-day')
  if (server) {
    await logout()
    await signIn('student7', temporary)
    await see('برای ادامه رمزت رو عوض کن')
    await shot('forced')
    await page.locator('[name=current]').fill(temporary)
    await page.locator('[name=password]').fill(password)
    await click('تغییر رمز')
    await see('آزمون‌های باز')
    await logout()
    for (const [role, name] of [['مشاور', 'mentor.new'], ['دانش‌آموز', 'pupil.new']]) {
      await click('ثبت‌نام ' + role)
      await field('نام و نام خانوادگی').fill('بهار سپید')
      await field('نام کاربری').fill(name)
      await page.locator('[name=password]').fill(password)
      if (role === 'دانش‌آموز') {
        await field('کد مشاور').fill('CAPTAIN')
        await click('بررسی کد');
        await see('مشاور شما')
      }
      await click('ثبت‌نام و ورود')
      await see('منتظر تأیید هستی')
      await shot('pending-' + name)
      await logout()
    }
    await enter('consultant')
    await click('رد درخواست')
    await button('رد درخواست').waitFor({state: 'hidden'})
    await logout()
    await signIn('pupil.new')
    await see('درخواستت پذیرفته نشد')
    await shot('declined')
    await field('کد مشاور').fill('CAPTAIN');
    await click('بررسی کد');
    await click('ارسال درخواست')
    await see('منتظر تأیید هستی')
  }else {
    await click('بازنشانی')
    await see('برنامهٔ این هفته')
  }
  assert.deepEqual(issues, [])
}finally {for (const close of cleanup.reverse()) await close()}
