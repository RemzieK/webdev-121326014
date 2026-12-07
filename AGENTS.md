# Instructions for the agent

Read this file at the start of every session. Keep it short and correct; update it when the project changes.

## Project
A university club scheduling and registration platform where club owners publish weekly club sessions and students browse a shared calendar and register for individual sessions. Club owners can manage their sessions and view registered students.
See `SPEC.md` for goals, non-goals and acceptance criteria.

## Commands
- Install: npm install
- Run: npm start
- Test: npm test
- Coverage: node --test --experimental-test-coverage --test-coverage-include='src/**' --test-coverage-exclude='test/**'
- MCP server: npm run --silent mcp

## Conventions
-  Node.js with Express. Server code is in src/: routes/ (HTTP only), services/ (all business rules), data/ (the only place SQL is written). Browser code is in public/. Migrations are numbered .sql files in migrations/.
- Tests are *.test.js files in test/, run with node:test. Every test title contains the AC id it proves.
- Business rules live in src/services/ and know nothing about HTTP. Routes stay thin. Prefer built-in modules; ask before adding any package.

## Layers
<!-- Fill in the file or folder for each layer. -->
- src/routes/ receives the request, src/services/ holds the rules, src/data/ talks to SQLite.
Requests arrive two ways and both end in the same place:

- HTTP route handler → service → data access → database
- MCP tool → **the same service** → data access → database

A route handler reads the request and turns a result into a status code. A service holds the
rules and knows nothing about HTTP or about MCP. Only the data layer writes SQL. An MCP tool
that talks to the database directly is a second, unguarded way into your data: never add one.

## The model feature
<!-- Provider, env var, and the call site. -->
-  The provider is named in exactly one file: `src/services/description.js`
- The key comes from an environment variable and is never committed or logged.
- Every call has a timeout and a deterministic fallback, so the app still works when the provider is down or rate-limited.
- The model's output is re-checked against real data before anything is saved or shown.
- Tests never call the provider: they pass in a fake client.

## The MCP server
<!-- Where it lives and how it authenticates. -->
- Lives in `mcp-server/`, grew out of Exercise 1.
- Every tool calls a service function; none touches the data layer or the database directly.
- It carries a user, and enforces exactly the same authorization rules as the HTTP API.
- Adding a tool means adding a row to the table in `SPEC.md` too.

## Tests and coverage
- Every acceptance criterion in `SPEC.md` has an id like `AC-3`, and a test whose title contains that id.
- The coverage gate runs in CI: 100% of the service layer, 80% overall.
- A test is evidence. Changing a test so the code passes destroys the evidence.

## Always ask before
- deleting files or folders
- editing a migration that has already run
- installing or removing dependencies
- pushing, tagging or changing CI
- anything that touches secrets or `.env`
- changing an authentication or authorization rule
- adding, renaming or removing an MCP tool
- changing a coverage threshold
- sending user data to a third-party model
- changing the registration deadline rule or the capacity rule

## Never
- commit secrets, passwords, API keys or an OAuth client secret
- weaken or delete a test to make it pass
- lower a coverage threshold or switch off a CI job to make the build green
- add an MCP tool that reaches past the service layer
- log a prompt that contains somebody's personal data
