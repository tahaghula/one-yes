# Working on this project

[README.md](README.md) says what it promises: one yes pays one refund. `npm test` checks it for both versions.

## Code Review Rules

- Treat it as P1 when something the model sent is used before `ask` in `src/tools.mjs` has checked it, or decides which refund a yes or a payment belongs to.
- Treat it as P1 when a change works in one version only. `test/contract.mjs` runs every check on both.
- In `src/with-langgraph.mjs`, resuming without the question's id is a P1: the answer would go to whatever question is waiting.
