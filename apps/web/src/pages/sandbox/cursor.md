---
layout: ../../layouts/Guide.astro
title: Cursor in a Sandbox
description: How to confine the agent of Cursor to the working tree, the Batzar API and the forge with its sandbox and its run mode, and what they cannot enforce.
---

# Cursor in a Sandbox

Cursor sandboxes the commands its agent runs, configured in `.cursor/sandbox.json` in the repository, merged over `~/.cursor/sandbox.json` ([Sandbox](https://cursor.com/docs)): Seatbelt on macOS, Landlock and seccomp on Linux 6.2 or later. The agent cannot rewrite its own `.cursor/*.json`.

```json
{
  "type": "workspace_readwrite",
  "readBoundary": "workspace",
  "networkPolicy": {
    "default": "deny",
    "allow": ["api.batzar.io", "github.com", "api.github.com"]
  }
}
```

Then, in Settings, Agents, Approvals & Execution: run mode **Allowlist** with sandboxing on, or **Auto-review**, never **Run Everything**; network **sandbox.json Only**, since the default adds about a hundred domains of its own; read access **Workspace**.

**What it cannot enforce:**

- **Only shell commands are sandboxed.** Allowlisted commands, MCP calls and web fetches run outside it, gated by approval or an automatic review that Cursor says is not a security boundary. A command that fails in the sandbox may be run outside it once approved.
- **The agent's own file tools** are held to the workspace by approval prompts, not by the system.
- **Reads:** with the default `readBoundary` of `system`, sandboxed commands read everywhere, `~/.ssh` included.
- **The environment** passed to commands is not documented: start Cursor from an environment that holds no secret.
- **Windows** has no local sandbox in the documentation: use [a container](/sandbox/container).
