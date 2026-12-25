# Captain "deck" redesign

## Intent
A modern, calm, fully responsive front end (mockup "د: عرشهٔ کاپیتان", softer colours) plus the
most requested missing features, without weakening the tested API.

## Approaches considered
- **A. New front end, stronger existing back end** (chosen): keeps security and concurrency tests.
- B. Rewrite on a new framework and database: discards tested behaviour for little user gain.
- C. Restyle only: leaves the feature gaps.

## This change
1. Design tokens (dark and light), app shell: sidebar on wide screens, tab bar on phones.
2. Today page: bubble-ring study timer, task cards, day journey, study streak.
3. Better charts, roomier week and advisor screens.
4. Advisor shares a week's plan or a test with several students at once.
5. Admin summary numbers.
6. Installable app (manifest and service worker; API responses are never cached).

## Not in this change
Images and formulas in questions, push notifications, several server instances,
self-service password recovery, parent access, PDF reports.

## Rules
Existing accessible names stay, so the browser walkthrough keeps passing. The demo back end
matches the real API (contract test).
