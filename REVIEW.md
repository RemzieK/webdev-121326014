Review of my own project (UniClubs)

## Findings
| ID | Title | Severity | Location | Source | Verdict | Evidence |
|----|-------|----------|----------|--------|---------|----------|
| R1 | The .html page guard compares raw paths and can be bypassed with percent-encoding | <medium> | src/server.js PROTECTED_FILES guard before express.static | pass A (A9), pass B (B3) | <confirmed> | Signed out, `curl -i http://localhost:3000/events.html` gave <status>, `curl -i http://localhost:3000/%65vents.html` gave <status>. |
| R2 | Owner pages are served to any signed-in user, and a test asserts this (authorization) | <medium> | src/routes/pages.js (only !req.user); test/pages.api.test.js "returns its HTML when the user is signed in" | pass B (B2) | <confirmed> | Signed in as a student, `GET /owner` returned <status/what I saw>. The API still returns 403 to a student for owner actions. AC-10 says a student is denied. |
| R3 | Status messages are not announced and focus is lost after Register or Cancel (UI / accessibility) | low | public/app.js toast; public/events.html loadEvents | pass B (B8) | <confirmed> | `grep -n "aria-live\|role=" public/app.js` finds nothing. After Tab to Register and Enter, focus went to <where>. |
| R4 | Layering: the browser guesses the role from the status of GET /api/registrations, and /api/events returns two shapes chosen in the route | low | public/app.js mountNav; src/routes/events.js; src/services/events.js vs src/services/sessions.js | pass B (B9) | <confirmed> | With /api/registrations blocked in DevTools the nav showed <what>. /api/events with and without `week` returned <different fields>. READINESS already records the extra request. |

## Precision per pass
Precision is confirmed divided by (confirmed plus false positive); unsure findings are counted separately. Only the findings kept in this table are counted.

## Confirmed issues no agent found

Model feature: createSession always passes notes: '', so the e-mail scrubber is never reached; the session name, club name, date and room go to Google as typed.
MCP server: handle reads msg.params.name without a guard, and identity comes from MCP_USER_EMAIL. Not fixed in this exercise; low severity.

## Replies to the review of my project
R1: not fixed
R2: not fixed
R3: not fixed
R4: not fixed