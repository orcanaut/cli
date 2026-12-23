---
"@orcanaut/cli": minor
---

`orcanaut push --preview` pushes a skill or plugin as a preview for a pull request: it never becomes a version. In a GitHub Actions `pull_request` job it takes the pull request's number and head commit from the job. `orcanaut eval <skill> --version <label>` evaluates a preview against the latest version, and `orcanaut report <skill> <label>` shows its report. A plain `push` in a `pull_request` job warns that it makes a version, and a push whose content was evaluated as a preview shows that result and whether it holds for the new version.
