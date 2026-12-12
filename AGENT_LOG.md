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


## 2026-12-08 · Exercise 3: remaining spec
- Goal: build what SPEC.md and ex3.mjs still need after slice 2: tests for slice 1, the MCP tools and their services, then the model description feature, sign-in with Google and the owner screens
- Autonomy: the agent works alone within one step of a reviewed plan; I read every diff before commit
- Checkpoints: plan review before code, tests first and red before the code, npm test green before each commit, permission prompt for everything in "Always ask before"
- Delegated: tests, services, routes, MCP tools
- Went wrong (session 1, tests for slice 1): the first version of the AC-19 and AC-20 test only checks that strings exist in public/events.html, so it does not prove the loading and error states work. I kept it and recorded it as a static check.(session 2, tests for the services): the first test file inserted a name column that the users table does not have, used a deadline date that was wrong by a week in a comment, and had weak checks (an empty list would pass the "other owner" test). I rejected it twice and the third version was good enough to run red; (session 3, services): see the list in "What the agent did that I did not ask for".
- Changed by hand: shortened nothing in the tests; I read both new test files before allowing the write; (session 2): wrote the exact fixes for the test file (no name column, deadline Friday 2050-06-03 18:00 Europe/Sofia, exact e-mails, another event in another week); (session 3): fixed the service in one round (no password_hash, UTC only, unpublished sessions hidden, no internal ids) and corrected my own wrong test expectation after checking the seed.

## 2026-12-08 · MCP plan
- Goal: a reviewed plan for four MCP tools backed by session services, no code
- Autonomy: the agent works alone within one step; I read every diff before commit
- Checkpoints: plan review before code, tests first, npm test and mcp-server/check.mjs green before each commit, permission prompt for everything in "Always ask before"
- Delegated: services, routes, MCP tools, tests
- Went wrong: the first plan had no ordered steps, returned 403 when registration was still open (that is a state, not a permission), added a business-looking resolveUserByEmail, and listed GET /api/events as new.
- Changed by hand: asked for ordered steps with tests first, replaced the 403 for AC-7 by returning sessions without students before the deadline, split user lookup into getUserByEmail (data) and resolveCaller (service), defined week as the Monday date with 422 for invalid values, and banned select, insert, update and delete in mcp-server/.

Revised Plan: Implementing Four MCP Tools, Services, Routes, and Tests

  Step-by-Step Implementation & Validation Plan
  Each step is testable, committable, and followed by running mcp-server/check.mjs and npm test.

   1. Step 1: Service Tests First (Failing)
      - Create test/sessions.service.test.js containing tests for AC-2, AC-7, and AC-9 (asserting correct service behavior for upcoming sessions, club owner registrations after deadline with student names/study levels, and student
        personal registrations).
      - Verify tests fail (RED).

   2. Step 2: Data Helpers and Service Layer (src/services/sessions.js)
      - Export getDeadlineDate in src/services/registrations.js.
      - Add getUserByEmail(email) in src/data/users.js (SQL only).
      - Implement src/services/sessions.js holding all business rules (no HTTP/MCP knowledge):
        - resolveCaller(email) (throws NotAllowed if unknown email).
        - listUpcomingSessions(user, week) (week as Monday date YYYY-MM-DD, default current week; invalid week throws validation error mapped to 422).
        - getSessionDetails(user, eventId) (throws NotFound if missing).
        - listMyRegistrations(user) (students only; throws NotAllowed otherwise).
        - listClubRegistrations(user) (club owners only; 403 NotAllowed if not owner; filters to owner's own clubs; sessions with past registration deadline include registered student names and study levels, other sessions return
          without students).
      - Run npm test (Service tests pass).

   3. Step 3: Routes and API Tests
      - Update GET /api/events to accept optional week parameter (keeping existing response and tests).
      - Add routes for GET /api/events/:id, GET /api/registrations, and GET /api/club/registrations with 401 checks and error mapping (NotFound -> 404, NotAllowed -> 403, validation error -> 422, Conflict -> 409).
      - Create API test files (test/sessions.api.test.js) verifying HTTP status codes (200, 401, 403, 404, 422).
      - Run npm test.

   4. Step 4: MCP Tools and test/mcp.test.js
      - Update mcp-server/server.js (CommonJS, lazy dynamic import of services on first tools/call, caller resolution via resolveCaller from MCP_USER_EMAIL).
      - Implement four tools: list_upcoming_sessions, get_session_details, list_my_registrations, list_club_registrations.
      - Ensure no identifier or comment in mcp-server/ contains select, insert, update, or delete (case-insensitive check).
      - Create test/mcp.test.js to spawn mcp-server/server.js as a child process and speak JSON-RPC.
      - Run mcp-server/check.mjs and npm test.

    5. Step 5: Documentation
      - Update mcp-server/README.md. Run mcp-server/check.mjs and npm test.

- Changed in review: the first plan had no ordered steps, so I asked for five steps with the tests first and the check.mjs and npm test run after each. It returned 403 when the registration was still open, which is a state and not a permission, so listClubRegistrations now returns every session of the owner's own clubs and fills the student list only after the deadline has passed, with no 409. It had a resolveUserByEmail that looked like a business rule, so I split it into getUserByEmail (SQL only, src/data) and resolveCaller (service). I defined week as the Monday date YYYY-MM-DD with the current week as the default and 422 for an invalid value. It listed GET /api/events as new, so it now only gets the optional week parameter and keeps its response. I banned the words select, insert, update and delete anywhere in mcp-server/.

## 2026-12-09 · Owner sessions plan
- Goal: a reviewed plan for create, edit and cancel of sessions by a club owner (AC-1, AC-8, AC-10, AC-12), no code
- Autonomy: the agent works alone within one step; I read every diff before commit
- Checkpoints: plan review before code, tests first and red, npm test and mcp-server/check.mjs green before each commit, permission prompt for everything in "Always ask before"
- Delegated: migration, data helpers, service, routes, tests
- Went wrong: the first plan had no column for the description, accepted club_name or club_id, had no validation rules, allowed edits after the registration deadline, was silent on cancelling a session with registrations, and put the API tests into an existing file.
- Changed by hand: asked for migration 003, club_id only, explicit 422 rules, 409 for edits after the deadline, cancel keeps registrations and is idempotent, a separate API test file, and four ordered commits.

 Revised Implementation Plan: Club Owner Session Management (AC-1, AC-8, AC-10, AC-12)

  1. Database Migration & Data Layer (migrations/003_event_description.sql, src/data/events.js)
   - Migration: Add migrations/003_event_description.sql to add a nullable description column to the events table (ALTER TABLE events ADD COLUMN description TEXT;).
   - Data Helpers: In src/data/events.js, add/update functions for:
     - Finding a club by ID and owner (findClubById).
     - Inserting an event with optional description (insertEvent).
     - Updating an event (updateEvent).
     - Setting published status (setEventPublished).
     - Counting registrations for an event (countRegistrationsForEvent).

  2. Business Logic Service (src/services/ownerSessions.js)
   - Error Classes: Import NotFound, NotAllowed, Conflict from src/services/registrations.js and Validation from src/services/sessions.js (no new error classes).
   - createSession(user, fields, now = new Date()):
     - Validates user is club owner (NotAllowed 403).
     - Validates club_id exists (NotFound 404) and belongs to the caller (NotAllowed 403).
     - Validates fields (Validation 422):
       - Date: format YYYY-MM-DD, not in the past (now), day matches the date weekday.
       - Time: format HH:MM.
       - Room: non-empty string.
       - Capacity: integer >= 1.
     - If fields.description is omitted/falsy, calls suggestDescription(details) from src/services/description.js. Returns both the saved event (or suggestion payload per spec: suggestion is returned in response, saved only when owner
       sends back fields.description).
   - updateSession(user, eventId, fields, now = new Date()):
     - Verifies event exists (NotFound 404) and belongs to owner's club (NotAllowed 403).
     - Validates that if current time now > getDeadlineDate(event.date), edits are refused with Conflict (409) (only cancelSession allowed after deadline).
     - Validates updated capacity is not below current number of registered students (Validation 422).
     - Updates event in DB.
   - cancelSession(user, eventId):
     - Verifies event exists (NotFound 404) and belongs to owner's club (NotAllowed 403).
     - Sets is_published = 0 (keeps registrations intact). Cancelling twice returns success / 204 idempotently.

  3. HTTP Routes & API Integration (src/routes/sessions.js or src/routes/events.js, src/server.js)
   - Routes:
     - POST /api/events (401 if !req.user, calls createSession) -> 201 Created.
     - PATCH /api/events/:id (401 if !req.user, calls updateSession) -> 200 OK.
     - DELETE /api/events/:id (401 if !req.user, calls cancelSession) -> 204 No Content.
   - Error handling maps NotFound -> 404, NotAllowed -> 403, Validation -> 422, Conflict -> 409.

  4. Ordered, Separately Committable Steps & Validation
   1. Step 1 (Red): Service Tests (test/ownerSessions.service.test.js)
      - Write tests named after AC-1, AC-8, AC-10, and AC-12.
      - Run: npm test and node mcp-server/check.mjs.
   2. Step 2: Migration & Data Helpers (migrations/003_event_description.sql, src/data/events.js)
      - Add migration file and update data helpers.
      - Run: npm test and node mcp-server/check.mjs.
   3. Step 3: Service (src/services/ownerSessions.js)
      - Implement service rules.
      - Run: npm test and node mcp-server/check.mjs.
   4. Step 4: Routes & API Tests (test/ownerSessions.api.test.js)
      - Implement routes and new API test file (test/ownerSessions.api.test.js, without editing test/events.api.test.js).
      - Run: npm test and node mcp-server/check.mjs.


Changed in review: the first owner-sessions plan had no column for the description, so I added migration 003. It accepted club_name or club_id, so I allowed club_id only. It had no validation rules, so I asked for explicit 422 rules (date format, not in the past, weekday matches, time, room, capacity). It allowed edits after the registration deadline, so edits now give 409. It said nothing about cancelling a session with registrations, so cancel keeps the registrations and is idempotent. It put the API tests into an existing file, so they got their own file. I asked for four ordered, separately committable steps.


## 2026-12-09 · Google sign-in plan
- Goal: a reviewed plan for Sign in with Google (AC-11, AC-15), no code
- Autonomy: the agent works alone within one step; I read every diff before commit
- Checkpoints: plan review before code, tests first and red, npm test green before each commit, permission prompt for everything in "Always ask before" (authentication change, secrets)
- Delegated: migration, data functions, google service, linking logic, routes, button, tests
- Went wrong: the first plan put the tests last, reused test file names of the slice 1 tests, had no failure handling for the callback, did not say what a Google user's password hash is, and did not name where the session is created.
- Changed by hand: asked for tests first, new test files google.service.test.js and google.api.test.js, password_hash '!google' with a test that password login is refused, 400 for error or missing code, 502 and a 5 s timeout for provider failures, refusal of an unverified e-mail that matches an existing account, the same session function as password login, redirect_uri from PUBLIC_BASE_URL, PKCE deferred.

Revised Plan: Sign in with Google (OAuth 2.0 Authorization Code Flow)

  1. Ordered Implementation Steps (Tests First)
   1. Service Tests (test/google.service.test.js): Write red tests covering AC-11, AC-15, new user creation, linking password account with verified email, refusing unverified email (creating no row), existing google_id login, and
      verifying !google password hash is unusable for password login.
   2. Database Migration (migrations/004_google_id.sql) & Data Functions (src/data/users.js): Add google_id (nullable, unique index). Add findUserByGoogleId, updateUserGoogleId, and createGoogleUser (setting password_hash = '!google').
   3. Google Service (src/services/google.js): Implement authorization URL, token exchange, and userinfo fetch using native fetch with AbortController (5s timeout), injectable provider, and redirect_uri built from PUBLIC_BASE_URL ||
      'http://localhost:3000' + '/api/auth/google/callback'.
   4. Auth Service Linking Logic (src/services/auth.js): Implement service functions handling google_id match, verified email linking (with 0 duplicate rows), refusal of unverified emails matching existing accounts, and creating new
      users with password_hash = '!google'.
   5. API Tests (test/google.api.test.js): Write red API tests for missing config (503), state mismatch (400), callback errors (?error or missing code -> 400), provider timeout/failure (502), and successful callback creating session
      cookie and redirecting to /events. (Do not edit test/auth.api.test.js).
   6. API Routes (src/routes/auth.js): Implement GET /api/auth/google (state cookie, config check) and GET /api/auth/google/callback (state validation, error handling, session token creation using createSessionToken, clean error
      responses without stack traces).
   7. Frontend UI (public/login.html): Add "Sign in with Google" button pointing to /api/auth/google.

  2. Key Rules & Constraints Summary
   - Password Hash: Google users get password_hash = '!google', explicitly tested to be refused by password login.
   - Error Handling: ?error or missing code -> 400; provider failure/timeout (5s AbortController) -> 502; clean JSON/status responses, no 500 stack traces.
   - Security & Linking: Unverified Google email matching existing account is refused (no row created). State stored in short-lived httpOnly cookie, compared in callback (400 on mismatch).
   - Session & Config: Session cookie created via existing createSessionToken. PUBLIC_BASE_URL fallback http://localhost:3000. Missing GOOGLE_CLIENT_ID returns 503 while app starts.
   - Spec vs Result: State implemented; PKCE deferred and noted.

Changed in review:the first Google plan put the tests last, so I asked for tests first and red. It reused the slice 1 test file names, so Google got google.service.test.js and google.api.test.js. It had no failure handling for the callback, so I asked for 400 for `error` or a missing code and a state mismatch, and 502 with a 5 s timeout for provider failures. It did not say what a Google user's password hash is, so I asked for `'!google'` with a test that password login is refused. It did not say where the session is created, so I asked for the same session function as password login. I also asked for refusal of an unverified e-mail that matches an existing account, `redirect_uri` from `PUBLIC_BASE_URL`, and PKCE deferred.

## 2026-12-09 · Exercise 4: environment variables
- Goal: list every environment variable the code reads and make the app refuse to start without SESSION_SECRET
- Delegated: the variable inventory, src/config.js, .env.example
- Checkpoints: read the plan before any change; read every diff; ran SESSION_SECRET= npm start and SESSION_SECRET=test123 npm start myself; npm test green (91)
- Went wrong: the first plan loaded .env with custom fs.existsSync code instead of the --env-file-if-exists flag. The first .env.example kept MCP_TOKEN, GEMINI_MODEL, DATABASE_URL and a .NET ConnectionStrings__DefaultConnection that no code reads.
- Changed by hand: asked for the one-word flag change, a separate src/config.js imported first, and an .env.example with exactly the nine variables the code reads.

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
- Exercise 3, MCP services, step 2: the first version of src/services/sessions.js had four problems I found while reading it: resolveCaller returned the whole users row including password_hash; getSessionDetails showed unpublished sessions to any student who knew the id; the Monday of the week was computed in local time and then converted to UTC, so it depends on the machine time zone; listMyRegistrations and listClubRegistrations returned internal ids (id, registration_id) and a duplicated id field. I asked for one round of fixes and read the second version before allowing it.
- Google: it added findUserByGoogleId, updateUserGoogleId and createGoogleUser, as asked. updateUserGoogleId returns the whole run result, not an id; harmless, the service ignores it.
- Google: it changed verifyPassword (a hash without ":" now returns false) because Google users have '!google' as their hash. This is a login rule, so I allowed it once and logged it.
- Google: the first version of the API tests set no fake keys in the callback tests, so a 503 could hide the real status, and it did not clear the tables in the right order. I asked for both fixes. A test file also called a function before it was declared and had a leftover comment from the model; I refused it and had it fixed.
- Google: the first version of the routes wrote the session cookie options again instead of reusing the password-login ones, and mapped every error to 502. I asked for one shared setSessionCookie and a split into 502, 403 and 500.
- Google: the login button is an anchor with an inline style attribute rather than a CSS class. No script was added.
- Tests: the registration API tests use fixed dates (2030-06-03 for open sessions, 2025-01-06 for closed ones) and the session tests use 2050, so the open-session tests will stop working after those years. The last service test (unknown event, unknown e-mail, invalid week) has no AC id because it proves no criterion. AC-19, AC-20 and AC-31 are proven only by static string tests; the AC-31 test would not have caught the disappearing message.
- Known limits I left: the deadline check uses now > deadline, so exactly 18:00:00 is still open; listUpcomingSessions does not check for a missing user (routes return 401 and MCP uses resolveCaller first); getSessionDetails finds ownership by loading all events of the owner; the users table has no name column, so registered students are returned by e-mail and study level.
- The Gemini API returned "Incomplete JSON segment at the end" several times and the free-tier quota interrupted some sessions; I repeated the prompts. No file was written by the failed requests, and I recorded "Not recorded" in USAGE.md where /stats was lost.
- Dependencies: none added. Migrations 001 to 003 were not edited.

## 2026-12-10 · Postgres plan
- Goal: a reviewed plan to move the app from SQLite (node:sqlite) to Postgres on Neon, no code
- Autonomy: the agent works alone within one step; I read every diff before commit
- Checkpoints: plan review before code, npm test after each step, permission prompt for everything in "Always ask before" (installing a dependency, editing migrations)
- Delegated: db.js, migrations, data layer, services, routes, MCP server, test setup
- Went wrong: the first plans were garbled (four overlapping drafts), kept the transaction in the service layer, left the test database undecided, had no test concurrency setting, no ordered steps, dropped the MCP server, and one draft set ssl rejectUnauthorized false.
- Changed by hand: moved the transaction and SQL into the data layer, decided that tests use DATABASE_URL and are cleaned between tests, added --test-concurrency=1, asked for types and ordered steps, and removed the ssl override.

Final plan: SQLite to Postgres on Neon

1. Dependency: add pg (the only package). Installing is always-ask: allowed once.
2. Config (src/config.js): DATABASE_URL is required ("missing DATABASE_URL: see .env.example"), skipped when NODE_ENV is test. The pool error handler only logs, no process.exit. No ssl override: the connection string carries sslmode=require.
3. src/data/db.js: pg Pool from DATABASE_URL; async runMigrations() with a migrations table, each unapplied file in its own transaction, ROLLBACK on error.
4. Migrations 001 to 004 are rewritten in place for Postgres (always-ask: allowed once, because the Postgres database is new and empty): SERIAL PRIMARY KEY instead of AUTOINCREMENT, IF NOT EXISTS on indexes and ADD COLUMN, CHECK and foreign keys kept.
5. Types: events.date and events.time stay TEXT; COUNT(*) is cast to an integer; registered_at is returned to services as an ISO string; is_published stays INTEGER 0/1, so code and tests need no change.
6. Data layer (src/data/*.js): all functions async, $1 placeholders, RETURNING id instead of lastInsertRowid, rowCount instead of changes. All SQL stays here.
7. Registration capacity: one data-layer function (for example insertRegistrationIfFree) takes a client from pool.connect(), BEGIN, SELECT ... FOR UPDATE on the event row, duplicate and capacity checks, INSERT, COMMIT, ROLLBACK on error, release in finally. It returns the new id or a "full" or "duplicate" outcome. src/services/registrations.js keeps the rules and throws Conflict. A test fires two simultaneous registrations for a capacity-1 event: one succeeds, one gets Conflict.
8. Services and routes: async/await all calls.
9. MCP server (hand-written JSON-RPC over readline): handle() and the line handler become async and keep reply order; mcp-server/check.mjs stays green.
10. Tests: use DATABASE_URL like the app, run the migrations, clean tables between tests with TRUNCATE ... RESTART IDENTITY CASCADE; script "node --test --test-concurrency=1". Demo data is created after the last test run. CI gets a Postgres service container in a later step.

Ordered steps (npm test after each):
1. pg, config check, db.js with pool and migration runner (tests red)
2. Migrations 001 to 004 (tests red)
3. Data layer (tests red)
4. Services and routes (tests red)
5. MCP server (tests red)
6. Test setup and the concurrent-registration test (tests green)
No push until the tests are green.

Changed in review: the transaction was in the service layer, so I moved SQL and locking into the data layer; the test database was undecided, so tests use DATABASE_URL with cleanup between tests; I added --test-concurrency=1, the type decisions, the MCP async change and ordered steps, and removed the ssl override.

## 2026-12-11 · Exercise 4: SQLite to Postgres (Neon)
- Goal: move the app from SQLite to Postgres on Neon, keep all SQL in src/data/, keep every rule, message and status code, and get npm test green again.
- Delegated: pg install and pool, migration runner, migrations, data layer, async services and routes, MCP server, conversion of the test files.
- Checkpoints: planned each step before any code; read every diff and answered "Allow once" (never "for this session"); ran the migrations against Neon myself; registered a session in the browser and checked Tables in Neon; ran npm test after each batch of tests.
- Went wrong:
  - The agent ran `npm install pg` before my approval prompt, and started Step 6 (tests) on its own after Step 5.
  - Step 4 missed src/middleware/auth.js: `findUserById` had no `await`, so `req.user` was a Promise and registration said "Only students can register". My prompt only named src/services and src/routes. I found it in the browser, not through the tests.
  - When converting tests, the agent deleted or rewrote spec tests three times (AC-11 in google.api, AC-25 to AC-32 in registrations.service, and most tests in sessions.api). It also used long multi-row INSERTs, and left `resolveCaller` without `await` in sessions.service. I rejected each diff and made it restore the originals.
  - The Gemini free-tier quota interrupted several requests.
- Changed by hand: locking is one data-layer function (`insertRegistrationIfFree`, SELECT ... FOR UPDATE on one client) and the service keeps the rules; `is_published` stays INTEGER 0/1; migrations 001, 003 and 004 were edited in place (allowed once, because the Postgres database was new and empty); tests share one helper (test/lib/testDb.mjs) that truncates only when NODE_ENV is "test"; I added a concurrent-registration test (capacity 1: one succeeds, one gets Conflict).

## 2026-12-11 · Exercise 4: /health, 404 and error handler
- /health and error handler: I asked for a plan first and changed it before the go (the 500/503 tests first re-implemented the handlers in the test instead of testing the real ones, so the handlers moved to src/middleware/errors.js). Checked with curl: 200 on /health, `{"error":"Not found"}` on an unknown path, 400 with one sentence on broken JSON; the stack trace appeared only in the server terminal.

## 2026-12-12 · Exercise 4
- Goal: add the missing screens, finish READINESS.md and docs/UI.md, and finish exercise 4.
- Delegated: first drafts of the screen pages, the page tests, and the text of READINESS.md.
- Checkpoints: ran the tests and the coverage gate (153 tests, gate 1 at 100%) before each push; read `git diff --staged` for keys; tested every claim on the live site myself.
- Went wrong: the agent said the sharper secrets search would print nothing. False: it printed code lines and dummy test values; I read each one. It also said the app would answer 503 on /health with a wrong database address. False: the container crashes in `runMigrations` before it listens. Found by running the container. It also did not know the MCP server still registered two template tools (`find_lecture`, `count_lectures`); I found them by reading `mcp-server/server.js`.
- Changed by hand: the error state hung on loading when the role request failed, so `getRole()` now catches the failure. 
- Deliberate decision: I changed AC-7 (owners see registrations as soon as students register) and edited three tests to match; gate 1 stayed at 100%.