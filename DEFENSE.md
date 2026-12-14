# Defence notes

<!-- Exercise 5 writes this, before the defence, while the project is fresh.
     These are your own answers, in your own words. The question bank is on the course
     site under Resources → The defence. The committee will not ask whether an agent
     wrote the code; everyone in the room knows it did, and the course required it.
     It will ask whether the system is yours. -->

## What it does

<!-- Two sentences, then the demo. Who uses it, and for what. -->
UniClubs lets university students choose and participate in club events created by the club owner. A club owner can create a club session setting a name, date, room, member limit and description, then a student can look through the list with club events, choose what to register for and join.

## The three files I will open

<!-- Pick them now, not on the day. One should show a rule being enforced,
     one should show a boundary between layers, one is yours to choose. -->

1. `src/services/registrations.js`, because it contains the main registration business logic, including checking registration deadlines, preventing duplicate registrations, checking user permissions and handling event capacity.
2. `src/routes/registrations.js`, because it demonstrates the boundary between the API and the service layer. It receives the HTTP request, calls the registration service and translates errors into appropriate HTTP status codes such as 404, 403 and 409.
3. `src/data/registrations.js`, because it handles database operations and demonstrates how the application prevents race conditions when multiple users try to register for the same event. In particular, insertRegistrationIfFree uses a database transaction and locks the event row to protect its capacity.

## Decisions I can defend

<!-- One paragraph each: what I chose, what I rejected, and what would change my mind.
     "The agent chose it" is not an answer. -->

- Stack: I chose Node.js 22 with Express for the backend, a REST API for communication, and plain HTML, CSS and JavaScript for the frontend. PostgreSQL hosted on Neon is used for the database. I chose this stack because it keeps the application relatively simple, with a clear separation between the frontend, routes, services and database operations. I would consider frontend framework if the frontend became significantly larger or required more complex state management.
- Where the rules live: Business rules are in the service layer (src/services/). The routes handle HTTP requests and responses, while the data layer handles SQL queries. This avoids duplicating rules across different ways of accessing the application, including the REST API and MCP server. I would reconsider this structure if the application became much larger and needed more specialised domain modules, but I would still keep business rules separate from HTTP handling and database access.
- Authentication and authorization: I chose two authentication methods: Email and password, and Sign in with Google. Passwords are stored as salted scrypt hashes. After successful authentication, the server creates a signed session token using HMAC-SHA256 and stores it in an HTTP-only cookie with a seven-day expiry. Google accounts are linked to existing accounts using a verified email address. For authorization, I use separate student and club owner roles, with permission checks in the service layer. Both login methods lead to the same user account and permissions. I would reconsider the session implementation if the application needed more advanced session management, such as immediate server-side session revocation or multiple-device session control.
- The model, and why that one: I chose Gemini 3.5 Flash-Lite for the AI-powered session description feature. I chose it because it was fast enough for the application and, during my testing, gave the best overall results among the models I tried. It worked well with the rest of the application and generated descriptions suitable for the club owner to review.  I would reconsider the model if it became too slow, expensive or unreliable, or if another model produced consistently better descriptions. Owners can still write the description if the model fails.
- What the MCP server exposes, and what it deliberately does not: The UniClubs tools through the MCP server are: list_upcoming_sessions, list_my_registrations and list_club_registrations. The server reuses the existing service layer instead of implementing business logic or writing SQL queries of its own. It identifies the caller using the configured MCP_USER_EMAIL environment variable rather than an authentication token. The existing services are used to apply the relevant permissions. I did not implement get_session_details, although it appeared in the original specification. I would reconsider adding more tools if there were a clear need for them and suitable authorization and confirmation mechanisms.
- The database shape: I chose PostgreSQL on Neon with four tables: users, clubs, events and registrations. They are connected using foreign keys, and the registrations table links students to events while preventing duplicate registrations. I chose PostgreSQL because it handles relationships and data consistency well. I would consider changing the database if the application's needs to grow significantly.

## How I know it works

<!-- Evidence, not claims. Which tests prove which acceptance criteria, what the
     coverage numbers are and what they do not tell you, what you checked by hand. -->
Every acceptance criterion has a corresponding test whose title contains its ID. The traceability table in SPEC.md links the acceptance criteria to their tests and ran a coverage report.
All 153 tests passed, with 0 failures.

The coverage report shows:
Lines: 90.77%
Branches: 91.80%
Functions: 92.79%

All service files have 100% line, branch and function coverage. The tests cover important cases such as authentication, registration deadlines, duplicate registrations, event capacity and user permissions.

## What is wrong with it

<!-- List your gaps before the committee does. Ranked by risk, from READINESS.md. -->
1. The tests currently use the same Neon database as the live application. Running npm test can erase the live demo data. I confirmed this when running the tests emptied the demo data. I should create a separate Neon branch or database for testing and make sure tests never connect to the production database.
2. Demo accounts use passwords stored as plain text in the public repository. Although the passwords are hashed when inserted into the database, anyone can read the original passwords from the seed file and use them on the live site.I should disable demo account seeding on Render or protect these accounts with different credentials.
3. The login endpoint also has no rate limiting. I tested this by sending 30 incorrect password attempts, and all 30 were processed. This makes brute-force attacks easier. I would add a temporary lockout or rate limit after repeated failed attempts and create tests for it.
4. The MCP server has a security limitation. It identifies the caller using the MCP_USER_EMAIL environment variable rather than an authentication token. For this reason, the MCP server should only run on a trusted local machine. I would implement proper authentication.
5. The application does not start if the database is unavailable during startup, because migrations run before the server starts listening. I tested this with an incorrect database URL and confirmed that the container exits with a connection error. I would improve this by adding connection retries or a more robust startup process.
6. Google OAuth does not currently use PKCE, and sessions cannot be immediately revoked on the server because the session is stateless. I would consider adding PKCE and server-side session management to improve security.
7. The application has no self-service password registration, so new password accounts cannot be created through the website. I would add a registration route with input validation, duplicate-email handling and tests.
8. There are also some smaller usability and performance limitations. The frontend does not have an /api/me endpoint, so it makes an extra request to determine the user's role. Render and Neon free-tier services can also have cold starts after inactivity.


## The thing in this repository I did not write and cannot explain

<!-- Answer this one honestly, in writing, before the defence. Everybody has one.
     Finding it now means you either learn it or say so plainly on the day, and both
     of those go better than being shown it by somebody else. -->
The part of the repository I am least confident explaining is `src/services/google.js`, particularly the communication with Google's OAuth endpoints. I understand that it builds the Google authorization URL, exchanges the authorization code for an access token and retrieves the user's profile. However, I am less confident explaining the details of the token exchange, the timeout mechanism using `AbortController` and the provider's responses. I would need to study these parts further.