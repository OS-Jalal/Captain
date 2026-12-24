# Captain · کاپیتان

[![CI](https://github.com/OS-Jalal/Captain/actions/workflows/ci.yml/badge.svg)](https://github.com/OS-Jalal/Captain/actions/workflows/ci.yml)

Study planning for students and their advisors, in Persian. The advisor plans the week and writes
tests; the student fills in the bubbles; both see how it is going.

**[Open the demo](https://os-jalal.github.io/Captain/)** · [فارسی](README.fa.md)

![The first page, drawn like an exam answer sheet](docs/media/welcome.png)

| Weekly plan | Advisor's students |
| --- | --- |
| ![Weekly plan of a student](docs/media/week.png) | ![Students and their progress](docs/media/students.png) |

The demo needs no account and no server: sample data lives in your own browser.

## What it does

- **Students** tick off tasks, record right and wrong answers, log daily study boxes, take tests and
  chat with their advisor.
- **Advisors** plan each day from the curriculum, write multiple-choice tests that grade themselves
  and follow each student's progress. Students join with the advisor's code.
- **Admins** manage subjects, books, chapters and lessons, and disable accounts.

Built with React, TypeScript and Vite in `web/`, and Node.js, Express 5, MongoDB (Mongoose 9) and
Socket.IO in `server/`.

## Run it

With Docker, put a `JWT_SECRET` of at least 32 characters in a file named `.env`, then:

```
docker compose up --build
```

Without Docker you need Node.js 22.12 or newer and a MongoDB. Copy `.env.example` to `.env`, fill it
in, then:

```
npm ci
npm run build
npm start            # http://localhost:3000
```

Set `ADMIN_PASSWORD` in the environment and run `npm run create-admin` to create the admin account
(the username is `admin` unless you set `ADMIN_USERNAME`). `npm run seed` fills an empty database with
a small curriculum, an advisor and a student, and prints their password once.

For development, run `npm run dev:server` and `npm run dev:web` in two terminals.

## Security

- Every request is validated, and students and advisors only reach their own data.
- Passwords are hashed with bcrypt. Changing one needs the current password and ends other sessions.
- Correct answers are not sent to a student before the test is submitted.
- Live messages need a signed-in connection, and only the two people in a chat receive them.
- Sign-in and registration are rate limited.

Anyone can register as an advisor; an admin can disable accounts. The session token is kept in the
browser's local storage. Put the server behind HTTPS and set `TRUST_PROXY` to the number of proxies.

## Tests

```
npm test                                # API tests with a temporary MongoDB
npm run build && npm run build:demo
cd web && node e2e.mjs server           # the whole app in a headless browser
```

`e2e.mjs` needs a Chromium: set `PW_CHROMIUM_PATH`. The first test run downloads a MongoDB binary.

## API

Send `Authorization: Bearer <token>` with everything except registration and sign-in.

| Request | Who | Body or query |
| --- | --- | --- |
| `POST /api/auth/register/consultant` | anyone | `name, username, phone, gender, gradeNumber, major, password` |
| `POST /api/auth/register/student` | anyone | the same, `consultantCode` and optional `branch` |
| `POST /api/auth/login` | anyone | `username, password` |
| `GET`, `PUT /api/users/profile` | all | `name, phone` |
| `PUT /api/password` | all | `currentPassword, newPassword` |
| `GET /api/users`, `PATCH /api/users/:id` | admin | `active` |
| `GET /api/curriculum` | all | |
| `GET /api/{level}` | all | parent filter, such as `?bookId=` |
| `POST`, `PUT`, `DELETE /api/{level}[/:id]` | admin | `name`, `number` or `title`, and the parent id |
| `GET /api/consultants/students` | consultant | |
| `GET /api/progress/:studentId` | student, consultant | |
| `GET /api/schedules/:studentId` | student, consultant | |
| `POST /api/schedules` | consultant | `studentId, schedules[{day, tasks[{id?, bookId, lessonId, time, testCount}]}]` |
| `PUT /api/schedules/update-task` | student | `scheduleId, taskId, completed, correctAnswers, wrongAnswers` |
| `POST /api/tests` | consultant | `title, studentId, questions[{question, options, correctAnswer}]` |
| `GET /api/tests/student/:studentId` | consultant | |
| `GET /api/tests/my-tests`, `POST /api/tests/submit` | student | `testId, answers` (`null` for blank) |
| `GET`, `PUT /api/daily-study` | student | `date, completedBoxes, totalBoxes` |
| `GET`, `POST /api/chats` | student, consultant | `studentId` (consultants) |
| `GET /api/chats/:chatId/messages` | student, consultant | `?before=` |
| `POST /api/chats/message` | student, consultant | `chatId, message` |

The levels are `categories`, `grades`, `books`, `chapters`, `lessons` and `subtopics`. Connect to
Socket.IO with `auth: { token }` and listen for `messageReceived`.

Version 2 changed the data model, and there is no migration from a version 1 database.

## People

Made by [Ali Asghar Jalalieh](https://github.com/OS-Jalal), with contributions from
[Erfan Sadeghi](https://github.com/erfan-sadeghiii).

## Licence

All rights reserved; see [LICENSE](LICENSE). The fonts, Vazirmatn and Lalezar, are under the SIL Open
Font License 1.1.
