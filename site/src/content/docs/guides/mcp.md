---
title: Connect an agent with MCP
description: Use Model Context Protocol to read published skills from Skill Registry.
---

Skill Registry requires an eligible Team or Enterprise organization. Developer cannot enable it.
This connection lets a client read published skills. MCP servers bundled in a [plugin](/concepts/skills/#plugins) are separate.

1. Ask an admin to enable **Organization settings → Skill Registry**. Agents get [the newest version](/cloud/skills/#skill-registry) of each published skill. Only skills qualify. Cloud has no publish button.
2. Under **Distribution**, choose **Connect an agent**. This opens the MCP dialog on **Skills**.
3. Select your app. Use the server address for this organization. For Claude Code, run the displayed `claude mcp add` and `claude mcp login` commands.
4. Verify the app and organization before approving in the browser.
5. Check [Connections](/cloud/connections/#connected-agents) and ask the agent to list skills.

Empty list? Check that a skill is published and that its versions are not [held back](/cloud/skills/#skill-registry).

Disconnect in Connections to stop further reads. Copies already loaded remain with the client.
