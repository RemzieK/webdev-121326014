# Readiness report: UniClubs

## 1. Live URL and how to verify it
https://webdev-121326014.onrender.com

- `/health` answers `{"status":"ok","db":"ok"}`.
- Sign in as a student (student@uni.edu) and open "My registrations".
- Sign in as the club owner (owner@uni.edu) and open the dashboard at `/owner`.

How I checked: the health is checked through the codespace terminal and for the other i opened the URL in a private window and checked.

## 2. Environment variables
| Name | Purpose | Where the value comes from | Secret |
|---|---|---|---|
| `DATABASE_URL` | connection string for the Neon database | Neon dashboard, "Connection string" | yes |
| `SESSION_SECRET` | signs the session cookie | generated with `openssl rand -hex 32` | yes |
| `PUBLIC_BASE_URL` | builds the Google redirect address | my Render address | no |
| `GOOGLE_CLIENT_ID` | Google sign-in | Google Cloud Console, OAuth client | no |
| `GOOGLE_CLIENT_SECRET` | Google sign-in | Google Cloud Console, OAuth client | yes |
| `GEMINI_API_KEY` | model-written session descriptions | Google AI Studio | yes |
| `PORT` | port the app listens on | set by Render | no |

How I checked: The database url from the Neon console, the Google client id and secret are a pair created together with the OAuth client, session secret is geenrated by me with openssl rand -hex 32, a different value locally and on Render, the public base url is my Render address https://webdev-121326014.onrender.com, gemini key from google AI Studio "Get API Key" and port is set by Render, the app reads it.

## 3. What happens when things fail
| What fails | What the user sees | How I checked |
|---|---|---|
| Database unreachable at start-up | The container exits at once with `ECONNREFUSED` (from `runMigrations` in `src/data/db.js`). Nothing listens, so `/health` cannot answer and the user gets "connection refused" / the site is down. | ran the container with `DATABASE_URL=postgresql://user:wrong@localhost:5432/none`; the log ended with `AggregateError [ECONNREFUSED]` and the container stopped |
| Database goes down while the app runs | `/health` answers 503 `{"status":"error","db":"down"}`. | `test/server.api.test.js` makes the health check throw and asserts the 503 and body (I did not break the live database) |
| Bad deploy | Rolled back in Render, Events, Rollback. It took 14 seconds. Auto-Deploy was on after CI checks pass but on the rollback it switched it to off so i had to edit it back to after CI checks pass. | pushed a visible change and used a stopwatch |
| Garbage input | broken JSON gave `400` with `{"error":"The request body could not be parsed."}`, no stack trace. A valid body `{}` without sign-in gave `401`. | `curl -i -X POST https://webdev-121326014.onrender.com/api/events` with `-d '{"title": 12'` and with `-d '{}'` |
| One API request fails | the screen shows "Could not load your registrations." with a Retry button. After unblocking, Retry brought the list back. | blocked `/api/registrations` in DevTools, then clicked Retry |
| Gemini unavailable | session is still created. The suggestion says "automatic fallback". | removed `GEMINI_API_KEY` in Render and created a session|


## 4. Four states of one screen
Screen: My registrations (`/my-registrations`).
- **Loading:** three grey skeleton cards (Slow 4G). ![loading](docs/ui/loading.png)
- **Content:** the student's sessions with a Cancel button. ![content](docs/ui/content.png)
- **Empty:** "You have not registered for any session yet. Browse sessions". ![empty](docs/ui/empty.png)
- **Error:** "Could not load your registrations." and Retry. ![error](docs/ui/error.png)

How I checked: opened live site then DevTools Network tab: image of the content, Slow 4G for loading, an account with no registrations for empty, and a Block request URL rule on `/api/registrations` for error. Clicked Retry after removing the rule and the list came back.

## 5. Request waterfall
Screen: `/my-registrations`, Disable cache ticked.

- No throttling: 6 requests, 6.2 kB transferred, Finish 403 ms, DOMContentLoaded 242 ms.
- Slow 4G: 6 requests, 5.8 kB transferred, Finish 2.43 s, DOMContentLoaded 1.23 s.
- Order: the HTML first, then `style.css` and `app.js`. Then `/api/registrations` (the role check), and only after it the second `/api/registrations` and `/api/events`.

How I checked: DevTools Network tab on the live site, reading the bottom line and the waterfall column.

## 6. Security basics checked
- **Secrets search (files and history):** ran `git log -p | grep -i -E "secret|password|token|api_key"`, then the sharper search for values of 16 or more characters. The sharper search printed only code and dummy test values (`test-session-secret`, `test-client-secret`, `dummy-session-secret-for-ci`, `process.env.SESSION_SECRET`) and none is a real key. Only `.env.example` is tracked, and `git log --all -- .env .env.bak` prints nothing, so no `.env` was ever committed. The one real finding: `src/data/seed.js` contains the demo passwords `student123` and `owner123` in plain text, in a public repository, and the live site accepts them.
`checks/ex4.mjs` line 9 fails when a `.env` file exists on disk, even though git ignores it: `git check-ignore -v .env` prints `.gitignore:8:.env`, `git ls-files` lists only `.env.example`, and `git log --all -- .env .env.bak` is empty. With `.env` moved away, the check passes (33/34, the one FAIL is the unticked spacing and type scale item, which is in my gaps).
- **HTTPS everywhere:** the live address is `https://` and the browser shows no warning. `curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://webdev-121326014.onrender.com/login` printed `301 https://webdev-121326014.onrender.com/login` on 2026-12-12.
- **Write endpoints, not signed in:** `POST /api/events`, `PATCH` and `DELETE /api/events/:id`, `POST /api/events/:id/registrations` and `DELETE /api/registrations/:id` return 401 without a session (tests AC-27, AC-1, AC-8). On the live site, `POST /api/events` with `{}` and no cookie returned 401.
- **Write endpoints, signed in but not the owner:** a student cancelling another student's registration gets 403 and the row stays (AC-29). An owner of another club gets 403 on create, update and cancel (AC-10). A club owner trying to register gets 403 (AC-32). These are separate checks from the 401 above.
- **Second-account delete on the live site:** signed in I ran `fetch('/api/registrations/2', {method: 'DELETE'})` in the DevTools console for a registration that is not mine and got `403`. The same account got `403` on `DELETE /api/events/1` and on `PATCH /api/events/1` with `{title: 'hacked'}`.
- **Session cookie flags:** `HttpOnly` (JavaScript cannot read the cookie, so an injected script cannot steal it), `SameSite=Lax` (not sent on cross-site POSTs, which limits CSRF), `Secure` (only sent over https; the code sets it only when `NODE_ENV=production`), and a 7-day `Max-Age` (limits how long a stolen cookie works). The cookie value is signed with HMAC, so it cannot be edited.
- **Small finding:** responses carry `x-powered-by: Express`, which tells visitors the framework (gap in section 7, low risk).

How I checked: the two `git log -p` searches and `git ls-files` on 2026-12-12; `curl -i` against the live site for the 401; the DevTools console requests above for the 403 cases; the tests named above for the rest; the cookie flags in DevTools, Application, Cookies.

## 7. Known gaps, ranked by risk
1. **Demo accounts with public passwords.** `src/data/seed.js` hashes the literal passwords `student123` and `owner123`, the repository is public, and the seed runs on any empty database, so the live site accepts both. The owner account can read the e-mail and study level of every registered student. Next step: create the seed users only when an environment variable such as `SEED_DEMO_USERS=true` is set, and leave it unset on Render after the demo.
   How I checked: read lines 36-37 of `src/data/seed.js` and signed in on the live site with both accounts.
2. **Tests wipe the database the app uses.** `npm test` runs `cleanDb()` on whatever `DATABASE_URL` points to, which locally is the same Neon database as the live site. Next step: a separate Neon branch for tests, with its own connection string in the test command.
   How I checked: running `npm test` emptied my demo data three times.
3. **No rate limit on sign-in.** `POST /api/auth/login` accepts wrong passwords at any speed, so a password such as `owner123` can be guessed by brute force. Next step: refuse an address for 15 minutes after 10 failed attempts, and add a test for it.
   How I checked: sent 30 wrong passwords in a row for `student@uni.edu` to the live site with a curl loop on 2026-12-12. All 30 got 401 and none was refused.
4. **The app does not start when the database is unreachable.** Migrations run before the server listens, so a Neon outage during a deploy gives a crash instead of a page saying "try again". Next step: start listening first and run migrations in the background, or retry with a delay.
   How I checked: ran the container with a wrong `DATABASE_URL`; it exited with `ECONNREFUSED` and `curl /health` was refused.
5. **The role is guessed from `/api/registrations`.** There is no `/api/me`, so a failed role request shows the student navigation, even for an owner. It also adds one request round to every page load. Next step: add `/api/me` and call it in parallel with the page data.
   How I checked: blocked `/api/registrations` in DevTools and the nav fell back to the student links; the waterfall in section 5 shows the extra round trip (403 ms, 2.43 s on Slow 4G).
6. **Cold starts.** Render sleeps after 15 minutes without traffic and Neon scales to zero, so the first request after a pause is slow. Next step: accept it on the free plan, or ping `/health` from an external monitor.
      How I checked: not measured. The behaviour comes from the free-plan limits of Render (sleeps after 15 minutes idle) and Neon (scales to zero), as described in the exercise hints. I have not timed a cold request.
7. **No self-service sign-up.** New password accounts cannot be created; students join through Google, and password accounts exist only from the seed. Next step: a registration route with validation, duplicate-email handling and tests, keeping the service coverage gate at 100%.
   How I checked: looked at the sign-in page and `src/routes/auth.js`: there is no sign-up route.
8. **The `x-powered-by: Express` header reveals the framework** (low risk). Next step: `app.disable('x-powered-by')` in `server.js`.
   How I checked: `curl -i` against the live site on 2026-12-12.
9. N. **No spacing or type scale.** Only the colours and `--radius` are variables in `public/style.css`; spacing and font sizes are typed numbers. This is the one unticked item in `docs/UI.md`. Next step: add `--space-*` and `--text-*` variables to `:root` and use them in the rules.
   How I checked: `grep -n -A25 ":root" public/style.css` shows 10 colour and radius variables, and padding and gap values such as `12px 24px` and `20px` typed directly in the rules.


## 8. Model feature
- **What leaves the app:** the session name, category, date, location and the owner's notes, with e-mail addresses removed from the notes. No student data. My key is on the free tier, where Google's pricing page says the data may be used to improve its products; the paid tier says it is not.
- **Cost per call:** about 120 input and 50 output tokens (estimated from the prompt length in `src/model/gemini.js`, not measured). At the paid-tier list price of `gemini-3.5-flash-lite` on 2026-12-12 ($0.30 per 1M input tokens, $2.50 per 1M output tokens) that is about $0.00016 per suggestion. My key is on the free tier, so I paid nothing.
- **Key on:** the owner sees "from the AI model", saves the text with "Use this description", and a student sees it on the details page. ![model on](docs/ui/model-on.png)
- **Key off (provider down):** the session is still created and the suggestion says "automatic fallback" with a sentence built from the details. Nothing is saved until the owner accepts it. ![model off](docs/ui/model-off.png)
- A request also falls back after 5 seconds, or if the answer is empty or longer than 600 characters (covered by tests).

How I checked: created sessions on the live site with the key set and with it removed in Render. The first prompt had no instruction and the model answered with a question; I added one instruction line and the output became two plain sentences. The price is from https://ai.google.dev/gemini-api/docs/pricing, read on 2026-12-12.

## 9. MCP
- **Tools exposed:** five in total. Three belong to UniClubs and read the same service functions as the HTTP routes, so the same rules apply (tests in `test/mcp.test.js`): `list_upcoming_sessions` (students and club owners), `list_my_registrations` (students only), `list_club_registrations` (club owners, own clubs only). Two are leftovers from the course template, `find_lecture` and `count_lectures`. They read only the public `mcp-server/lectures.json`, do not touch the database and do not check the caller. I kept them because the course's `mcp-server/check.mjs` expects `find_lecture`.
- **Who may call them and what a token grants:** the server starts as a local process and takes the caller from the `MCP_USER_EMAIL` environment variable (line 94 of `mcp-server/server.js`). There is no token: whoever starts the process chooses the identity. Whoever can start it with a chosen `MCP_USER_EMAIL` acts as that user, including a club owner, so it must only run on a trusted machine.
- **Deployed?** No. It is not deployed. With an identity taken from an environment variable it must not be reachable from the internet. Deploying it would first need real authentication.

How I checked: `grep -rn "find_lecture\|count_lectures" test/ mcp-server/` showed the two template tools in `server.js` and `check.mjs` only. `node --env-file-if-exists=.env --test test/mcp.test.js` passes: it starts the server as a child process for each caller and checks that a student gets an error on `list_club_registrations` and an unknown caller gets an error on every tool.