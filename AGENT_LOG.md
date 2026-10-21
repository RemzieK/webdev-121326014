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
