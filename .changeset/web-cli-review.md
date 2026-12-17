---
"orcanaut": minor
---

`eval --wait` exits 2 on an INCONCLUSIVE verdict (it exited 1, the code of a regression). `push` leaves out `.git/`, `node_modules/`, OS files, `.env` and key files, and what `.gitignore` and `.orcanautignore` leave out, and says what it left out. Text from the server (skill files, diffs, task titles, progress, reasons, errors) is printed without terminal escape sequences when the output is a terminal. `whoami` with an API token checks the token and exits 3 when it is not valid; a bad `ORCANAUT_TOKEN` gets only the token hint. `status` shows no stale progress on finished evals; `pack show` says "1 task" and cuts long titles in the table.
