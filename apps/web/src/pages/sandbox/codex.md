---
layout: ../../layouts/Guide.astro
title: Codex in a Sandbox
description: How to confine Codex to the working tree, the Batzar API and the forge with a permission profile and its network proxy, and what they cannot enforce.
---

# Codex in a Sandbox

Codex sandboxes the commands it runs and its own file operations ([Sandboxing](https://learn.chatgpt.com/docs/sandboxing), [Permissions](https://learn.chatgpt.com/docs/permissions)): Seatbelt on macOS, bubblewrap and seccomp on Linux and WSL2, its own sandbox on native Windows. Its long-standing `workspace-write` mode limits writes to the working tree but not reads, and turns the network on or off as a whole. Limiting reads, and the network by domain, needs a **permission profile** (beta) and the network proxy (experimental), in `~/.codex/config.toml`:

```toml
default_permissions = "batzar"
approval_policy = "on-request"

[features]
network_proxy = true

[permissions.batzar]
extends = ":workspace"

[permissions.batzar.filesystem]
":root" = "deny"
":minimal" = "read"
":tmpdir" = "deny"
":slash_tmp" = "deny"

[permissions.batzar.filesystem.":workspace_roots"]
"." = "write"

[permissions.batzar.network]
enabled = true

[permissions.batzar.network.domains]
"api.batzar.io" = "allow"
"github.com" = "allow"
"api.github.com" = "allow"

[shell_environment_policy]
inherit = "core"
ignore_default_excludes = false
```

- `":root" = "deny"` with the working tree writable is the documentation's workspace-only example: nothing of your home directory is readable.
- `inherit = "core"` passes only basic variables to commands, and `ignore_default_excludes = false` drops those named like `KEY`, `SECRET` or `TOKEN`, which Codex otherwise keeps.
- Never run it with `--dangerously-bypass-approvals-and-sandbox` (`--yolo`).

**What it cannot enforce:**

- **Without `network_proxy`, domains are not filtered**: the network is all or nothing. The proxy is experimental and profiles are beta; both may change.
- **The proxy does not filter web search, MCP servers or OpenAI's hosted tools.** MCP servers run in their own process, and the documentation does not say they are sandboxed.
- **Without a profile**, reads outside the working tree are allowed.
