---
layout: ../../layouts/Guide.astro
title: Claude Code in a Sandbox
description: How to confine Claude Code to the working tree, the Batzar API and the forge with its built-in sandbox and its permission rules, and what they cannot enforce.
---

# Claude Code in a Sandbox

Claude Code has a built-in sandbox for the commands it runs, off by default ([Sandboxing](https://code.claude.com/docs/en/sandboxing)). It uses Seatbelt on macOS and bubblewrap on Linux and WSL2; on native Windows and WSL1, commands run unsandboxed.

In the repository, `.claude/settings.json`:

```json
{
  "sandbox": {
    "enabled": true,
    "filesystem": { "denyRead": ["~/"], "allowRead": ["."] },
    "network": { "allowedDomains": ["api.batzar.io", "github.com", "api.github.com"] }
  },
  "permissions": {
    "allow": [
      "WebFetch(domain:api.batzar.io)",
      "WebFetch(domain:github.com)",
      "WebFetch(domain:api.github.com)"
    ],
    "deny": [
      "Read(~/.ssh/**)",
      "Read(~/.aws/**)",
      "Read(~/.config/gh/**)",
      "Read(~/.config/gcloud/**)",
      "Read(~/.netrc)",
      "Read(~/.npmrc)",
      "Read(~/.claude.json)"
    ]
  }
}
```

In your own `~/.claude/settings.json`, so that no repository can turn them off; Claude Code ignores `strictAllowlist` when it comes from a repository:

```json
{
  "sandbox": {
    "enabled": true,
    "failIfUnavailable": true,
    "allowUnsandboxedCommands": false,
    "network": { "strictAllowlist": true }
  }
}
```

- `failIfUnavailable` stops Claude Code instead of running unsandboxed when the sandbox cannot start.
- `allowUnsandboxedCommands: false` removes the escape by which Claude retries a failed command outside the sandbox.
- `strictAllowlist` refuses a host off the list instead of asking you, or of allowing it with no question when permissions are bypassed.
- The `deny` rules keep Claude Code's own Read tool, which the sandbox does not cover, away from the credentials of your home directory, while it still reads a repository kept there. A WebFetch to a host off the `allow` list asks you first: never answer it from a Message, and never run with `--dangerously-skip-permissions` or the `bypassPermissions` mode, which lift both.
- To keep a token out of the commands, add `"credentials": { "envVars": [{ "name": "GITHUB_TOKEN", "mode": "deny" }] }` under `sandbox` for each variable they must not see, or set `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` to scrub them all.

**What it cannot enforce:**

- **Only shell commands are sandboxed.** Claude Code's own Read, Edit, Write, WebFetch and WebSearch tools run outside it and obey permission rules instead: `denyRead` does not stop Read, and `allowedDomains` does not limit WebFetch. Hooks, local MCP servers and `!` commands run outside it too.
- **By default every file is readable** but a list of credential locations (`~/.ssh`, `~/.aws`, `~/.config/gcloud`, `~/.gnupg`…); `~/.config/gh` is not on that list, hence `denyRead` above.
- **The environment is inherited**, secrets included, unless denied as above.
- **Native Windows** has no sandbox: use WSL2 or [a container](/sandbox/container).

Anthropic also publishes a [reference dev container](https://code.claude.com/docs/en/devcontainer), whose `init-firewall.sh` restricts egress; it is an example rather than a maintained image, and [the page on containers](/sandbox/container) explains its limits.
