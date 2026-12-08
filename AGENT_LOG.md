# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->
## 2026-10-21 · Session 1
 - Goal: To connect my MCP server to Gemini CLI and check if it picks the right tool without being told it's name
 - Delegated: I asked "What does lecture 7 cover?"
 - Checkpoints: check.mjs showed 12/12 before connecting
 - Went wrong: Sign in with Google fell through to an API key prompt, and the auto model hung for a long time so i switched it to gemma-4-31b-it, which worked
 - Changed by hand: Nothing in the code, i only changed the model

## 2026-10-21 · Session 2
 - Goal: To change the description of a tool and see if the model chooses to use the tool or not
 - Delegates: I asked "What does lecture 7 cover?"
 - Checkpoints: check.mjs showed 12/12 before connecting and /mcp desc to confirm that the vague description was loaded
 - Went wrong: Nothing
 - Changed by hand:I changed the description of find_lecture to “Gets some info about lectures.”, and then restored the good one after the experiment

## 2026-12-07 · Build slice 1
- Goal: sign-in and the upcoming events list, per SPEC.md slice 1
- Delegated: plan, migration, seed, sign-in, session middleware, events API and page
- Checkpoints: read the plan and corrected it; read every write prompt; opened the database; curl signed out
- Went wrong: hardcoded session secret fallback, dropped token expiry, /events.html reachable signed out, UTC date for "today"
- Changed by hand: fixed each of those; chose Node/Express/SQLite as the stack (an earlier C#/.NET attempt was replaced)

## 2026-12-07 · Exercise 3 plan
- Goal: a reviewed plan for registering and cancelling sessions, no code
- Autonomy: the agent works alone within one step of the plan; I read the diff before every commit
- Checkpoints: plan review before any code, npm test green before each commit, a permission prompt for everything in "Always ask before"
- Delegated: planning, migration, service, endpoints, authorization, UI, first drafts of tests
- Went wrong: the first plan had no migration, put the 403 checks in the routes and cancelled by user and event (which made AC-29 impossible). During the build the agent put the duplicate and capacity rules into the data layer, used a wrong column name (created_at) in a test, tried to rewrite the server start-up condition in server.js, and tried to run git restore on my USAGE.md. The confirmation message disappeared right after it was shown, and no test caught it. My first two attempts to prove that the tests bite failed for the wrong reason (I commented out too much, so the code crashed instead of the rules failing).
- Changed by hand: reviewed the plan in two rounds (see "Changed in review"), refused the data-layer rules and asked for three small transaction helpers instead, refused the server.js and USAGE.md edits, had the success-message fix applied, and repeated the "tests bite" check by commenting out only the rule checks (10 tests failed with assertion errors, then 30 passed after git restore). Wrote the architecture note and checked the status codes with curl myself.

Revised Plan: Slice 2 - Register for and Cancel a Session

  1. Files to Create or Change
   - Create: migrations/002_registration_unique.sql (UNIQUE(user_id, event_id)).
   - Create: src/data/registrations.js (SQL queries: insert in BEGIN IMMEDIATE, find by id, find by user/event, count, delete).
   - Create: src/services/registrations.js (Service with injected now = new Date(), typed errors NotFound, NotAllowed, Conflict, Europe/Sofia deadline rule via Intl.DateTimeFormat).
   - Create: src/routes/registrations.js (HTTP endpoints POST /api/events/:id/registrations & DELETE /api/registrations/:id, checking !req.user for 401 and mapping service errors).
   - Create: test/registrations.service.test.js (Unit tests for service logic, written first).
   - Create: test/registrations.api.test.js (Integration API tests for AC-22 to AC-30, AC-32, including AC-27 401 and 404 for missing registration id on DELETE, with titles starting with AC id).
   - Create: test/events.ui.test.js (Static test verifying AC-31 in public/events.html).
   - Change: src/server.js (Mount registration routes).
   - Change: public/events.html (Add register/cancel UI elements, states, errors, success confirmations).

  2. Migration
   - migrations/002_registration_unique.sql:

   1   CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_user_event ON registrations(user_id, event_id);

  3. Endpoints & Status Codes
   - POST /api/events/:id/registrations: 201 (success), 401 (no user / AC-27), 403 (club owner / AC-32), 404 (missing event / AC-26), 409 (full / AC-23, duplicate / AC-24, closed / AC-25).
   - DELETE /api/registrations/:id: 204 (success / AC-28), 401 (no user), 403 (other student / AC-29), 404 (missing registration id), 409 (closed / AC-30).

  4. Service Rules & Order
   - Register: 1. Event exists (404), 2. Student role (403), 3. Deadline (409), 4. Duplicate (409), 5. Capacity & insert in BEGIN IMMEDIATE transaction (409 if full).
   - Cancel: 1. Find by id (404), 2. Belongs to user (403), 3. Deadline (409), 4. Delete (204).
   - Deadline: Friday 18:00 (Europe/Sofia) of prior week, calculated using Intl.DateTimeFormat.

  5. Step-by-Step Implementation & Commits
   1. Step 1 (Migration + Data Layer): Add migrations/002_registration_unique.sql and src/data/registrations.js. Commit.
   2. Step 2 (Service Tests First): Create test/registrations.service.test.js and observe failing tests. Commit.
   3. Step 3 (Service Implementation): Implement src/services/registrations.js until service tests pass. Commit.
   4. Step 4 (Routes + Server + API Tests): Implement src/routes/registrations.js, update src/server.js, and add test/registrations.api.test.js. Commit.
   5. Step 5 (UI + Static AC-31 Test): Update public/events.html and add test/events.ui.test.js. Commit.

- Changed in review: the first plan had no migration, so I added 002 with a unique index on (user_id, event_id) as the backstop for AC-24. The role and ownership checks were in the routes, so I moved them into the service, which now throws typed errors; the routes only map them to status codes. Cancellation looked up the registration by user and event, which made AC-29 impossible (it would return 404), so I changed it to DELETE /api/registrations/:id. I added an injected clock for the deadline and a transaction for the capacity race. In the second round I added API tests, which the plan had missed, and split the steps so each can be committed on its own. I also removed a coverage step and an edit to SPEC.md that I do by hand.

## What the agent did that I did not ask for
- Step 1: added findEventById to src/data/events.js. I allowed this in the prompt ("if it does not exist"), and I kept it.
- Step 3: wrote registerWithCapacityTransaction in src/data/registrations.js, with the duplicate check, the capacity check and custom error codes. These are business rules, so I refused it and asked for beginImmediate, commit and rollback only; the rules now live in src/services/registrations.js.
- Step 4: the first API test inserted into a column called created_at; the real column is registered_at. I had it fixed.
- Step 4: it edited src/server.js to start listening only when process.argv[1] matches the file. The existing NODE_ENV check already did the job, so I refused the edit; server.js has only the import and the setupRegistrationRoutes(app) line.
- Step 4: it ran npm test before writing anything, which I had not asked for. It was harmless and I allowed it once.
- Step 4: it asked to run git restore USAGE.md, which would have deleted my own rows. I refused.
- Step 5: it touched src/data/events.js, src/services/events.js and src/routes/events.js to pass my_registration_id to the page. I asked for this in the prompt and read the diffs before allowing each one.
- Step 5: it hid the success message inside loadEvents, so the confirmation was never visible. I found it in the browser and had it fixed.
- Tests: the API tests use fixed dates (2030-06-03 for open sessions and 2025-01-06 for closed ones), so the open-session tests will stop working after 2030. The static UI test only checks that strings exist in events.html; it would not have caught the disappearing message.
- Known limitation I left: the deadline check uses now > deadline, so exactly 18:00:00 is still open.
- Dependencies: none added. Migration 001 was not edited.