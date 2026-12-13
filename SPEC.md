# UniClubs

## Project option
Club Events

## Goals
- Club owners can create, edit and cancel club sessions by providing the club name, date, day, time, room and maximum capacity
- Students can browse a shared weekly calendar displaying all published club sessions and available places
- Students can register for individual sessions, choose multiple sessions and cancel registrations before the weekly deadline
- Registration opens and closes according to a fixed weekly schedule, with no registrations or cancellations allowed after closing
- Each session has a limited capacity, and once full, no additional students can register
- Club owners can view the names and study levels of students registered for their own sessions, as soon as they register
- Students can view and manage their own registrations
- Users can sign in using a password or a social login provider, with both methods connected to the same account
- The application provides separate student and club owner permissions
- The application provides a model-powered feature with a non-model fallback when the model is unavailable

## Non-goals
- No payments every club event is free
- No private messages or chat between club members
- No email notifications and automated reminders
- No event reviews, ratings, and comments
- No AI-powered event recommendations

## Constraints
- The backend is Node.js 22 with Express, providing a REST API
- The frontend must use HTML, CSS and JavaScript
- The database is PostgreSQL on Neon, accessed only from src/data/, with every schema change delivered as a numbered .sql file in migrations/
- The application uses a relational database with at least three entities and a many-to-many relationship (users, clubs, events, registrations)
- Authentication supports e-mail and password and Sign in with Google
- Passwords must never be stored as readable text, only as scrypt hash
- The application must enforce role-based authorization for students and club owners
- The UI must contain at least three screens, each handling loading, success, empty and error states
- The model-powered feature must remain usable through a fallback when the model is unavailable
- All club sessions are free, and registration must respect session capacity and deadlines

## The model feature
- Model: Gemini 3.5 Flash-Lite
- Input: The club session's name, category, date, location and organizer-provided details. No personal student information.
- Output: A short, readable description of the club session, shown to the club owner for review before saving.
- When it fails: If the model is unavailable, slow, rate-limited or produces irrelevant content, the owner can write or edit the description manually. The application never blocks session creation because of an AI failure, and generated descriptions are never saved without owner confirmation.

## Auth
- Local: Students and club owners sign in with an e-mail address and password. Passwords are stored as a salted scrypt hash; a signed session cookie identifies the user afterwards.
- Provider: Sign in with Google, using Google's OAuth 2.0 authorization-code flow on the server.
- Linking: Google's unique account id is stored on the user. A user can link Google while signed in, and a Google sign-in matches an existing account on the e-mail address only when Google marks that address as verified. No duplicate account is ever created for a linked user.

## MCP tools
| Tool | What it does | Who may call it |
| --- | --- | --- |
| list_upcoming_sessions | Returns published club sessions for a requested week, including dates, times, locations and available places. | Students and club owners |
| get_session_details | Returns detailed information about a specific club session, including its description, capacity and registration availability. | Students and club owners |
| list_my_registrations | Returns the authenticated student's registered sessions, including their dates, times and locations. | Students |
| list_club_registrations | Returns the registered students and their study levels for sessions belonging to the authenticated club owner. | Club owners, for their own clubs only |

## UI
- Stack: HTML, CSS and JavaScript for the frontend, served by an Express backend with a REST API, PostgreSQL on Neon for relational data.
- Screens:
     - Sign-in and account registration screen, supporting e-mail/password and Google authentication.
     - Upcoming sessions screen with a shared weekly calendar, club information and available places.
     - Session details screen with individual session registration and cancellation.
     - My registrations screen where students can view their selected sessions.
     - Club owner dashboard for creating, editing and cancelling sessions.
     - Club owner registration screen showing the students registered for their sessions.
- Every screen handles loading, success, empty and error states.
- Students and club owners see different screens and actions according to their permissions.

## Architecture
- This note follows one request: a student presses "Register" on the upcoming sessions page.
- **Browser.** `public/events.html` is the view. Direct access to `/events.html` is blocked in `src/server.js` (`PROTECTED_FILES`), so the file is only reachable through its page route. `loadEvents()` calls `GET /api/events` and builds each event card with `createElement` and `textContent`; `my_registration_id` decides whether the card shows "Register" or "Cancel registration". The click handler disables the button, shows "Working...", and calls `fetch('/api/events/' + ev.id + '/registrations', { method: 'POST' })` (or `DELETE /api/registrations/:id`). On success it shows a confirmation and reloads the list; on failure it re-enables the button and shows the `message` from the response. A 401 redirects to `/login`. The page does not check capacity or the deadline itself: it always offers the button and shows the server's refusal.
- **Route.** `src/routes/registrations.js` (`setupRegistrationRoutes`, mounted in `src/server.js`) receives the request. It returns 401 if `!req.user`, returns 404 if the id is not a positive integer, calls the service with `req.user.id` and `new Date()`, and maps errors: `NotFound` to 404, `NotAllowed` to 403, `Conflict` to 409, anything else to 500 (logged, with the body "Internal server error"). It holds no business rule.
- **Service.** `src/services/registrations.js` holds every rule and knows nothing about HTTP. `registerForSession(userId, eventId, now)` checks in this order: the event exists (`findEventById`), the user is a student (the role is read from the database with `findUserById`, not taken from the request), and the Friday 18:00 (Europe/Sofia) deadline of the previous week (`getDeadlineDate`, using `Intl.DateTimeFormat`). Duplicate and capacity are decided by one data function, `insertRegistrationIfFree`; the service turns its outcome (`duplicate`, `full`, `not_found`) into `Conflict`, `Conflict` and `NotFound`. `cancelRegistration(userId, registrationId, now)` checks that the registration exists, belongs to the caller and is before the deadline; if the event row no longer exists, the deadline check is skipped. The service throws `NotFound`, `NotAllowed` and `Conflict` and manages no transactions.
- **Data.** All SQL is in `src/data/`. `src/data/registrations.js` has `findRegistrationById`, `deleteRegistrationById`, `countRegistrationsForEvent`, `findRegistrationsByUserWithEventData` (the student's list), `findRegistrationsByEventWithUser` (the owner's list) and `insertRegistrationIfFree`. That last function takes its own connection, starts a transaction, locks the event row with `SELECT ... FOR UPDATE`, then checks for a duplicate and for free capacity, inserts, and rolls back on any refusal or error. Two students competing for the last place are therefore handled one after the other, and the second gets `full`. `src/data/events.js` provides `findEventById`, `findUpcomingEvents` and `findEventsForWeek`; the last two join the `registrations` table to return `registration_count` and `my_registration_id` for the signed-in user. Migration `migrations/002_registration_unique.sql` adds a unique index on `(user_id, event_id)` as a backstop for the duplicate rule.
- **What crosses the boundary.** Success is `201 { id }` for registering and `204` with no body for cancelling. Errors are `{ success: false, message }` with the status above.
- **Where the code does not match the layering.** The `!req.user` check is repeated by hand in each route handler instead of living in one middleware, so a new route could forget it. I left it because there are only two registration routes and each is covered by a 401 test (AC-27), but a shared `requireUser` middleware would be cleaner. Two smaller points: SQL on the registrations table is not only in `src/data/registrations.js`, because the event list queries in `src/data/events.js` join it to count places and find the caller's registration; and `listClubRegistrations` in `src/services/sessions.js` runs one query per event, which is fine for a few sessions but slow for many.
- **MCP.** `mcp-server/server.js` is a CommonJS process that speaks JSON-RPC over stdin/stdout, while `src/` is ES modules, so it loads `src/services/sessions.js` with a lazy `import()` on the first UniClubs tool call. It lists five tools: three UniClubs tools (`list_upcoming_sessions`, `list_my_registrations`, `list_club_registrations`) and two from the course template (`find_lecture`, `count_lectures`, which read only `lectures.json`). For the UniClubs tools it resolves the caller from `MCP_USER_EMAIL` with `resolveCaller` and calls `listUpcomingSessions`, `listMyRegistrations` or `listClubRegistrations`, which enforce the role rules themselves. `NotFound`, `NotAllowed` and `Validation` come back as tool errors with their message; anything else returns "Internal error". The tools contain no SQL and there are no write tools, so registering and cancelling exist only over HTTP.

### How each screen is rendered
| Screen | Rendered | Why | While the data is on its way |
| --- | --- | --- | --- |
| Sign in (`/login`) | in the browser | The page is one static HTML file with no data to load, so the form is usable at once. The login request is sent from JavaScript, so a wrong password shows an error without reloading the page. | The form is there immediately. After submit the button is disabled and "Signing in..." appears. |
| Upcoming sessions (`/events`) | in the browser | The list changes after every Register or Cancel. Redrawing it in the browser avoids a reload and keeps the confirmation message on screen. Rendering it on the server would repeat the same rules for a second client. | "Loading sessions..." until `GET /api/events` answers, then the cards, the empty message, or an error with Retry. |
| Session details (`/sessions/:id`) | in the browser | The id is read from the URL and the page asks the same JSON API as the other screens, so the rules stay in one place (the services). | One grey skeleton card, then the details, "does not exist", or an error with Retry. |
| My registrations (`/my-registrations`) | in the browser | The list must update right after a cancel. The same JSON API also serves the MCP tools. | Three skeleton cards, then the list, the empty message, or an error with Retry. Measured: 6 requests, 403 ms without throttling, 2.43 s on Slow 4G. |
| Owner dashboard (`/owner`) | in the browser | The form is static and the owner's session list reloads after every create, edit or cancel. The AI suggestion arrives after the save and appears without leaving the page. | The form is there at once. Two skeleton cards in the list, then the sessions, the empty message, or an error with Retry. |
| Owner registrations (`/owner/registrations`) | in the browser | It reads the same endpoint as the dashboard and draws one table per session. Nothing on it needs a full page reload. | Two skeleton cards, then the tables, the empty message, or an error with Retry. |

All six screens are static HTML files. The server checks the session cookie (redirecting to `/login` when there is none), sends the file, and the browser then asks `/api/...` for the data. Waterfall on `/my-registrations`: the HTML, then `style.css` and `app.js`, then `/api/registrations` (the role check), and only then `/api/registrations` and `/api/events` together. Content therefore appears after two rounds of API calls (403 ms normally, 2.43 s on Slow 4G). A `/api/me` route would remove one round.

## Acceptance criteria
- [AC-1] A club owner who creates a club session sees it appear in the shared calendar, and a new row is saved in events.
- [AC-2] A student who opens the upcoming sessions calendar sees all published sessions with their club names, dates, times, rooms and available places.
- [AC-3] A student who registers for an available session sees a registration confirmation, and a new row appears in registrations.
- [AC-4] A student who tries to register for a full session sees an "Event is full" message, and no new registration is created.
- [AC-5] A student who cancels a registration before the deadline sees the session removed from their registrations, and the registration is deleted or marked as cancelled.
- [AC-6] A student who tries to register twice for the same session sees an error, and only one active registration exists.
- [AC-7] A club owner who opens their registration list sees the names and study levels of students registered for their sessions as soon as they register.
- [AC-8] A club owner who edits or cancels a session sees the updated information in the shared calendar.
- [AC-9] A student who opens their personal registrations screen sees all sessions they have signed up for.
- [AC-10] A student who attempts to access another club owner's management page is denied access.
- [AC-11] A user who signs in with a password or a social provider linked to the same account sees the same profile and account information.
- [AC-12] A club owner who creates a session without an internet connection to the AI model still sees their original session description saved and displayed.
- [AC-13] A student who opens the calendar after the weekly registration deadline sees that registration is closed and cannot sign up for sessions.

### Slice 1: sign-in and the upcoming events list
- [AC-14] A registered student who signs in with a valid email and password sees the upcoming sessions list.
- [AC-15] A registered user who signs in with a connected social provider sees the same account associated with their password login.
- [AC-16] A user who enters an incorrect password or an unknown e-mail sees the same error message and remains on the sign-in screen.
- [AC-17] A student who opens the upcoming sessions list sees the available sessions ordered by date and time.
- [AC-18] A student who opens the upcoming sessions list when no sessions are published sees an empty-state message.
- [AC-19] A student who opens the upcoming sessions list while sessions are loading sees a loading indicator.
- [AC-20] A student who opens the upcoming sessions list when the API fails sees an error message and can retry loading the session.
- [AC-21] A signed-in student sees only events dated today or later.

### Slice 2: register for and cancel a session
- [AC-22] A signed-in student who registers for an available session gets 201, and one new row appears in registrations.
- [AC-23] Registering for a full session is refused with 409 "Event is full", and no row is created.
- [AC-24] Registering twice for the same session is refused with 409, and only one registration exists.
- [AC-25] Registering after the weekly deadline is refused with 409 "Registration is closed". Registration for the sessions of a week (Monday to Sunday) closes on the Friday at 18:00 (Europe/Sofia) of the week before.
- [AC-26] Registering for a session that does not exist returns 404.
- [AC-27] A registration request with no signed-in user returns 401.
- [AC-28] A student who cancels their own registration before the deadline gets 204, and the row is deleted.
- [AC-29] A student who cancels another student's registration gets 403, and the row stays.
- [AC-30] Cancelling after the same deadline is refused with 409, and the registration stays.
- [AC-31] The upcoming sessions screen lets a student register and cancel, shows a loading state, a readable error (full, closed, already registered) and a confirmation after success.
- [AC-32] A club owner who tries to register for a session gets 403, and no registration is created.

## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-1 | test/ownerSessions.service.test.js, test/ownerSessions.api.test.js |
| AC-2 | test/sessions.service.test.js, test/sessions.api.test.js, test/mcp.test.js |
| AC-3 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-4 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-5 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-6 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-7 | test/sessions.service.test.js, test/sessions.api.test.js, test/mcp.test.js |
| AC-8 | test/ownerSessions.service.test.js, test/ownerSessions.api.test.js |
| AC-9 | test/sessions.service.test.js, test/sessions.api.test.js, test/mcp.test.js |
| AC-10 | test/ownerSessions.service.test.js, test/ownerSessions.api.test.js |
| AC-11 | test/google.service.test.js, test/google.api.test.js |
| AC-12 | test/description.test.js, test/ownerSessions.service.test.js |
| AC-13 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-14 | test/auth.api.test.js |
| AC-15 | test/google.service.test.js, test/google.api.test.js |
| AC-16 | test/auth.api.test.js |
| AC-17 | test/events.api.test.js |
| AC-18 | test/events.api.test.js |
| AC-19 | test/events.api.test.js (static string check only) |
| AC-20 | test/events.api.test.js (static string check only) |
| AC-21 | test/events.api.test.js |
| AC-22 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-23 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-24 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-25 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-26 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-27 | test/registrations.api.test.js |
| AC-28 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-29 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-30 | test/registrations.service.test.js, test/registrations.api.test.js |
| AC-31 | test/events.ui.test.js (static string check only) |
| AC-32 | test/registrations.service.test.js, test/registrations.api.test.js |

## Spec vs result
- Passed: every criterion in the Traceability table has an automated test that names it.
- Code only: AC-19 and AC-20 are proven only by a static test that looks for the loading text, the error text and the Retry button in public/events.html. The error state was also checked by hand (events table renamed, Retry clicked). The loading state is too fast to see.
- Not built: PKCE for Google sign-in (state is implemented, PKCE is deferred). Linking Google while already signed in is not built; linking happens on sign-in by verified e-mail.
- Missed or reinterpreted: the agent served events.html directly, so it was reachable without signing in until I had it blocked; it also computed "today" in UTC, which can be a day off around midnight (slice 1).
- Changed: AC-16 also covers an unknown e-mail (same message as a wrong password). AC-7: owners now see registrations immediately, not only after the deadline. The deadline restricts students, not the owner, and it still blocks editing (AC-8).
