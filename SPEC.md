# UniClubs

## Project option
Club Events

## Goals
- Club owners can create, edit and cancel club sessions by providing the club name, date, day, time, room and maximum capacity
- Students can browse a shared weekly calendar displaying all published club sessions and available places
- Students can register for individual sessions, choose multiple sessions and cancel registrations before the weekly deadline
- Registration opens and closes according to a fixed weekly schedule, with no registrations or cancellations allowed after closing
- Each session has a limited capacity, and once full, no additional students can register
- Club owners can view the names and study levels of students registered for their own sessions after registration closes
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
- The database is SQLite, accessed only from src/data/, with every schema change delivered as a numbered .sql file in migrations/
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
- Stack: HTML, CSS and JavaScript for the frontend, served by an Express backend with a REST API, SQLite for relational data.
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
<!-- Exercise 3. One request traced through every layer, naming the file for each one,
     plus one place where your own code does not match this layering. -->

## Acceptance criteria
- [AC-1] A club owner who creates a club session sees it appear in the shared calendar, and a new row is saved in events.
- [AC-2] A student who opens the upcoming sessions calendar sees all published sessions with their club names, dates, times, rooms and available places.
- [AC-3] A student who registers for an available session sees a registration confirmation, and a new row appears in registrations.
- [AC-4] A student who tries to register for a full session sees an "Event is full" message, and no new registration is created.
- [AC-5] A student who cancels a registration before the deadline sees the session removed from their registrations, and the registration is deleted or marked as cancelled.
- [AC-6] A student who tries to register twice for the same session sees an error, and only one active registration exists.
- [AC-7] A club owner who opens their registration list after registration closes sees the names and study levels of students registered for their sessions.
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
| AC-22 |  |
| AC-23 |  |
| AC-24 |  |
| AC-25 |  |
| AC-26 |  |
| AC-27 |  |
| AC-28 |  |
| AC-29 |  |
| AC-30 |  |
| AC-31 |  |
| AC-32 |  |

## Spec vs result
- Passed: AC-14 (the seeded student signs in and lands on the upcoming sessions list), AC-16 (a wrong password shows "Invalid email or password." and stays on the sign-in page), AC-17 (sessions are ordered by date, then time), AC-18 (with the events table empty the page shows "No upcoming sessions published at this time."), AC-20 (with the server stopped the page shows an error and a Retry button), AC-21 (only events dated today or later are shown).
- Code only: AC-19 (the loading text is in events.html, but it is too fast to see).
- Not built: AC-15 (social sign-in is a later slice).
- Missed or reinterpreted: the agent served events.html directly, so it was reachable without signing in until I had it blocked; it also computed "today" in UTC, which can be a day off around midnight.
- Changed: AC-16 now also covers an unknown e-mail, which must show the same message as a wrong password.
