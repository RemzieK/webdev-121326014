# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [ ] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: `grep -n -A25 ":root" public/style.css` shows 10 variables, all colours plus `--radius`, used 31 times. There are no spacing or font-size variables: spacing and sizes are typed as numbers in the rules (for example `padding:12px 24px`, `gap:20px`), and a few colours are written directly (`#fff`, `#c7caff`). So only the colours are tokenised.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: in the DevTools device toolbar on the live site I set the width to 380, 768 and 1280 on /events and /owner. And in the console `document.documentElement.scrollWidth` returned width 380. The bar now wraps onto two lines and nothing overlaps. 768 and 1280 fit as before well and doesn't overlap.
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: `.skeleton` in `public/style.css` (line 149) has a fixed `height:92px` and `margin-bottom:14px`, so the loading blocks reserve space before the data arrives.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: throttled to Slow 4G in DevTools and reloaded /my-registrations on the live site; grey skeleton cards are in the page HTML, so they show at once, until /api/registrations answers (docs/ui/loading.png).
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: signed in as a student with no registrations; the page says "You have not registered for any session yet" and links to Browse sessions (docs/ui/empty.png).
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked:blocked /api/registrations with a Block request URL rule and reloaded; the page shows "Could not load your registrations." with a Retry button, no JSON or stack trace. After removing the rule, Retry brought the list back (docs/ui/error.png).
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: on /events on the live site, signed in as a student, I clicked Register on "Intro to Node.js (Coding Club)". The message "You are registered." appeared, the button changed to "Cancel registration" and the places went from 30/30 to 29/30. I clicked Cancel registration: "Registration cancelled." appeared, the button changed back to Register and the places returned to 30/30. The page was not reloaded either time.

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: on the live site I did not touch the mouse. I tabbed through the sign-in form, typed the e-mail and password and pressed Enter, tabbed to Register on a session and pressed Enter, then tabbed to Sign out and pressed Enter.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: on the live site I pressed Tab through the sign-in form, the nav, the Register and Details buttons and Sign out; every focused element showed an outline.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Lighthouse (Chrome DevTools), Accessibility, Desktop, on the live site /events scores 96 and /owner 97, and no contrast failure is listed on either page.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: `grep -n "<input\|<textarea\|<select\|<label" public/*.html` lists every field on login.html and owner.html; each has a `<label for="...">` with the same id as its input (email, password, club, name, date, day, time, room, capacity, description). The other pages have no inputs.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: `grep -n "<title>" public/*.html` shows a different, meaningful title on each of the 6 pages (for example "Sign In - UniClubs", "Dashboard - UniClubs"). `grep -L 'lang="en"' public/*.html` printed nothing, so every page has `lang="en"`.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: inspected four elements on the live site in DevTools (Elements, box model).

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: on /owner on the live site with a custom 5 s latency profile, I filled the form with an empty description and clicked Create session. While the request was pending, the button turned grey and could not be clicked (`submit.disabled = true`, line 128 of public/owner.html); the screenshot shows the `events` request still pending. There is no "Thinking..." text, only the disabled button (docs/ui/model-thinking.png).
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: removed GEMINI_API_KEY in Render and created a session on /owner; the session was still created and the suggestion said "automatic fallback" (docs/ui/model-off.png).
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: with the key on, the suggestion box says "from the AI model" and nothing is saved until I click "Use this description" (docs/ui/model-on.png).

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: not built. `grep -n "prefers-color-scheme" public/style.css` prints nothing, so the app has one light theme. I kept a single palette so I only have to check contrast and the focus outline against one set of colours. If I add dark mode later, I will define the colours as variables first and re-run the contrast check.

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing. A link to them is enough; they do not have to be in the repo. -->
![loading state](ui/loading.png)
![content state](ui/content.png)
![empty state](ui/empty.png)
![error state](ui/error.png)
![model on, suggestion from the AI model](ui/model-on.png)
![model on, student view](ui/model-on-student-view.png)
![model off, automatic fallback](ui/model-off.png)