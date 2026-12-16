---
"orcanaut": minor
---

First release: `orcanaut` is the command line client of Orcanaut Cloud. Sign in with GitHub
(`login`, device flow), choose an organization (`org use|list`; the first sign-in makes one), manage
members by GitHub login (`member list|add|role|remove`), connect GitHub (`connect github`), add
projects (`project add|list|check|repo set`), push skill versions (`push`) and read them
(`skill show|diff`), assign skills (`skill assign|unassign|list`), manage task packs
(`pack list|show|generate`), start evals in the cloud (`eval [--runs n] [--wait]`) and read their
state and reports (`status`, `report`). `ORCANAUT_TOKEN` and `ORCANAUT_ORG` for CI; exit codes 0
pass, 1 fail, 2 inconclusive, 3 fix your setup, 4 infrastructure.
