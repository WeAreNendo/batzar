import { PencilIcon, PlusIcon } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import type { LinkedProvider, OfferedProvider } from "../auth/account.ts";
import { attempt, call, change } from "../auth/client.ts";
import { leaveForProvider } from "../auth/landing.ts";
import { addPasskeyHere } from "../auth/passkeys.ts";
import { providerRefusal } from "../auth/refusals.ts";
import type { AccountSession } from "../auth/session.ts";
import { ActionDialog } from "@/components/batzar/action-dialog";
import type { ActionDialogProps, Outcome } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { RelativeTime } from "@/components/batzar/relative-time";
import { SettingsSection } from "@/components/batzar/settings-section";
import { AccountRefusal, refusalOf } from "@/components/batzar/sign-in-again";
import type { AccountAnchor, Stopped } from "@/components/batzar/sign-in-again";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { rows } from "@/lib/styles";

type Passkey = AccountSession["passkeys"][number];

/** Field value of a submitted form. */
function field(event: FormEvent<HTMLFormElement>, name: string): string {
  return String(new FormData(event.currentTarget).get(name) ?? "").trim();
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

const row = "grid gap-2 px-4 py-3 sm:px-5";

/** A way to sign in: what it is called, what is known of it, and what one does with it. */
function Way({
  name,
  note,
  action,
  refusal,
  ...props
}: {
  name: ReactNode;
  note: ReactNode;
  action?: ReactNode;
  refusal?: ReactNode;
  "data-provider"?: string;
  "data-offered-provider"?: string;
}) {
  return (
    <li {...props} className={row}>
      <div className="flex min-h-9 items-center gap-3">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <div className="text-[0.9375rem] font-medium">{name}</div>
          <p className="text-sm text-muted-foreground">{note}</p>
        </div>
        {action}
      </div>
      {refusal}
    </li>
  );
}

/** The button of a way to sign in that asks before it takes the way away. */
function TakeAway({
  at,
  path,
  body,
  word,
  name,
  ...dialog
}: {
  at: AccountAnchor;
  path: string;
  body: unknown;
  /** What the button says, such as "Remove". */
  word: string;
  /** What it takes away, for a screen reader that hears the button alone. */
  name: string;
} & Pick<ActionDialogProps, "title" | "description" | "submit">) {
  async function run(): Promise<Outcome> {
    const refused = await attempt(path, body);
    return refused === undefined ? undefined : { error: refusalOf(refused, at) };
  }
  return (
    <ActionDialog
      trigger={{ children: word, size: "default", "aria-label": `${word} ${name}` }}
      onSubmit={run}
      {...dialog}
    />
  );
}

/** The field for the name of a passkey, which opens in place of what led to it. */
function PasskeyNameForm({
  id,
  label,
  name = "",
  submit,
  onSend,
  onCancel,
}: {
  id: string;
  label: string;
  name?: string;
  submit: string;
  /** Answers what stopped it, or nothing once the page is on its way. */
  onSend: (name: string) => Promise<Stopped | undefined>;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped>();

  async function send(called: string): Promise<void> {
    setBusy(true);
    setStopped(undefined);
    const failure = await onSend(called);
    if (failure !== undefined) {
      setStopped(failure);
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) {
          void send(field(event, "name"));
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            name="name"
            defaultValue={name}
            placeholder="Work laptop"
            maxLength={100}
            autoComplete="off"
            autoFocus
            className="min-w-40 flex-1"
          />
          <BusyButton type="submit" variant="outline" busy={busy}>
            {submit}
          </BusyButton>
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
        <AccountRefusal stopped={stopped} at="passkeys" />
      </Field>
    </form>
  );
}

/** A passkey: its name, which opens its field, when it last signed the Owner in, and its removal. */
function PasskeyWay({
  passkey,
  email,
  onlyWay,
}: {
  passkey: Passkey;
  email: string;
  /** Whether only the code by email is left without it. */
  onlyWay: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const named = passkey.name === null || passkey.name === "" ? undefined : passkey.name;
  const called = named ?? "the passkey with no name";

  if (renaming) {
    return (
      <li className={row}>
        <PasskeyNameForm
          id={`passkey-${passkey.id}`}
          label="Passkey name"
          name={named ?? ""}
          submit="Rename"
          onSend={(name) => attempt("/auth/passkey/update-passkey", { id: passkey.id, name })}
          onCancel={() => {
            setCancelled(true);
            setRenaming(false);
          }}
        />
      </li>
    );
  }
  return (
    <Way
      name={
        <button
          type="button"
          aria-label={named === undefined ? "Name this passkey" : `Rename ${named}`}
          autoFocus={cancelled}
          onClick={() => setRenaming(true)}
          className="group/name inline-flex max-w-full items-center gap-1.5 rounded-sm text-left outline-none hover:underline hover:underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
        >
          <span className="min-w-0">{named ?? "No name"}</span>
          <PencilIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground group-hover/name:text-foreground"
          />
        </button>
      }
      note={
        <>
          Passkey.{" "}
          {passkey.last_used_at === null ? (
            "Never used to sign in."
          ) : (
            <>
              Last used <RelativeTime date={passkey.last_used_at} prefix="on" />.
            </>
          )}
        </>
      }
      action={
        <TakeAway
          at="passkeys"
          path="/auth/passkey/delete-passkey"
          body={{ id: passkey.id }}
          word="Remove"
          name={called}
          title={`Remove ${called}?`}
          description={
            onlyWay
              ? `It stops signing you in at once. No other passkey or provider is left: you will sign in with a code sent to ${email}.`
              : "It stops signing you in at once. The device may still offer it until you delete it there too."
          }
          submit="Remove the passkey"
        />
      }
    />
  );
}

/** A provider the Owner has not linked: signing in with it links it. */
function OfferedWay({ provider }: { provider: OfferedProvider }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function link(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const started = await call(`/auth/providers/${encodeURIComponent(provider.id)}/sign-in`, {
      return_to: "/account#providers",
    });
    const url = started.ok ? providerRedirectUrl(started.body) : undefined;
    if (url === undefined) {
      setError(
        started.ok
          ? `The sign-in with ${provider.name} could not start. Try again in a moment.`
          : providerRefusal(started, provider.name),
      );
      setBusy(false);
      return;
    }
    leaveForProvider();
    window.location.assign(url);
  }

  return (
    <Way
      data-offered-provider={provider.id}
      name={provider.name}
      note="Not linked."
      action={
        <BusyButton
          variant="outline"
          busy={busy}
          aria-label={`Link ${provider.name}`}
          onClick={() => void link()}
        >
          Link
        </BusyButton>
      }
      refusal={error !== undefined && <FieldError>{error}</FieldError>}
    />
  );
}

/** Adds a passkey, then reloads the page, which lists it. */
async function addPasskey(name: string): Promise<Stopped | undefined> {
  const failure = await addPasskeyHere(name);
  if (failure === undefined) {
    window.location.reload();
  }
  return failure;
}

/** The end of the list: a button that opens the field for the name of a new passkey. */
function AddPasskey() {
  const [adding, setAdding] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  return adding ? (
    <PasskeyNameForm
      id="new-passkey"
      label="What to call it"
      submit="Add"
      onSend={addPasskey}
      onCancel={() => {
        setCancelled(true);
        setAdding(false);
      }}
    />
  ) : (
    <Button
      variant="outline"
      className="justify-self-start"
      autoFocus={cancelled}
      onClick={() => setAdding(true)}
    >
      <PlusIcon data-icon="inline-start" />
      Add a passkey
    </Button>
  );
}

function Profile({ owner }: { owner: AccountSession["owner"] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function rename(name: string): Promise<void> {
    setBusy(true);
    setError(undefined);
    const failure = await change("/auth/update-user", { name });
    if (failure !== undefined) {
      setError(failure);
      setBusy(false);
    }
  }

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) {
            void rename(field(event, "name"));
          }
        }}
      >
        <Field>
          <FieldLabel htmlFor="owner-name">Name</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="owner-name"
              name="name"
              defaultValue={owner.name}
              maxLength={100}
              autoComplete="name"
              aria-describedby="owner-name-note"
              className="min-w-0 flex-1"
            />
            <BusyButton type="submit" variant="outline" busy={busy}>
              Save
            </BusyButton>
          </div>
          {error !== undefined && <FieldError>{error}</FieldError>}
          <FieldDescription id="owner-name-note">
            Shown to the Members of your Workspaces.
          </FieldDescription>
        </Field>
      </form>
      <dl className="mt-5 text-sm">
        <dt className="font-medium">Email address</dt>
        <dd className="mt-0.5 wrap-anywhere">{owner.email}</dd>
      </dl>
    </>
  );
}

/**
 * The signed-in Owner's account (#430): their profile, the `inbox` slot (`InboxEmail`), then every
 * way to sign in, in one list. What needs a recent sign-in asks for it when it is refused.
 */
export function Account({
  session: { owner, passkeys },
  providers,
  offered,
  inbox,
}: {
  session: AccountSession;
  /** The providers linked to the account, or `undefined` when the API could not say. */
  providers: Array<LinkedProvider> | undefined;
  /** The providers offered on this deployment. */
  offered: ReadonlyArray<OfferedProvider>;
  /** The Inbox email island, right below the profile. */
  inbox?: ReactNode;
}) {
  const linked = providers ?? [];
  const others = passkeys.length + linked.length - 1;
  return (
    <div data-island="account">
      <SettingsSection id="profile" title="Profile" className="border-t-0 pt-0">
        <Profile owner={owner} />
      </SettingsSection>

      {inbox}

      {/* One section, with the anchor of each of the two it was before. */}
      <div id="providers">
        <SettingsSection
          id="passkeys"
          title="Signing in"
          description={<p>Batzar emails you each time a passkey is added or removed.</p>}
          unstyledBody
        >
          <div className={rows}>
            <ul className="divide-y">
              <Way name="A code by email" note="It always works." />
              {passkeys.map((passkey) => (
                <PasskeyWay
                  key={passkey.id}
                  passkey={passkey}
                  email={owner.email}
                  onlyWay={others === 0 && providers !== undefined}
                />
              ))}
              {linked.map((provider) => (
                <Way
                  key={provider.id}
                  data-provider={provider.id}
                  name={provider.name}
                  note={
                    <>
                      Linked <RelativeTime date={provider.linked_at} prefix="on" />.
                    </>
                  }
                  action={
                    <TakeAway
                      at="providers"
                      path={`/auth/account/providers/${encodeURIComponent(provider.id)}/unlink`}
                      body={{}}
                      word="Unlink"
                      name={provider.name}
                      title={`Unlink ${provider.name}?`}
                      description={
                        others === 0
                          ? `Batzar forgets your ${provider.name} account. No passkey or other provider is left: you will sign in with a code sent to ${owner.email}.`
                          : `Batzar forgets your ${provider.name} account. Signing in with ${provider.name} and the same address links it again.`
                      }
                      submit={`Unlink ${provider.name}`}
                    />
                  }
                />
              ))}
              {providers === undefined ? (
                <li className={`${row} text-sm text-muted-foreground`}>
                  Your linked providers could not be read just now. Reload the page in a moment.
                </li>
              ) : (
                offered
                  .filter(({ id }) => !linked.some((provider) => provider.id === id))
                  .map((provider) => <OfferedWay key={provider.id} provider={provider} />)
              )}
            </ul>
            <div className={row}>
              <AddPasskey />
            </div>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}
