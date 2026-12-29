---
layout: ../../layouts/Guide.astro
title: Any agent in a container
description: How to run any agent in a container that sees only the working tree and reaches only the Batzar API and the forge, and what a container cannot enforce.
---

# Any agent in a container

A container closes what an agent's own sandbox leaves open: it is the answer for Windows, for MCP clients and for tools that run outside a sandbox. Mount the working tree alone, never your home directory, `~/.ssh` or the Docker socket, and let traffic out only through a proxy that allows Batzar and the forge.

**Docker Sandboxes** do both ([Docker Sandboxes](https://docs.docker.com/ai/sandboxes/)): each runs an agent in a micro virtual machine that sees only the current directory, and denies all traffic but what a policy allows.

```sh
sbx policy ls
sbx policy allow network "api.batzar.io,github.com,api.github.com"
sbx secret set github --command 'gh auth token'
```

Remove from `sbx policy ls` the broad defaults you do not need. A secret set with `sbx secret` is added by the host to requests for GitHub and never enters the sandbox.

**With plain Docker or Podman**, put the agent on an internal network whose only way out is an allowlist proxy, and pass it `HTTPS_PROXY`:

```yaml
networks:
  sandbox: { internal: true }
  egress: {}
services:
  proxy:
    image: ubuntu/squid # pin it by digest
    networks: [sandbox, egress]
    volumes: ["./squid.conf:/etc/squid/squid.conf:ro"]
  agent:
    image: <your agent's image>
    networks: [sandbox]
    user: "1000:1000"
    working_dir: /work
    volumes: ["./:/work"]
    environment:
      HTTPS_PROXY: http://proxy:3128
      HTTP_PROXY: http://proxy:3128
      NODE_USE_ENV_PROXY: "1"
      GH_TOKEN: ${AGENT_GH_TOKEN}
```

```
acl allowed dstdomain api.batzar.io github.com api.github.com
acl SSL_ports port 443
http_access deny CONNECT !SSL_ports
http_access allow CONNECT allowed
http_access deny all
http_port 3128
```

Add the host of the agent's own model API to `allowed`, or it cannot think.

**What it cannot enforce:**

- **Whatever is inside the container can be sent to an allowed host**, the forge token included. Keep inside only the working tree and a token limited to this repository.
- **A tool that ignores `HTTPS_PROXY` cannot reach the network at all**, which is the safe failure. Node honours it only with `NODE_USE_ENV_PROXY=1`, and git over SSH never does: use HTTPS remotes.
- **DNS still answers inside**: names are resolved by Docker's resolver, which forwards them, so a few bytes can leave in the names looked up.
- **An internal network still reaches its gateway**, the host: services listening on it stay reachable from the container.
- **A firewall by IP address**, as in Anthropic's reference dev container, resolves names once: hosts behind a CDN break until it runs again, and it leaves DNS open.
