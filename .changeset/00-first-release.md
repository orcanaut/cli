---
"orcanaut": minor
---

First release: `orcanaut` is the command line client of Orcanaut Cloud. Sign in with GitHub
(`login`, device flow), choose an organization (`org use|list`; the first sign-in makes one), list
projects and link one to a repository (`project list|check|link`), push skill versions (`push`) and read them
(`skill show|diff`), assign skills (`skill assign|unassign|list`), manage task packs
(`pack list|show|generate`), start evals in the cloud (`eval [--runs n] [--wait]`) and read their
state and reports (`status`, `report`). `ORCANAUT_TOKEN` and `ORCANAUT_ORG` for CI; exit codes 0
pass, 1 fail, 2 inconclusive, 3 fix your setup, 4 infrastructure. Organization administration (members, API tokens, the GitHub
connection, billing, new projects) is on the web at `https://cloud.orcanaut.com/<org>/settings`.
