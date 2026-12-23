---
"@orcanaut/cli": patch
---

`login` keeps waiting through a dropped connection or a server error instead of ending the sign-in. When the API cannot be reached, the message says why (unknown host, connection refused, certificate). `pack validate --timeout` ends a hung test command with everything it started. `pack instructions` keeps the skill's files on Windows. `project check` without `--wait` says where its result is, not how to start another check. A `--timeout` above a week is exit 3.
