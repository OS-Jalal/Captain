# Captain · کاپیتان

[![CI](https://github.com/OS-Jalal/Captain/actions/workflows/ci.yml/badge.svg)](https://github.com/OS-Jalal/Captain/actions/workflows/ci.yml)

Study planning for students and their advisors, in Persian. The advisor plans the week and writes
tests; the student fills in the bubbles; both see how it is going.

**[Open the demo](https://os-jalal.github.io/Captain/)** · [فارسی](README.fa.md)

![A student's week, drawn like an exam answer sheet](docs/media/week.png)

| Taking a test | Advisor's students |
| --- | --- |
| ![A question with its answer sheet](docs/media/test.png) | ![Students and their progress](docs/media/students.png) |

The demo needs no account and no server: sample data lives in your own browser.

## What it does

- **Students** see today's tasks and anything left over, keep a study streak, study with a timer, record right and wrong
  answers, take timed tests, follow their progress and ask their advisor about a task.
- **Advisors** plan real dates, copy a week, send a week or a test to several students at once, write multiple-choice tests that grade themselves, correct
  an answer key later, and see who needs attention. Students join with the advisor's code, and the
  advisor accepts them.
- **Admins** see the week's numbers, approve advisors, move students between advisors, reset passwords, manage subjects and
  read the audit log.

The web app fits phones, tablets and laptops, follows the device's light or dark setting and can
be installed to the home screen.

Built with React, TypeScript and Vite in `web/`, Node.js, Express 5, MongoDB (Mongoose 9) and
Socket.IO in `server/`, and rules shared by both in `shared/`.

## Run it

With Docker, put these in a file named `.env`:

```
MONGO_USER=captain
MONGO_PASSWORD=        # letters and digits only
PUBLIC_URL=http://localhost:3000
```

```
docker compose up --build
docker compose exec -e ADMIN_USERNAME=admin -e ADMIN_PASSWORD app npm run create-admin
```

The second command takes `ADMIN_PASSWORD` from your own environment.

Without Docker you need Node.js 22.18 or newer and a MongoDB. Set `MONGO_URI` and `PUBLIC_URL`, then:

```
npm ci
npm run build
npm run create-admin   # also needs ADMIN_USERNAME and ADMIN_PASSWORD
npm start              # http://localhost:3000
```

| Variable | Meaning |
| --- | --- |
| `MONGO_URI` | The database, such as `mongodb://localhost:27017/captain` |
| `PUBLIC_URL` | The exact address people open, without a path. Requests from other addresses are refused. |
| `PORT` | Default `3000` |
| `TRUST_PROXY` | Number of reverse proxies in front of the server, default `0` |

`npm run seed` fills an empty database with a small curriculum, an advisor and a student, and prints
their passwords once. For development, run `npm run dev:server` and `npm run dev:web` in two terminals.

## Security

- Sessions are random tokens in an `HttpOnly`, `SameSite=Strict` cookie, stored hashed. People can see
  their devices and sign them out, and changing a password ends every other session.
- Every request is validated, and requests from another origin are refused.
- Students and advisors only reach their own data. Advisors need an admin's approval.
- Correct answers are not sent to a student before the test is submitted, and the deadline is kept by
  the server.
- Sign-in and registration are rate limited, and account events go to an audit log.

Put the server behind HTTPS and set `TRUST_PROXY`. Run one server process: locks and live connections
are kept in memory.

## Tests

```
npm run typecheck && npm test           # rules, API and demo contract, with a temporary MongoDB
npm run build && npm run build:demo
cd web && node e2e.mjs server           # the whole app in a browser; add --mobile, or use demo
```

Set `PW_CHROMIUM_PATH` to use a particular Chromium. The first test run downloads a MongoDB binary.

The API is described in [docs/api.md](docs/api.md). Version 3 changed the data model, and there is no
migration from older databases.

## People

Made by [Ali Asghar Jalalieh](https://github.com/OS-Jalal), with contributions from
[Erfan Sadeghi](https://github.com/erfan-sadeghiii).

## Licence

All rights reserved; see [LICENSE](LICENSE). The fonts, Vazirmatn and Lalezar, are under the SIL Open
Font License 1.1.
