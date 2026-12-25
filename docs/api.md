# Captain v3 API

All paths below start with `/api`. Send JSON objects with `Content-Type: application/json`. GET and DELETE inputs are query parameters. A dash means no input. Successful responses use HTTP 200. OK means `{"ok":true}`. Unknown properties are invalid. The browser-safe `@captain/shared` package exports `schemas`, the corresponding `DTO` type map, constants and calculations.

Use the same origin for the SPA, API and socket. Send cookies and let the browser supply Origin. All unsafe requests require an exact Origin match with PUBLIC_URL and, when present, Sec-Fetch-Site equal to same-origin. A session cookie is HttpOnly, SameSite Strict and path /. HTTPS uses Secure and the name `__Host-captain`. HTTP uses `captain`. Idle expiry is seven days and absolute expiry is 30 days. Only authenticated HTTP activity renews idle expiry. Session renewal and student lastActivity are each persisted at most once every five minutes. Socket checks do not extend either timestamp.

Identifiers are lowercase 24-character hex strings. References contain IDs. Dates are Gregorian YYYY-MM-DD in Asia/Tehran. Timestamps are ISO UTC strings unless specified otherwise. Ranges include both endpoints and span 1–62 days. Weeks begin on Saturday. Optional values can be absent, and nullable fields may return null. All counts and minutes are integers. Scores and accuracies are percentages on a 100-point scale.

**Access** — Self means any signed-in user, including pending and declined users. All other authenticated routes require active status. Pair means the named student or their current consultant. A student supplies their own ID for `:student`. A consultant supplies an accepted student's ID. A disabled account cannot sign in. Admin access excludes private study and chat data.

Errors have `{code,message,fields?}`. Translate by code from `codes`. HTTP 400 covers INVALID (fields is an array of {field,code}), OPTION, PARENT, PASSWORD_USERNAME and PASSWORD_WRONG. HTTP 401 covers LOGIN_FAILED and UNAUTHENTICATED. HTTP 403 covers ORIGIN and PASSWORD_CHANGE. Missing and forbidden resources both give 404 NOT_FOUND. HTTP 409 covers STATE, COUNT, IN_USE, HAS_STUDENTS, HAS_RESULTS, TIMER_RUNNING, COPY_KEY, USERNAME_TAKEN and CONFLICT. Other responses include 413 TOO_LARGE, 429 LIMIT with Retry-After in seconds, and 500 INTERNAL. Keep X-Request-Id for troubleshooting.

## Accounts

Profile contains `{username,name,password,phone?,gender?,major?,gradeNumber?,branch?}`. Usernames use 3–30 lowercase letters, digits, dot or underscore and are normalized to lowercase. Passwords require 8 or more characters, at most 72 UTF-8 bytes, uppercase and lowercase Latin letters and a digit. They must exclude the username regardless of case. Gender is male or female. Major is Mathematics, Experimental or Humanities. Grade is 10, 11 or 12.

User is `{_id,username,name,role,status,disabled,forced,code?,consultant?,chat?,lastActivity?,createdAt,updatedAt}` plus supplied optional profile fields. Role is admin, consultant or student. Status is pending, active or declined. The consultant code belongs to consultants. The chat ID points to the current thread. Registration returns a pending user. Call login separately. A forced login allows only GET /me, password and logout until a different password is saved.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /health | Public | – | OK when MongoDB is connected, otherwise 503 with `{"ok":false}` |
| GET /lookup | Public | code | {name} |
| POST /register/consultant | Public | Profile | User |
| POST /register/student | Public | Profile plus code | User |
| POST /login | Public | {username,password} | User and new cookie |
| GET /me | Self | – | User |
| PATCH /me | Self | {name} | User with updated display name (1–80 trimmed characters) |
| POST /password | Self | {current,password} | User and new cookie, invalidates all previous sessions |
| GET /sessions | Self | – | Array of {_id,device,created,expires,current} |
| DELETE /sessions/:id | Self | – | OK |
| POST /logout | Self | – | OK and clear cookie |
| POST /logout-others | Self | – | OK |
| POST /request | Declined student | {code} | Pending User |
| POST /requests/:id | Consultant | {accept:boolean} for pending student ID | User |
| GET /admin/users | Admin | q?,role?,status?,disabled?,page? | {total,users:User[]} |
| GET /admin/audit | Admin | page? | Array of {_id,event,actor?,target?,at} newest first |
| POST /admin/users/:id/approve | Admin | – | Consultant User |
| POST /admin/users/:id/disable | Admin | {disabled:boolean} | OK |
| POST /admin/users/:id/reset | Admin | – | {password} shown once |
| POST /admin/transfer | Admin | {students:ID[],consultant:ID} | OK |

Search matches literal text in names and usernames. Pages start at 1 with 50 rows. Use true or false for disabled. Transfer up to 1000 distinct students to an enabled active consultant. Pending requests stay pending. Transfer all assigned students before disabling a consultant. Admins cannot disable themselves. Disabling and resetting passwords revoke sessions. Login budgets are 10 failures per username and address and 500 per address over 15 minutes. Lookup allows 60 per address in that period.

## Curriculum

Item is `{_id,level,title,parent?,archived}`. Levels in order are category, grade, book, chapter, lesson and subtopic. Use title also for the grade label. Only a category omits parent. The parent must be one level higher and the whole chain must be active for new assignments. Keep archived rows to resolve historical links.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /curriculum | Any active role | – | Item[] including archived |
| GET /curriculum/:id/usage | Admin | – | {children,tasks,tests} direct reference counts, including archived children |
| POST /curriculum | Admin | {level,title,parent?} | Item |
| PATCH /curriculum/:id | Admin | {title?,parent?,archived?} | Item |
| DELETE /curriculum/:id | Admin | – | OK or IN_USE with fields {children,tasks,tests} |

## Dated tasks

Assignment is `{date,order,lesson,subtopic?,minutes,questionCount,note?,test?}`. Minutes are 1–1440. Order and questionCount are nonnegative. Clear subtopic or test with null. A linked test belongs to this student and must be published or submitted. Task adds `{_id,student,done,correct,wrong,recorded,doneAt?}`. A result write marks recorded even when the counts are zero. The sum of correct and wrong cannot exceed questionCount.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /students/:student/tasks | Pair | from,to | Task[] ordered by date, order, ID |
| POST /students/:student/tasks | Consultant | Assignment | Task |
| PATCH /students/:student/tasks/:id | Consultant | Any nonempty subset of Assignment, including date or order | Task |
| PUT /students/:student/tasks/:id/result | Student | {done:boolean,correct,wrong} | Task |
| DELETE /students/:student/tasks/:id | Consultant | force=true optional | OK |
| POST /students/:student/tasks/:id/duplicate | Consultant | {date,order} | Task |
| POST /students/:student/tasks/copy-week | Consultant | {from,to,key} | {ids:ID[]} |

Copies have empty results. Use two different Saturday dates and a unique key of 1–100 characters per student. Reuse that key on retry to receive the same IDs. A recorded task needs force=true for deletion.

## Study time

Study is `{_id,student,date,task?,minutes,manual,running,ms,since?}`. Running indicates an open timer, including paused timers. Since is a Unix millisecond timestamp while counting and null while paused. Use shared `elapsed(ms,since)` to include the current interval. Finishing rounds elapsed time up to minutes, capped at 360, on the Tehran date of start. Only manual rows support deletion.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /students/:student/study | Pair | from,to | Study[] excluding open timer |
| POST /students/:student/study | Student | {date,minutes,task?} with 1–360 minutes | Study |
| DELETE /students/:student/study/:id | Student | – | OK |
| POST /timer/start | Student | {task?} | Study |
| POST /timer/pause | Student | – | Study |
| POST /timer/resume | Student | – | Study |
| POST /timer/finish | Student | – | Study |
| POST /timer/discard | Student | – | OK |

## Tests

Draft input is `{title,lesson?,due?,limit?,questions}` with 1–100 questions. Each is `{prompt,options:string[],correct,explanation?}` with 2–10 options. All option indices are **zero-based**. Limit is 1–1440 minutes after first start. Due is inclusive through the Tehran day. The earlier cutoff applies. Only draft create and replace accept up to 12 MiB. Other requests allow 64 KiB.

Test adds `{_id,student,state,startedAt?,deadline?,submittedAt?,date?,answers,corrected,score?}`. State is draft, published or submitted. Students never see drafts. Before start they get questionCount in place of questions. During the test they get prompt and options only. After submission they see the full questions, explanations and Score. Score is `{correct,wrong,total,plain,iranian}`. Plain counts correct over total. Iranian deducts 1/(option count − 1) per wrong answer before dividing by total. Blanks have no penalty.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /students/:student/tests | Pair | – | Test summaries with questionCount, omitting questions and answers |
| GET /students/:student/tests/:id | Pair | – | Test with role-specific visibility |
| POST /students/:student/tests | Consultant | Draft input | Test |
| PUT /students/:student/tests/:id | Consultant | Full draft input | Test |
| POST /students/:student/tests/:id/publish | Consultant | – | Test |
| POST /students/:student/tests/:id/withdraw | Consultant | – | Draft Test if all answers blank |
| POST /students/:student/tests/:id/start | Student | – | Open Test, repeated start preserves deadline |
| PUT /students/:student/tests/:id/answers | Student | {answers:(number or null)[]} | Open Test |
| POST /students/:student/tests/:id/submit | Student | – | Submitted Test |
| POST /students/:student/tests/:id/correct | Consultant | {key:number[]} | Rescored Test with corrected=true |

Autosave the complete array in question order, using null for unanswered questions. Overlapping saves are ordered by arrival at the API. A superseded save succeeds with the current answers while the test remains open. Await the final save before submission. Submission scores the last committed answers and closes the test to further writes. The server submits saved answers upon expiry, checked on access and every 30 seconds. On STATE refresh the test list. A corrected key must cover all questions.

## Reports

Period is `{from,to,planned,done,plannedMinutes,doneMinutes,studyMinutes,daily,correct,wrong,accuracy,scores,mastery}`. Task counts and assigned minutes use the task date. Study minutes come from completed timers and manual entries. Daily maps every date to minutes, including zeros. Practice accuracy is null with no answered questions. Scores are chronological `{date,lesson?,score:Score}` rows. Mastery lists `{lesson,correct,answers,accuracy}` weakest first, combining answered practice and test questions equally. Tests without lessons contribute only to scores.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /students/:student/progress | Pair | from,to | {current:Period,previous:Period} for adjacent equal periods |
| GET /today | Student | – | {date,streak,tasks:Task[],overdue:Task[],timer:Study or null,tests:Test[],unread} |
| GET /overview | Consultant | – | {pending:User[],students:Summary[]} |

Today includes unfinished work from the preceding seven days in overdue and published tests in tests. Summary is `{student:User,planned,done,studyMinutes,overdue,latest:Score or null,unread,reasons:string[],week:{_id,date,done}[]}`. streak counts consecutive days with study time or a finished task, ending today or yesterday. Planned, done and study minutes cover Saturday through Friday. Overdue counts unfinished tasks from the seven days before today, matching /today. Reasons are inactive after 72 hours without activity, overdue and falling when the latest plain score decreased. Read lastActivity on student.

## Sharing and numbers

| Route | Access | Input | Result |
| --- | --- | --- | --- |
| POST /share/week | Consultant | {student,from,students:ID[],key} | {students,tasks} |
| POST /share/test | Consultant | {student,test,students:ID[],publish} | {shared,skipped} |
| GET /admin/stats | Admin | – | {students,consultants,pending,planned,done,studyMinutes} |

from is a Saturday. Every student named must be the advisor's accepted student, or nothing is sent. A shared week keeps its dates and drops links to tests. Repeating a request with the same key adds nothing. A shared test is skipped for a student who already has it; publish false leaves a draft.

## Chat and socket events

Chat is `{_id,student,consultant,studentRead,consultantRead,seq,unread}`. Message is `{_id,chat,sender,clientId,text,task?,test?,position,at}`. A reassignment creates a new chat. Only the student retains read access to previous chats. Use the current User.chat to choose the writable thread.

| Method and path | Access | Input | Response |
|---|---|---|---|
| GET /chats | Student or consultant | – | Chat[] |
| GET /chats/:id/messages | Participant | before? or after? | Message[] |
| POST /chats/:id/messages | Current participant | {clientId,text,task?,test?} | Message |
| POST /chats/:id/read | Participant | {position} | OK |

Use at most one task or test reference belonging to this student. Client IDs are 1–100 characters and unique per chat and sender. Retries return the original message. Positions start at 1. Cursors are exclusive and mutually exclusive. Pages contain up to 50 ascending messages, defaulting to the latest 50. Read positions only advance. Unread counts exclude the caller's messages.

Connect Socket.IO on the same origin at `/socket.io/` with `transports: ['websocket']` after active login. The handshake uses the cookie and checks Origin and Sec-Fetch-Site. The server accepts no application events. Listen for **refresh** with no payload after new messages and request decisions. Refetch affected views through HTTP. On disconnect check /me and reconnect after session rotation. A pending user should poll /me.

## Operations

Reads take no application lock. Conditional writes, unique indexes, atomic counters and optimistic versions protect individual documents. Autosave ordering uses a timestamp with a process-local tie breaker.

Run one API process per database for the following checks, which use in-memory locks keyed by resource. Password hashing and comparison run outside the locks.

- Consultant eligibility during registration, requests and transfer shares a consultant lock with disabling.
- Decisions, transfer, current consultant writes and chat creation share a student lock. It also protects week copy retries and message deduplication, position allocation and insertion for the current thread.
- Curriculum deletion and updates coordinate with child, task and test writes by referenced item ID.
- Login issuance and credential changes coordinate by account. Socket delivery checks the session and current assignment under the corresponding session, account and student locks so revocation and transfer cannot race an emission.

Request logs include request ID, status, method, route template (null for unmatched or early failures) and durationMs. They omit raw paths and query strings.

Standalone MongoDB has no multi-document rollback. Transfer works per student and can be retried. Week copy persists its snapshot and resumes unfinished writes by key.

Supply environment variables externally using the names in .env.example. Use a canonical PUBLIC_URL origin without a trailing slash. Set TRUST_PROXY to the exact trusted hop count. The container runs the API. Serve the rebuilt SPA on the same origin and proxy /api and /socket.io including WebSocket upgrades. Run `npm run seed` only on an empty database before creating admins. It prints two generated passwords once. Run `npm run create-admin` with ADMIN_USERNAME and ADMIN_PASSWORD for each admin. Both scripts require MONGO_URI.
