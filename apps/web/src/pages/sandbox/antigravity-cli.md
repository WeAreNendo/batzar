---
layout: ../../layouts/Guide.astro
title: Antigravity CLI in a Sandbox
description: How to confine Antigravity CLI to the working tree, the Batzar API and the forge with its terminal sandbox and its permission rules, and what they cannot enforce.
---

# Antigravity CLI in a Sandbox

Antigravity CLI (`agy`), which replaced Gemini CLI, sandboxes the shell commands its agent runs ([Terminal sandbox](https://antigravity.google/docs/sandbox?tab=cli)): Linux namespaces, Seatbelt on macOS, an AppContainer on Windows 11 24H2 or later with its August 2026 update. A sandboxed command writes to the working tree, temporary directories and build caches, reads system directories, and sees nothing else that is not mounted; `~/.ssh`, `.env`, `~/.git-credentials` and configuration folders such as `~/.config` are blocked. It has no network but the domains you allow with `read_url` rules, and reads or writes a path outside the working tree only through a `read_file` or `write_file` rule ([Agent permissions](https://antigravity.google/docs/permissions?tab=cli)).

In `~/.gemini/antigravity-cli/settings.json`, writing your home directory's absolute path in place of `/home/you`, since the sandbox needs absolute paths in rules:

```json
{
  "agentMode": "",
  "enableTerminalSandbox": true,
  "toolPermission": "proceed-in-sandbox",
  "permissions": {
    "allow": ["read_url(api.batzar.io)", "read_url(github.com)"],
    "deny": [
      "read_file(/home/you/.ssh)",
      "read_file(/home/you/.aws)",
      "read_file(/home/you/.config/gh)",
      "read_file(/home/you/.config/gcloud)",
      "read_file(/home/you/.netrc)",
      "read_file(/home/you/.npmrc)"
    ]
  }
}
```

Then start it from an environment that holds no other secret:

```sh
env -i HOME="$HOME" PATH="$PATH" TERM="$TERM" GH_TOKEN="$AGENT_GH_TOKEN" agy --sandbox
```

- `read_url(github.com)` covers its subdomains, `api.github.com` included. The same rules let the agent's own web reader fetch these hosts, and no other without asking you.
- `"agentMode": ""` keeps the `default` mode. The `auto` mode, the default since v1.5.7 where it is available, decides by itself which commands may run outside the sandbox, and since v1.5.14 lets the agent read files outside the working tree without asking.
- `proceed-in-sandbox` runs sandboxed commands without asking, and asks before any command outside the sandbox: never approve one from a Message.
- The `deny` rules hold the agent's own file tools, which the sandbox does not cover, away from the credentials of your home directory; a denied read is also a denied write. Inside the sandbox, a denied path is hidden from commands too.
- Never run it with `--dangerously-skip-permissions` or `"toolPermission": "always-proceed"`.

**What it cannot enforce:**

- **Only shell commands are sandboxed.** The agent's own file tools, its web reader, its browser subagent and MCP servers run outside it, held by permission rules and approval prompts instead. The documentation does not say that MCP servers are sandboxed.
- **When the sandbox is not available**, on Windows 10, older Windows 11 builds, or Linux hosts and containers that block unprivileged user namespaces, `--sandbox` and `enableTerminalSandbox` have no effect, and nothing stops the CLI from starting: every command then asks for approval. Use [a container](/sandbox/container).
- **A `command(…)` allow rule lets that command run outside the sandbox without asking**, whatever it does there: add none, or only for commands that reach no network and no file outside the working tree.
- **The agent's own file tools read the whole working tree without asking**, a `.env` included, which the sandbox hides only from commands.
- **The environment passed to commands** is not documented, hence `env -i`.
- **With your own proxy** (`sandboxProxy`), the network allowlist is your proxy's, not Antigravity CLI's.
