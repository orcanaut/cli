---
title: Connect an agent
description: Your coding agent reads the skills in your organization's Skill Registry over MCP. Team and Enterprise.
---

On Team and Enterprise, your organization has an **MCP address**. A coding agent that connects to it can read the
skills in the [Skill Registry](/cloud/skills/#skill-registry), always in their latest version. Nothing is installed: when
somebody pushes a new version of a published skill, agents get that one. When these plans open is on
[Plans and limits](/plans/).

```text
https://api.orcanaut.com/mcp/<org>
```

You need to be a member of the organization. An agent can only read; it cannot push, publish or start anything.

## Connect

In Orcanaut Cloud, open **Skills** and choose **Connect an agent**. It shows the address and the steps for your app
with your organization's name filled in. These are the apps we have checked, here for an organization `acme`:

### Claude Code

```sh
claude mcp add --transport http --scope user acme https://api.orcanaut.com/mcp/acme
claude mcp login acme
```

Skills show as `/acme:<skill>`. This needs Claude Code 2.1.331 or newer, and on Claude Team and Enterprise an admin of
Claude has to allow skills from MCP servers. Otherwise Claude reads them with the [two tools](#what-the-agent-gets).

### Codex

```sh
codex mcp add acme --url https://api.orcanaut.com/mcp/acme
```

### OpenCode

Add this to `~/.config/opencode/opencode.json`, then run `opencode mcp auth acme`:

```json
{
  "mcp": {
    "acme": {
      "type": "remote",
      "url": "https://api.orcanaut.com/mcp/acme",
      "oauth": { "clientId": "https://opencode.ai/oauth/opencode/client.json" }
    }
  }
}
```

### Gemini CLI

Add this to `~/.gemini/settings.json`, then type `/mcp auth acme` in Gemini CLI:

```json
{
  "mcpServers": {
    "acme": {
      "httpUrl": "https://api.orcanaut.com/mcp/acme",
      "oauth": { "enabled": true, "clientId": "gemini-cli" }
    }
  }
}
```

### Another app

Add the address as a remote MCP server over HTTP and sign in from the app. The app has to use a client ID metadata
document; an app that can only register itself cannot connect. We have not checked other apps.

## Approve the sign-in

The app opens your browser. If you are signed out, you sign in with GitHub first. The page says which app asks, for
which organization, and where the browser returns to. **Check the app and the organization before you allow it.** An app
that Orcanaut does not know is marked; the name it gives itself is only a claim.

Every sign-in needs a person in a browser, so this does not work in CI, and an [API token](/cloud/api-tokens/) does not
work at this address.

## What the agent gets

| Way | For |
|---|---|
| Skills of the agent's own (the MCP skills extension) | Agents that support it, such as Claude Code |
| Two tools, `list_skills` and `read_skill` | All other agents |

With the tools, the skills do not show in the app's own list of skills. Name one in your request:
"Use the db-migrations skill from acme."

Only published skills are listed, each in its latest version, never a preview or a plugin.

## What differs from an eval

An eval runs the skill as files in the repository. Over MCP some things in `SKILL.md` do nothing:

- the header fields `allowed-tools`, `disallowed-tools`, `hooks`, `model`, `effort`, `context`, `agent`, `background`, `shell`,
  `paths` and `metadata`,
- commands that run when the skill loads (`` !`…` ``) and `@file` references,
- the variables `${CLAUDE_PROJECT_DIR}` and `${CLAUDE_SESSION_ID}`.

Some skills cannot be given to agents at all, so they cannot be published, and a push that would make a published skill
one of them is refused: the `name` in `SKILL.md` is missing or not
the skill's name in Orcanaut, there is no `description`, the header cannot be read or is over 32 KB, a file is over 512 KB, or the skill has more
than 512 files or 16 MB. The Skill Registry holds at most 100 skills.

## End it

A sign-in ends 90 days after you approved it, or after 30 days without use. Then you approve again.

End it sooner in Orcanaut Cloud under [Settings → Connections](/cloud/connections/#connected-agents): the agent's next
request is refused. Signing out of Orcanaut Cloud does not disconnect agents. If you are removed from the
organization, your agents are disconnected.

## What admins see

Admins of the organization see which app each member connected and when it was last used, and which skills each
member's agent downloaded and when, for 90 days. After that only the number of downloads per version is kept, without
names.
