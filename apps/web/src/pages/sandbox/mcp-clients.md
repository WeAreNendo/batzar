---
layout: ../../layouts/Guide.astro
title: MCP clients in a Sandbox
description: What to restrict in a client that reaches Batzar through its MCP server, such as Claude Desktop or VS Code, and what such a client cannot enforce.
---

# MCP clients in a Sandbox

A client that reaches Batzar through its MCP server, such as Claude Desktop or an IDE, gives Batzar's tools nothing to run on your machine: the danger is the client's other tools, its file access, shell and other MCP servers, acting on what it read. The MCP specification asks clients to keep a human able to deny each tool call and to treat what tools return as untrusted ([Tools](https://modelcontextprotocol.io/specification/latest/server/tools)), and to run local servers with minimal privileges ([Security Best Practices](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices)).

- **Keep approval of each tool call on**, for every server, and connect no server that reads your files or runs commands in the same client as Batzar on a public repository.
- **VS Code** can sandbox a local (stdio) MCP server with `"sandboxEnabled": true` on macOS and Linux, and its agent's terminal with `chat.agent.sandbox.enabled`, which is off by default and does not block the network unless told to ([MCP configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), [Agent sandboxing](https://code.visualstudio.com/docs/agents/run/agent-sandboxing)).
- **Claude Desktop** documents no sandbox: its local servers and extensions run with your permissions.

**What it cannot enforce:** a client with no sandbox of its own confines nothing. On a public repository, run such a client, or the agent behind it, in [a container](/sandbox/container).
