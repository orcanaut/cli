---
"@orcanaut/cli": minor
---

`orcanaut push` needs `--kind skill` or `--kind plugin`; without it, push stops with a message before any request. Scripts and CI that run `orcanaut push <folder>` must add `--kind skill`.
