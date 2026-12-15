import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import type { LinkedProvider, OfferedProvider } from "../auth/account.ts";
import { call, change, signOut } from "../auth/client.ts";
import { leaveForProvider } from "../auth/landing.ts";
import { addPasskeyHere } from "../auth/passkeys.ts";
import { providerRefusal } from "../auth/refusals.ts";
import type { AccountSession } from "../auth/session.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { Callout } from "@/components/batzar/callout";
import { GitHubMark, GoogleMark } from "@/components/batzar/provider-marks";
import { RelativeTime } from "@/components/batzar/relative-time";
import { SettingsSection } from "@/components/batzar/settings-section";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** The section of the page that a refusal belongs to. */
type Place = "profile" | "passkeys" | "providers";

/** Field value of a submitted form. */
function field(event: FormEvent<HTMLFormElement>, name: string): string {
  return String(new FormData(event.currentTarget).get(name) ?? "").trim();
}

/** What a passkey is called, or what stands for an empty name. */
function passkeyName(name: string | null): string {
  return name === null || name === "" ? "the passkey with no name" : name;
}

function SignInAgain({ what }: { what: string }) {
  return (
    <p>
      {what} a sign-in from the last 10 minutes. <a href="/sign-in?next=/account">Sign in again</a>{" "}
      first.
    </p>
  );
}

/** The mark of a provider, if the website knows it. */
function Mark({ id }: { id: string }) {
  return (
    <span className="flex size-5 shrink-0 [&_svg]:size-full">
      {id === "github" ? <GitHubMark /> : id === "google" ? <GoogleMark /> : null}
    </span>
  );
}

function normalizeOffered(
  offered: ReadonlyArray<OfferedProvider | string>,
): Array<OfferedProvider> {
  return offered.map((entry) =>
    typeof entry === "string" ? { id: entry.toLowerCase(), name: entry } : entry,
  );
}

function providerRedirectUrl(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "url" in body &&
    typeof body.url === "string" &&
    /^https?:\/\//.test(body.url)
    ? body.url
    : undefined;
}

/** The providers linked to the account, plus offered unlinked providers. */
function Providers({
  providers,
  offered,
  email,
  busy,
  linkingId,
  onlyNonEmailMethod,
  onLink,
}: {
  providers: Array<LinkedProvider> | undefined;
  offered: ReadonlyArray<OfferedProvider>;
  email: string;
  busy: boolean;
  linkingId: string | undefined;
  onlyNonEmailMethod: boolean;
  onLink: (provider: OfferedProvider) => void;
}) {
  if (providers === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        Your linked providers could not be read just now. Reload the page in a moment.
      </p>
    );
  }
  const linkedIds = new Set(providers.map((provider) => provider.id));
  const unlinkedOffered = offered.filter((entry) => !linkedIds.has(entry.id));

  return (
    <div className="grid gap-4">
      {providers.length === 0 &&
        (offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No provider is linked, and none is offered here to sign in with.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            No provider is linked. To link one, choose{" "}
            {offered.map((entry) => entry.name).join(" or ")} the next time you sign in, with an
            account whose verified address is <span className="wrap-anywhere">{email}</span>.
          </p>
        ))}

      {(providers.length > 0 || unlinkedOffered.length > 0) && (
        <ul className="divide-y">
          {providers.map((provider) => (
            <li
              key={provider.id}
              data-provider={provider.id}
              className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0"
            >
              <Mark id={provider.id} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{provider.name}</p>
                <p className="text-xs text-muted-foreground">
                  Linked <RelativeTime date={provider.linked_at} prefix="on" />.
                </p>
              </div>
              <ActionDialog
                trigger={{
                  children: "Unlink",
                  variant: "destructive",
                  size: "default",
                  disabled: busy || linkingId !== undefined,
                  "aria-label": `Unlink ${provider.name}`,
                }}
                title={`Unlink ${provider.name}?`}
                description={
                  onlyNonEmailMethod
                    ? `Batzar forgets your ${provider.name} account. You have no passkey registered, so after unlinking ${provider.name} you will sign in using a code sent to ${email}.`
                    : `Batzar forgets your ${provider.name} account. Signing in with ${provider.name} and the same address links it again.`
                }
                submit={`Unlink ${provider.name}`}
                destructive
                onSubmit={() =>
                  outcomeOf(
                    change(`/auth/account/providers/${encodeURIComponent(provider.id)}/unlink`, {}),
                  )
                }
              />
            </li>
          ))}
          {unlinkedOffered.map((entry) => (
            <li
              key={entry.id}
              data-offered-provider={entry.id}
              className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0"
            >
              <Mark id={entry.id} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{entry.name}</p>
                <p className="text-xs text-muted-foreground">
                  Not linked · sign in with {entry.name} using{" "}
                  <span className="wrap-anywhere">{email}</span> to link it.
                </p>
              </div>
              <BusyButton
                type="button"
                variant="outline"
                size="sm"
                busy={linkingId === entry.id}
                disabled={busy || (linkingId !== undefined && linkingId !== entry.id)}
                onClick={() => onLink(entry)}
              >
                {linkingId === entry.id ? `Opening ${entry.name}…` : `Link ${entry.name}`}
              </BusyButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The signed-in Owner's account (`15 A` Parity Two-Column Ledger): Profile, optional `inbox`
 * slot (`InboxEmail`), Passkeys, Sign-in providers (GitHub & Google), and sign-out.
 */
export function Account({
  session,
  providers,
  offered,
  inbox,
}: {
  session: AccountSession;
  /** The providers linked to the account, or `undefined` when the API could not say. */
  providers: Array<LinkedProvider> | undefined;
  /** Providers offered on this deployment (`OfferedProvider` or legacy provider names). */
  offered: ReadonlyArray<OfferedProvider | string>;
  /** Optional Inbox email island slot placed right below Profile. */
  inbox?: ReactNode;
}) {
  const { owner, passkeys } = session;
  const base = "/auth";
  const offeredProviders = normalizeOffered(offered);
  const [busy, setBusy] = useState(false);
  const [linkingId, setLinkingId] = useState<string>();
  const [error, setError] = useState<{ at: Place; message: string } | undefined>();

  async function run(at: Place, task: () => Promise<string | undefined>): Promise<void> {
    setBusy(true);
    setError(undefined);
    const failure = await task();
    if (failure !== undefined) {
      setError({ at, message: failure });
      setBusy(false);
    }
  }

  function rename(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const name = field(event, "name");
    void run("profile", () => change(`${base}/update-user`, { name }));
  }

  function addPasskey(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const name = field(event, "name");
    void run("passkeys", async () => {
      const failure = await addPasskeyHere(name);
      if (failure === undefined) {
        window.location.reload();
      }
      return failure;
    });
  }

  function renamePasskey(id: string, event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const name = field(event, "name");
    void run("passkeys", () => change(`${base}/passkey/update-passkey`, { id, name }));
  }

  function linkProvider(provider: OfferedProvider): void {
    if (busy || linkingId !== undefined) {
      return;
    }
    setLinkingId(provider.id);
    setError(undefined);
    void call(`/auth/providers/${encodeURIComponent(provider.id)}/sign-in`, {
      return_to: "/account",
    }).then((started) => {
      if (!started.ok) {
        setError({ at: "providers", message: providerRefusal(started, provider.name) });
        setLinkingId(undefined);
        return;
      }
      const url = providerRedirectUrl(started.body);
      if (url === undefined) {
        setError({
          at: "providers",
          message: `The sign-in with ${provider.name} could not start. Try again in a moment.`,
        });
        setLinkingId(undefined);
        return;
      }
      leaveForProvider();
      window.location.assign(url);
    });
  }

  const refusal = (at: Place) =>
    error?.at === at ? <FieldError className="mt-4">{error.message}</FieldError> : null;

  const onlyProvider = (providers?.length ?? 0) === 1 && passkeys.length === 0;
  const lastNonEmailPasskey = passkeys.length === 1 && (providers?.length ?? 0) === 0;

  return (
    <div data-island="account">
      {!session.recent_sign_in && (
        <div className="pb-6">
          <Callout
            variant="info"
            title="Re-authenticate for sensitive account changes"
            actions={
              <a
                href="/sign-in?next=/account"
                className="text-sm font-medium underline underline-offset-4"
              >
                Sign in again
              </a>
            }
          >
            Your current sign-in is older than 10 minutes. Adding or removing passkeys, unlinking a
            provider, or deleting your account will ask you to verify again.
          </Callout>
        </div>
      )}

      <SettingsSection
        id="profile"
        title="Profile"
        description={<p>Your name is shown to the Members of your Workspaces.</p>}
      >
        <form onSubmit={rename} className="grid gap-4">
          <Field>
            <FieldLabel htmlFor="owner-name">Name</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="owner-name"
                name="name"
                defaultValue={owner.name}
                maxLength={100}
                autoComplete="name"
                className="min-w-40 flex-1"
              />
              <BusyButton type="submit" busy={busy}>
                Save the name
              </BusyButton>
            </div>
          </Field>
        </form>
        {refusal("profile")}
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Email address</dt>
            <dd className="mt-0.5 wrap-anywhere">{owner.email}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Personal Workspace</dt>
            <dd className="mt-0.5 wrap-anywhere">
              {session.personal_workspace === null
                ? "None"
                : `${session.personal_workspace.name} (${session.personal_workspace.slug})`}
            </dd>
          </div>
        </dl>
        <div className="mt-5 border-t pt-4">
          <BusyButton variant="outline" busy={busy} onClick={() => void run("profile", signOut)}>
            Sign out
          </BusyButton>
        </div>
      </SettingsSection>

      {inbox}

      <SettingsSection
        id="passkeys"
        title="Passkeys"
        description={
          <>
            <p>
              Sign in with one touch. An email tells you each time a passkey is added or removed.
            </p>
            {session.recent_sign_in ? null : (
              <SignInAgain what="Adding or removing a passkey needs" />
            )}
          </>
        }
      >
        {passkeys.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No passkey yet. Add one to sign in with one touch on this device.
          </p>
        ) : (
          <ul className="divide-y">
            {passkeys.map((passkey) => (
              <li key={passkey.id} className="grid gap-2 py-4 first:pt-0">
                <div className="flex flex-wrap gap-2">
                  <form
                    onSubmit={(event) => renamePasskey(passkey.id, event)}
                    className="flex min-w-52 flex-1 gap-2"
                  >
                    <Input
                      name="name"
                      aria-label="Passkey name"
                      defaultValue={passkey.name ?? ""}
                      maxLength={100}
                    />
                    <BusyButton type="submit" variant="outline" busy={busy}>
                      Rename
                    </BusyButton>
                  </form>
                  <ActionDialog
                    trigger={{
                      children: "Remove",
                      variant: "destructive",
                      size: "default",
                      disabled: busy,
                      "aria-label": `Remove ${passkeyName(passkey.name)}`,
                    }}
                    title={`Remove ${passkeyName(passkey.name)}?`}
                    description={
                      lastNonEmailPasskey
                        ? `It stops signing you in at once. You have no sign-in provider linked, so you will fall back to emailed sign-in codes on ${owner.email}.`
                        : "It stops signing you in at once. The device may still offer it until you delete it there too."
                    }
                    submit="Remove the passkey"
                    destructive
                    onSubmit={() =>
                      outcomeOf(change("/auth/passkey/delete-passkey", { id: passkey.id }))
                    }
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Added <RelativeTime date={passkey.created_at} prefix="on" />.{" "}
                  {passkey.last_used_at === null ? (
                    "Never used to sign in."
                  ) : (
                    <>
                      Last used <RelativeTime date={passkey.last_used_at} prefix="on" />.
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addPasskey} className="mt-2 border-t pt-4 first:mt-4">
          <Field>
            <FieldLabel htmlFor="new-passkey">Name of the new passkey</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="new-passkey"
                name="name"
                placeholder="Work laptop"
                maxLength={100}
                className="min-w-40 flex-1"
              />
              <BusyButton type="submit" busy={busy}>
                Add a passkey on this device
              </BusyButton>
            </div>
          </Field>
        </form>
        {refusal("passkeys")}
      </SettingsSection>

      <SettingsSection
        id="providers"
        title="Sign-in providers"
        description={
          <>
            <p>
              The providers that sign you in. A code sent to {owner.email} always works, whatever
              you unlink.
            </p>
            {session.recent_sign_in || providers === undefined || providers.length === 0 ? null : (
              <SignInAgain what="Unlinking a provider needs" />
            )}
          </>
        }
      >
        <Providers
          providers={providers}
          offered={offeredProviders}
          email={owner.email}
          busy={busy}
          linkingId={linkingId}
          onlyNonEmailMethod={onlyProvider}
          onLink={linkProvider}
        />
        {refusal("providers")}
      </SettingsSection>
    </div>
  );
}
