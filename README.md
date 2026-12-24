<div dir="rtl">

# Captain

بک‌اند یک سامانه‌ی مشاوره و برنامه‌ریزی درسی: مشاور برای دانش‌آموزهایش برنامه‌ی هفتگی و آزمون می‌سازد،
دانش‌آموز مطالعه‌ی روزانه‌اش را ثبت می‌کند و دو طرف با هم چت می‌کنند.

**ابزارها:** Node.js، Express، MongoDB (Mongoose)، Socket.IO، JWT

> **وضعیت: در حال توسعه.** قبل از استفاده‌ی واقعی، بخش «مشکلات شناخته‌شده» را بخوان.

## اجرا

به Node.js 22 و یک MongoDB نیاز دارد. با Node 26 اجرا نمی‌شود، چون یکی از وابستگی‌ها قدیمی است.

</div>

```
npm ci
npm start
```

<div dir="rtl">

قبل از اجرا یک فایل `.env` بساز. این فایل نباید وارد گیت شود.

| متغیر | توضیح |
|---|---|
| `MONGO_URI` | آدرس اتصال به MongoDB |
| `JWT_SECRET` | کلید امضای توکن‌ها؛ با `node utils/generateSecret.js` بساز |
| `PORT` | پورت سرور، پیش‌فرض 3000 |
| `NODE_ENV` | روی سرور واقعی `production` |
| `CORS_ORIGINS` | دامنه‌های مجاز با ویرگول؛ در حالت `production` لازم است |

## نقش‌ها

- **admin:** دسته‌بندی، پایه، کتاب، فصل، درس و ریزمبحث می‌سازد. مسیری برای ساختن اولین مدیر وجود ندارد و
  نقشش باید در دیتابیس تنظیم شود.
- **consultant:** برای دانش‌آموزهای خودش برنامه و آزمون می‌سازد.
- **student:** برنامه‌اش را می‌بیند، آزمون می‌دهد و مطالعه‌اش را ثبت می‌کند.

## API

به‌جز ثبت‌نام و ورود، همه‌ی درخواست‌ها هدر `Authorization: Bearer <token>` می‌خواهند. توکن ۳۰ روز معتبر است.

| درخواست | دسترسی | بدنه یا پارامتر |
|---|---|---|
| `POST /api/auth/register/consultant` | عمومی | `name, username, phone, gender, gradeNumber, major, password` |
| `POST /api/auth/register/student` | عمومی | موارد بالا و `branch, consultant` |
| `POST /api/auth/login` | عمومی | `username, password` |
| `GET /api/users/profile` | همه | |
| `PUT /api/users/profile` | همه | `name, phone, password` |
| `PUT /api/password` | همه | `currentPassword, newPassword` |
| `GET, POST /api/categories` | خواندن: همه، ساختن: admin | `name` |
| `GET, POST /api/grades` | خواندن: همه، ساختن: admin | `number, categoryId` |
| `GET, POST /api/books` | خواندن: همه، ساختن: admin | `title, gradeId`، فیلتر `?gradeId=` |
| `GET, POST /api/chapters` | خواندن: همه، ساختن: admin | `title, bookId`، فیلتر `?bookId=` |
| `GET, POST /api/lessons` | خواندن: همه، ساختن: admin | `title, bookId` |
| `GET, POST /api/subtopics` | خواندن: همه، ساختن: admin | `title, lessonId`، فیلتر `?lessonId=` |
| `GET /api/consultants/students` | consultant | |
| `GET /api/consultants/students/:studentId/progress` | consultant | |
| `GET /api/progress/:studentId` | consultant | |
| `POST /api/schedules` | consultant | `studentId, schedules[{day, tasks[{bookId, lessonId, time, testCount}]}]` |
| `GET /api/schedules/:studentId` | همه، با بررسی مالکیت | |
| `PUT /api/schedules/update-task` | student | `scheduleId, taskId, completed` |
| `POST /api/tests` | consultant | `title, studentId, questions[{question, options, correctAnswer}]` |
| `POST /api/tests/submit` | student | `testId, answers` |
| `GET /api/tests/student/:studentId` | consultant | |
| `GET /api/tests/my-tests` | student | |
| `GET, PUT /api/daily-study` | student | `date, completedBoxes, totalBoxes` |
| `GET, POST /api/chats` | همه | `participantIds` |
| `POST /api/chats/message` | همه | `chatId, message` |

- `gender`: یکی از `male` و `female`
- `gradeNumber`: یکی از 10، 11 و 12
- `major`: یکی از `Mathematics`، `Experimental` و `Humanities`
- `correctAnswer` و `answers` شماره‌ی گزینه‌اند و از صفر شروع می‌شوند.

**چت زنده (Socket.IO):** رویدادهای `joinChat` با `{chatId}` و `newMessage` با `{chatId, message}` را بفرست؛
پیام‌ها با `messageReceived` می‌رسند.

## مشکلات شناخته‌شده

- ساخت کتاب، فهرست پایه‌ها، ساخت درس و ساخت برنامه‌ی هفتگی خطای 500 می‌دهند، چون مدل‌ها با کنترلرها هماهنگ نیستند.
- گزارش `GET /api/progress/:studentId` همیشه خطای 404 می‌دهد.
- نتیجه‌ی اعتبارسنجی ورودی‌ها بررسی نمی‌شود، پس رمز ضعیف و داده‌ی نادرست پذیرفته می‌شود.
- دسترسی به چت محدود نیست و Socket.IO ورود کاربر را بررسی نمی‌کند.
- دانش‌آموز پیش از ارسال پاسخ، گزینه‌ی درست را در پاسخ API می‌بیند.
- مسیر پروفایل، رمز را بدون پرسیدن رمز فعلی عوض می‌کند.
- اسکریپت `seed-curriculum` در `package.json` هست ولی فایلش وجود ندارد.

## مجوز

همه‌ی حقوق محفوظ است؛ متن کامل در [LICENSE](LICENSE).

</div>
