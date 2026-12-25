---
title: Connections
description: Connect GitHub so Orcanaut can read your repositories, and see and end connected agents. Cloud only.
---

Orcanaut reads repositories through the **Orcanaut GitHub App**. **Settings → Connections** lists
the GitHub accounts and organizations it is installed on.

- **Connect GitHub** (admins) opens GitHub, where you choose the account and the repositories the
  app may read: all of them or selected ones. You return to the page in Orcanaut you started from.
- To give access to more repositories, or fewer, change the installation on GitHub. Orcanaut
  notices: a project whose repository is no longer reachable shows it.
- **Remove** (admins) forgets the connection in Orcanaut; its projects show the connection as lost.
  Uninstalling the app is done on GitHub.

The app has read-only access to the contents and metadata of the repositories you choose. It never
writes to them.

## Connected agents

Below GitHub, the page lists the coding agents that can read your organization's
[Skill Registry](/cloud/skills/#skill-registry) (see [Connect an agent](/cloud/connect-an-agent/)): the app, who signed in, the last use and when the sign-in ends.
Members see their own agents, admins everybody's.

**Disconnect** refuses the agent's next request. To connect again, its owner approves a new sign-in. When an admin
disconnects somebody else's agent, the organization's history keeps who did it, whose it was and which app; admins read it
in the [API](/api/) (`GET /v1/orgs/{org}/events`).

The list stays after a move to a plan without MCP while a sign-in is left, so you can still end it.
