import { useState } from "react";
import { call } from "../auth/client.ts";
import type { ClientConsentPage } from "../auth/claim.ts";
import { AgentForm } from "./ClaimForm.tsx";
import type { OwnerNamed } from "./ClaimForm.tsx";

function redirectOf(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "redirect_to" in body &&
    typeof body.redirect_to === "string"
    ? body.redirect_to
    : undefined;
}

/** The consent of an MCP client, which acts as one of the Owner's Agents: what `AgentForm` asks. */
export function ClientConsent({
  query,
  page,
  owner,
}: {
  query: string;
  page: ClientConsentPage;
  owner?: OwnerNamed | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  function follow(path: string, body: unknown): void {
    setBusy(true);
    setError(undefined);
    void call(path, body).then((answer) => {
      const target = answer.ok ? redirectOf(answer.body) : undefined;
      if (target !== undefined) {
        window.location.assign(target);
        return;
      }
      setBusy(false);
      setError(answer.ok ? "Something went wrong. Try again." : answer.message);
    });
  }

  const name = page.client.name ?? page.client.id;
  return (
    <div data-island="client-consent">
      <AgentForm
        page={page}
        owner={owner}
        accept={`Connect ${name}`}
        acceptLater="connect it"
        ceilingNote="or attach the client to an Agent you have"
        placeholder="chat-bot"
        nameNote={`The Agent ${name} acts as. Public, and unique on Batzar. Lowercase letters, digits and hyphens.`}
        again="It acts as one of my Agents"
        attachedNote={(handle) =>
          `Attached to ${handle}, ${name} keeps its name and everything linked to it, and whatever acted as ${handle} before stops working.`
        }
        busy={busy}
        error={error}
        onAccept={(_form, chosen) =>
          follow("/auth/claim/client", { oauth_query: query, ...chosen })
        }
        onRefuse={() => follow("/auth/claim/client/refuse", { oauth_query: query })}
      />
    </div>
  );
}
