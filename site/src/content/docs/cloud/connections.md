---
title: Connections
description: Connect GitHub so Orcanaut can read your repositories. Cloud only.
---

Orcanaut reads repositories through the **Orcanaut GitHub App**. **Organization settings → Connections** lists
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

To connect an agent on Team or Enterprise, open **Organization settings → [Skill Registry](/cloud/skills/#skill-registry)**
and choose **Connect an agent**. Follow the instructions for your app and sign in.

Under **Organization settings → Connections**, members see their own agent sign-ins. Admins see everyone's.
Choose **Disconnect** to end a sign-in, even while the organization has the registry turned off.
This prevents further reads through that sign-in. Files already loaded can remain on the device.
