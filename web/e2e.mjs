// Walks through the app as admin, consultant and student in a headless browser.
//   node e2e.mjs demo [url]   the demo build (dist-demo, or a published one)
//   node e2e.mjs server       the real server with a temporary database (needs dist)
// Set PW_CHROMIUM_PATH to a Chromium. Add --mobile for a phone-sized screen.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const mobile = args.includes('--mobile');
const [mode = 'demo', givenUrl] = args.filter((a) => !a.startsWith('--'));
const server = mode === 'server';
const shots = `shots/${mode}${mobile ? '-mobile' : ''}`;
mkdirSync(shots, { recursive: true });

const cleanup = [];
const PASSWORD = `Aa1${randomBytes(9).toString('hex')}`;
let url = givenUrl;
if (server) {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const mongo = await MongoMemoryServer.create();
  cleanup.push(() => mongo.stop());
  const cwd = fileURLToPath(new URL('../server', import.meta.url));
  const env = { ...process.env, MONGO_URI: mongo.getUri('captain'), JWT_SECRET: randomBytes(32).toString('hex'), PORT: '3066', ADMIN_PASSWORD: PASSWORD };
  for (const script of ['create-admin', 'seed']) {
    // not spawnSync: it would stop this process from reading MongoDB's output, and MongoDB waits for that
    const [code] = await once(spawn('node', [`scripts/${script}.js`], { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }), 'exit');
    assert.equal(code, 0, script);
  }
  const child = spawn('node', ['src/index.js'], { cwd, env, stdio: ['ignore', 'pipe', 'inherit'] });
  cleanup.push(async () => {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  });
  const [code] = await Promise.race([once(child.stdout, 'data').then(() => [null]), once(child, 'exit')]);
  assert.equal(code, null, 'the server did not start');
  url = 'http://127.0.0.1:3066/';
} else if (!url) {
  const { preview } = await import('vite');
  const p = await preview({ build: { outDir: 'dist-demo' }, preview: { host: '127.0.0.1', port: 3067 }, base: process.env.BASE ?? '/' });
  cleanup.push(() => p.close());
  url = p.resolvedUrls.local[0];
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const context = await browser.newContext(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 850 } });
const page = await context.newPage();
page.setDefaultTimeout(10_000);
const problems = [];
let expected = 0; // failed requests that a step causes on purpose
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && !(expected && m.text().includes('Failed to load resource') && expected--) && problems.push(m.text()));

const button = (name, exact = true) => page.getByRole('button', { name, exact });
const link = (name) => page.getByRole('link', { name, exact: true });
const field = (name) => page.getByLabel(name, { exact: true });
const see = (text) => page.getByText(text).first().waitFor();
const tab = (name) => page.getByRole('navigation', { name: 'بخش‌ها', exact: true }).getByRole('link', { name, exact: true }).click();
async function shot(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(name === 'welcome' ? 1700 : 200);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(wide <= 0, `${name}: the page is ${wide}px too wide`);
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

const accounts = { admin: 'admin', consultant: 'e2e.advisor', student: 'e2e.student' };
async function enter(role) {
  if (await page.locator('.shell').count()) {
    await page.locator('.me').click();
    await button('خروج از حساب').click();
  }
  if (!server) await button({ admin: /^مدیر/, consultant: /^مشاور/, student: /^دانش‌آموز/ }[role], false).click();
  else {
    await field('نام کاربری').fill(accounts[role]);
    await field('رمز').fill(PASSWORD);
    await button('وارد شو').click();
  }
  await page.locator('.shell').waitFor();
}
async function register(role, name, code) {
  await page.goto(`${url}#/register${role === 'consultant' ? '/consultant' : ''}`);
  if (code) await field('کد مشاور').fill(code);
  await field('نام و نام خانوادگی').fill(name);
  await field('تلفن همراه').fill('۰۹۱۲۰۰۰۰۰۰۰');
  await field('نام کاربری').fill(accounts[role]);
  await field('رمز').fill('weak');
  expected += 1;
  await button('ثبت‌نام کن').click();
  await see('رمز باید دست‌کم ۸ نویسه باشد.');
  await field('رمز').fill(PASSWORD);
  if (role === 'student') await shot('register');
  await button('ثبت‌نام کن').click();
  await page.locator('.shell').waitFor();
}

try {
  await page.goto(url);
  await page.locator('.entry h2').waitFor();
  await shot('welcome');
  let student = 'آرش رستگار';
  if (server) {
    student = 'دانش‌آموز آزمایشی';
    await register('consultant', 'مشاور آزمایشی');
    const code = await page.locator('.code').innerText();
    await see('هنوز دانش‌آموزی نداری');
    await page.locator('.me').click();
    await button('خروج از حساب').click();
    await register('student', student, code);
    await see('هنوز برنامه‌ای نداری');
  }

  // admin
  await enter('admin');
  await button(/ریاضی و فیزیک/, false).first().click();
  await button(/^۱۲/, false).click();
  await field('کتاب تازه').fill('هندسه ۳');
  await button('افزودن کتاب').click();
  await button(/^هندسه ۳/, false).waitFor();
  await shot('admin-curriculum');
  expected += server ? 1 : 0;
  await button('حذف حسابان ۲').click();
  await see('این مورد زیرمجموعه دارد');
  await button('حذف هندسه ۳').click();
  await button(/^هندسه ۳/, false).waitFor({ state: 'detached' });
  await tab('کاربران');
  await see(student);
  await shot('admin-users');

  // consultant: plan, test, message
  await enter('consultant');
  await see(student);
  await shot('students');
  await page.getByRole('link', { name: new RegExp(student) }).click();
  await button('افزودن کار به جمعه').waitFor();
  const before = await page.locator('.tasks > li').count();
  await button('افزودن کار به جمعه').click();
  await page.locator('.add-task select').selectOption({ label: 'معادلات مثلثاتی' });
  await page.locator('.add-task input[name=time]').fill('۸۰');
  await button('اضافه کن').click();
  await button('افزودن کار به شنبه').click();
  await shot('planner');
  await button('اضافه کن').click();
  await button('ذخیره‌ی برنامه').click();
  await see('برنامه ذخیره شد.');
  assert.equal(await page.locator('.tasks > li').count(), before + 2);
  await link('آزمون‌ها').click();
  await link('آزمون تازه').click();
  await field('عنوان آزمون').fill('آزمون کوتاه');
  await field('متن سؤال ۱').fill('حاصل ۲ + ۲ چند است؟');
  for (const [i, v] of ['۳', '۴', '۵', '۶'].entries()) await field(`گزینه‌ی ${'۱۲۳۴'[i]}`).fill(v);
  await page.getByLabel('گزینه‌ی ۲ درست است').check({ force: true });
  await shot('new-test');
  await button('ساختن آزمون').click();
  await page.getByRole('link', { name: /آزمون کوتاه/ }).waitFor();
  await link('پیشرفت').click();
  await see('برنامه‌ی این هفته');
  await shot('progress');
  await link('پیام بده').click();
  await field('متن پیام').fill('برنامه‌ی این هفته آماده است.');
  await button('بفرست').click();
  await see('برنامه‌ی این هفته آماده است.');

  // student: tick, study, test, chat
  await enter('student');
  const friday = page.locator('.row').last();
  await friday.getByText('معادلات مثلثاتی').click();
  await friday.locator('li.done').first().waitFor();
  const counts = friday.locator('li', { hasText: 'معادلات مثلثاتی' }).locator('.counts input');
  await counts.first().fill('۱۵');
  await counts.last().fill('۹');
  expected += server ? 1 : 0;
  await button('ثبت نتیجه').click();
  await see('جمع درست و غلط از تعداد تست‌ها بیشتر است.');
  await counts.last().fill('3');
  await button('ثبت نتیجه').click();
  await button('ثبت نتیجه').waitFor({ state: 'detached' });
  await page.reload();
  await see('برنامه‌ی هفته');
  assert.equal(await counts.first().inputValue(), '۱۵');
  await shot('week');
  await tab('مطالعه');
  const todayRow = page.locator('.row.today');
  const more = todayRow.getByRole('button', { name: 'یکی بیشتر، تعداد باکس‌ها' });
  const boxes = todayRow.locator('.bubbles button');
  await more.waitFor();
  const total = await boxes.count();
  for (let i = 1; i <= 2; i++) {
    await more.click();
    await boxes.nth(total + i - 1).waitFor();
  }
  await boxes.nth(total + 1).click();
  await page.waitForFunction((n) => document.querySelectorAll('.row.today .bubble.on').length === n, total + 2);
  await shot('study');
  await tab('آزمون');
  await shot('tests');
  await page.getByRole('link', { name: /آزمون کوتاه/ }).click();
  await button('تحویل آزمون').click();
  await see('۱ سؤال بی‌پاسخ مانده.');
  await button('برگشت').click();
  await page.locator('.question .check').nth(1).click();
  await shot('take-test');
  await button('تحویل آزمون').click();
  await page.getByRole('dialog').getByRole('button', { name: 'تحویل آزمون' }).click();
  await see('نتیجه ۱۰۰٪');
  await shot('review');
  await tab('گفتگو');
  await see('برنامه‌ی این هفته آماده است.');
  await shot('chat');

  // a message reaches another open window without a reload
  const other = server ? await browser.newContext() : context;
  if (server) await other.addInitScript((s) => localStorage.setItem('captain-session', s), await page.evaluate(() => localStorage.getItem('captain-session')));
  const second = await other.newPage();
  await second.goto(`${url}#/chat`);
  await second.getByText('برنامه‌ی این هفته آماده است.').first().waitFor();
  await second.waitForTimeout(800);
  await field('متن پیام').fill('ممنون، شروع می‌کنم.');
  await button('بفرست').click();
  await second.getByText('ممنون، شروع می‌کنم.').waitFor();
  await second.close();

  if (server) {
    await page.locator('.me').click();
    await field('رمز فعلی').fill('Wrong12345');
    await field('رمز تازه').fill(`${PASSWORD}x`);
    expected += 1;
    await button('عوض کردن رمز').click();
    await see('رمز فعلی اشتباه است.');
    await field('رمز فعلی').fill(PASSWORD);
    await field('رمز تازه').fill(`${PASSWORD}x`);
    await button('عوض کردن رمز').click();
    await see('رمز عوض شد');
    await shot('account');
  }
  assert.deepEqual(problems, []);
  console.log(`${mode}${mobile ? ' (mobile)' : ''}: OK`);
} catch (error) {
  await page.screenshot({ path: `${shots}/failed.png`, fullPage: true });
  console.error(error, problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  for (const stop of cleanup.reverse()) await stop();
}
process.exit();
