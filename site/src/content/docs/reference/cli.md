---
title: CLI by command
description: Every command, option, exit code and setting of the Orcanaut CLI.
---

Most commands talk to the Orcanaut API (`https://api.orcanaut.com`); evals never run on your machine. Only
[`tasks validate`](/reference/cli/tasks/#orcanaut-tasks-validate-dir) runs your project's install and test commands there.
`orcanaut <command> --help` prints the same options. `--org <org>` works with every command except
`login` and `logout`, before or after the command name; `--json` prints the API's answer as JSON on
stdout (messages and progress always go to stderr).

## Sign-in and organizations

- <a id="orcanaut-login" href="/reference/cli/account/#orcanaut-login"><code>orcanaut login</code></a>
- <a id="orcanaut-logout" href="/reference/cli/account/#orcanaut-logout"><code>orcanaut logout</code></a>
- <a id="orcanaut-whoami" href="/reference/cli/account/#orcanaut-whoami"><code>orcanaut whoami</code></a>
- <a id="orcanaut-org-use-org" href="/reference/cli/account/#orcanaut-org-use-org"><code>orcanaut org use &lt;org&gt;</code></a>
- <a id="orcanaut-org-list" href="/reference/cli/account/#orcanaut-org-list"><code>orcanaut org list</code></a>

## Projects

- <a id="orcanaut-project-list" href="/reference/cli/projects/#orcanaut-project-list"><code>orcanaut project list</code></a>
- <a id="orcanaut-project-check" href="/reference/cli/projects/#orcanaut-project-check"><code>orcanaut project check</code></a>
- <a id="orcanaut-project-link-ownerrepo" href="/reference/cli/projects/#orcanaut-project-link-ownerrepo"><code>orcanaut project link [owner/repo]</code></a>
- <a id="orcanaut-project-use-name" href="/reference/cli/projects/#orcanaut-project-use-name"><code>orcanaut project use &lt;name&gt;</code></a>
- <a id="orcanaut-project-settings-get-key" href="/reference/cli/projects/#orcanaut-project-settings-get-key"><code>orcanaut project settings get [key]</code></a>
- <a id="orcanaut-project-settings-set-key-value" href="/reference/cli/projects/#orcanaut-project-settings-set-key-value"><code>orcanaut project settings set &lt;key&gt; &lt;value&gt;</code></a>
- <a id="orcanaut-project-settings-validate-file" href="/reference/cli/projects/#orcanaut-project-settings-validate-file"><code>orcanaut project settings validate [file]</code></a>
- <a id="orcanaut-project-settings-unset-key" href="/reference/cli/projects/#orcanaut-project-settings-unset-key"><code>orcanaut project settings unset &lt;key&gt;</code></a>

## Organization administration (in Orcanaut Cloud)

The CLI is for working with skills and evals. The organization is administered in Orcanaut Cloud, in its
settings; the CLI has no commands for it:

| Task | Where |
|---|---|
| Members: invite by GitHub login, change a role, remove | `https://cloud.orcanaut.com/<org>/settings/members` |
| API tokens: create, revoke | `https://cloud.orcanaut.com/<org>/settings/tokens` |
| GitHub connection (the Orcanaut GitHub App) | `https://cloud.orcanaut.com/<org>/settings/connections` |
| Billing | `https://cloud.orcanaut.com/<org>/settings/billing` |
| Organization name, monthly budget, default project | `https://cloud.orcanaut.com/<org>/settings` |
| A new project | `https://cloud.orcanaut.com/<org>/projects` |
| A project's settings (also `orcanaut project settings`) | `https://cloud.orcanaut.com/<org>/projects/<project>/settings` |

## Skills

- <a id="orcanaut-push-folder" href="/reference/cli/skills/#orcanaut-push-folder"><code>orcanaut push &lt;folder&gt;</code></a>
- <a id="skill-lint" href="/reference/cli/skills/#skill-lint"><code>Skill lint</code></a>
- <a id="previews" href="/reference/cli/skills/#previews"><code>Previews</code></a>
- <a id="orcanaut-skill-list" href="/reference/cli/skills/#orcanaut-skill-list"><code>orcanaut skill list</code></a>
- <a id="orcanaut-skill-assign-skill" href="/reference/cli/skills/#orcanaut-skill-assign-skill"><code>orcanaut skill assign &lt;skill&gt;</code></a>
- <a id="orcanaut-skill-settings-get-skill-key" href="/reference/cli/skills/#orcanaut-skill-settings-get-skill-key"><code>orcanaut skill settings get &lt;skill&gt; [key]</code></a>
- <a id="orcanaut-skill-settings-set-skill-key-value" href="/reference/cli/skills/#orcanaut-skill-settings-set-skill-key-value"><code>orcanaut skill settings set &lt;skill&gt; &lt;key&gt; &lt;value&gt;</code></a>
- <a id="orcanaut-skill-settings-unset-skill-key" href="/reference/cli/skills/#orcanaut-skill-settings-unset-skill-key"><code>orcanaut skill settings unset &lt;skill&gt; &lt;key&gt;</code></a>
- <a id="orcanaut-skill-show-skill" href="/reference/cli/skills/#orcanaut-skill-show-skill"><code>orcanaut skill show &lt;skill&gt;</code></a>
- <a id="orcanaut-skill-diff-skill-va-vb" href="/reference/cli/skills/#orcanaut-skill-diff-skill-va-vb"><code>orcanaut skill diff &lt;skill&gt; &lt;vA&gt; &lt;vB&gt;</code></a>

## Eval tasks

- <a id="orcanaut-tasks-list" href="/reference/cli/tasks/#orcanaut-tasks-list"><code>orcanaut tasks list</code></a>
- <a id="orcanaut-tasks-show" href="/reference/cli/tasks/#orcanaut-tasks-show"><code>orcanaut tasks show</code></a>
- <a id="orcanaut-tasks-cancel-id" href="/reference/cli/tasks/#orcanaut-tasks-cancel-id"><code>orcanaut tasks cancel &lt;id&gt;</code></a>
- <a id="orcanaut-tasks-resume-id" href="/reference/cli/tasks/#orcanaut-tasks-resume-id"><code>orcanaut tasks resume &lt;id&gt;</code></a>
- <a id="orcanaut-tasks-generate" href="/reference/cli/tasks/#orcanaut-tasks-generate"><code>orcanaut tasks generate</code></a>
- <a id="orcanaut-tasks-instructions-name" href="/reference/cli/tasks/#orcanaut-tasks-instructions-name"><code>orcanaut tasks instructions [name]</code></a>
- <a id="orcanaut-tasks-pull-skill" href="/reference/cli/tasks/#orcanaut-tasks-pull-skill"><code>orcanaut tasks pull &lt;skill&gt;</code></a>
- <a id="orcanaut-tasks-spec" href="/reference/cli/tasks/#orcanaut-tasks-spec"><code>orcanaut tasks spec</code></a>
- <a id="orcanaut-tasks-validate-dir" href="/reference/cli/tasks/#orcanaut-tasks-validate-dir"><code>orcanaut tasks validate &lt;dir&gt;</code></a>
- <a id="orcanaut-tasks-push-dir" href="/reference/cli/tasks/#orcanaut-tasks-push-dir"><code>orcanaut tasks push &lt;dir&gt;</code></a>

## Evals and reports

- <a id="orcanaut-eval-skill-id" href="/reference/cli/evals/#orcanaut-eval-skill-id"><code>orcanaut eval &lt;skill&gt; [id]</code></a>
- <a id="orcanaut-status-skill" href="/reference/cli/evals/#orcanaut-status-skill"><code>orcanaut status [skill]</code></a>
- <a id="orcanaut-report-skill-version" href="/reference/cli/evals/#orcanaut-report-skill-version"><code>orcanaut report [skill] [version]</code></a>

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Pass, or no gate (no applicable [gate rules](/concepts/gate/) or a completed limited trial with fewer than 3 runs per task), or the command did what it was asked |
| 1 | Fail (`eval --wait`), including a verified violation of a required rule |
| 2 | Inconclusive (`eval --wait`): not enough data to rule out a regression, or the eval paused before it finished measuring (with or without gate rules); the verdict word decides, whatever the project's gate policy |
| 3 | Something to fix on your side: not signed in, no organization or project, an unknown skill, a project without a repository or budget, a bad option, a client too old for the API, a repo check that found something missing |
| 4 | Infrastructure: the API cannot be reached or failed, the eval or the making of tasks ended in error or was canceled, a timeout while waiting |

## Configuration

| Setting | Meaning |
|---|---|
| `ORCANAUT_TOKEN` | API token (`orc_…`) for CI; wins over `orcanaut login` |
| `ORCANAUT_ORG` | Organization (like `--org`); required with an API token |
| `ORCANAUT_PROJECT` | Project for the `project` commands (like `--project`; wins over `project use`) |
| `ORCANAUT_API_URL` | API address (default `https://api.orcanaut.com`) |
| `ORCANAUT_CONFIG_DIR` | Config folder (default `$XDG_CONFIG_HOME/orcanaut`, else `~/.config/orcanaut`; `%APPDATA%\orcanaut` on Windows) |

The config folder holds `config.json` (the organization from `login` or `org use`, the project
from `project use`, the project commands you accepted for `tasks validate`) and
`credentials.json` (the token, mode 0600). Nothing is written into your repository. Every request
sends `Orcanaut-Client: cli/<version>`; when the API needs a newer client it answers
`426 client_too_old` and the CLI says which version to install.

## CI

[Gate a pull request](/guides/ci/) with a scoped token, a preview and an explicit PASS check.
