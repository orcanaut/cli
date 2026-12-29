---
"@orcanaut/cli": minor
---

Boundary tasks no longer exist. `orcanaut tasks validate` and `orcanaut tasks push` refuse a task folder with `boundary/`: delete the folder, and for a plugin take `boundary` out of `parts` in `tasks.yaml`. `orcanaut tasks instructions` no longer asks for them, and stops for a version without rules.

`orcanaut eval` and `orcanaut report` no longer show their price or the rows "Used when it should" and "Used when it should not".
