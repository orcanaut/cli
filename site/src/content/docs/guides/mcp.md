---
title: Connect an agent with MCP
description: Use Model Context Protocol to read published skills from Skill Registry.
---

Skill Registry requires an eligible Team or Enterprise organization. Developer cannot enable it.
This connection lets a client read published skills. MCP servers bundled in a [plugin](/concepts/skills/#plugins) are separate.

1. Ask an admin to enable **Skill Registry** under **Organization settings**. Check the [publication policy](/cloud/skills/#skill-registry). Cloud currently has no publish button. A plugin cannot be published.
2. Choose **Connect an agent**, select your app and use the server address shown for this organization. For example, with **Claude Code**, run the displayed `claude mcp add` and `claude mcp login` commands in your terminal.
3. Check the app and organization before approving in the browser. Confirm the agent appears under [Connections](/cloud/connections/#connected-agents) and ask it to list skills.
4. If the list is empty, check that a skill is published and has a qualifying regular version. A policy requiring PASS excludes previews and NO GATE.

Disconnect in Connections to stop further reads. Copies already loaded remain with the client.
