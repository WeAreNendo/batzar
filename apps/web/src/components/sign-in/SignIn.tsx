import { ArrowLeftIcon, FingerprintIcon, MailIcon, UserRoundIcon } from "lucide-react";
import type { ComponentProps, ComponentType, FormEvent } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { call } from "../../auth/client.ts";
import {
  afterProviderOrCode,
  leaveForProvider,
  signedInPage,
  takeProviderError,
} from "../../auth/landing.ts";
import { signInWithPasskey } from "../../auth/passkeys.ts";
import {
  checkRefusal,
  codeExpired,
  codeRefusal,
  providerRefusal,
  providerReturn,
  wrongCodeRefusal,
} from "../../auth/refusals.ts";
import { useTurnstile } from "../../hooks/use-turnstile.ts";
import { GitHubMark, GoogleMark } from "@/components/batzar/provider-marks";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Action, Refusal, TurnstileLine } from "./parts.tsx";
import { saveWaitlistContext } from "./WaitlistJoinedHub.tsx";

const lastMethodKey = "batzar-last-sign-in";
type SignInMethod = "github" | "google" | "passkey" | "code";

const subscribeClient = (): (() => void) => () => undefined;

function readLastMethod(): SignInMethod | undefined {
  try {
    const value = localStorage.getItem(lastMethodKey);
    if (value === "github" || value === "google" || value === "passkey" || value === "code") {
      return value;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function saveLastMethod(method: SignInMethod): void {
  try {
    localStorage.setItem(lastMethodKey, method);
  } catch {
    // Storage refused: returning-method hint stays unset.
  }
}

/** How long a code works, in words: "5 minutes". */
function durationOf(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  const [count, unit] = seconds < 60 ? [seconds, "second"] : [Math.floor(seconds / 60), "minute"];
  return `${String(count)} ${unit}${count === 1 ? "" : "s"}`;
}

/** The providers this page knows how to show, in its order (ADR-0032). */
const knownProviders = [
  { id: "github", name: "GitHub", Mark: GitHubMark },
  { id: "google", name: "Google", Mark: GoogleMark },
] as const satisfies Array<{ id: string; name: string; Mark: ComponentType }>;

type Provider = (typeof knownProviders)[number];

type Step =
  | { name: "ways" }
  | { name: "email"; email: string }
  // How long the code works, and when it stops, by this browser's clock.
  | { name: "code"; email: string; lifetime: number; expiresAt: number };

type LocalDevOwner = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
};

/** What the page waits for: one request at a time. */
type Busy = Provider["id"] | "passkey" | "send" | "verify" | `dev:${string}`;

const localHostnames = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Local Owners advertised by `GET /auth/providers` during strictly local development (#325). */
function localDevOwnersIn(body: unknown): Array<LocalDevOwner> {
  if (
    typeof window === "undefined" ||
    !localHostnames.has(window.location.hostname.toLowerCase())
  ) {
    return [];
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("local_dev_owners" in body) ||
    !Array.isArray(body.local_dev_owners)
  ) {
    return [];
  }
  const owners: Array<LocalDevOwner> = [];
  const rawList: ReadonlyArray<unknown> = body.local_dev_owners;
  for (const item of rawList) {
    if (
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      typeof item.id === "string" &&
      "name" in item &&
      typeof item.name === "string" &&
      "email" in item &&
      typeof item.email === "string"
    ) {
      owners.push({ id: item.id, name: item.name, email: item.email });
    }
  }
  return owners;
}

/** The identifiers in the answer of `GET /auth/providers`. */
function offeredIn(body: unknown): Array<unknown> {
  return typeof body === "object" &&
    body !== null &&
    "providers" in body &&
    Array.isArray(body.providers)
    ? body.providers.map((provider: unknown) =>
        typeof provider === "object" && provider !== null && "id" in provider
          ? provider.id
          : undefined,
      )
    : [];
}

/** The provider's address in the answer that starts a sign-in with it. */
function addressIn(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "url" in body &&
    typeof body.url === "string" &&
    /^https?:\/\//.test(body.url)
    ? body.url
    : undefined;
}

/** How long a code works, in milliseconds, from the answer of `POST /auth/code`. */
function lifetimeOf(body: unknown): number {
  const seconds =
    typeof body === "object" &&
    body !== null &&
    "expires_in" in body &&
    typeof body.expires_in === "number"
      ? body.expires_in
      : 300;
  return seconds * 1000;
}

/** One way to sign in: all alike, the one used last on this browser with a word at its end. */
function Way({
  lastUsed,
  children,
  ...props
}: Omit<ComponentProps<typeof Action>, "className" | "variant"> & { lastUsed: boolean }) {
  return (
    <Action
      variant="outline"
      className="justify-start max-[22.5rem]:gap-2 max-[22.5rem]:px-3"
      {...props}
    >
      <span>{children}</span>
      {lastUsed && props.working !== true && (
        <span className="ml-auto text-xs font-normal text-muted-foreground">Last used</span>
      )}
    </Action>
  );
}

/**
 * Sign-in and sign-up, in the order of ADR-0032: GitHub, Google, a passkey, then a code sent by
 * email as the way back. Only the code waits for Turnstile, and it may be asked for before the
 * check is done: it goes out as soon as it passes.
 */
export function SignIn() {
  const [step, setStep] = useState<Step>({ name: "ways" });
  const [busy, setBusy] = useState<Busy | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const lastMethod = useSyncExternalStore(subscribeClient, readLastMethod, () => undefined);
  // The code that ran out while the page waited for it, by when it stopped working.
  const [lapsed, setLapsed] = useState<number | undefined>();
  // Undefined until the API has said which are offered.
  const [offered, setOffered] = useState<Array<Provider> | undefined>();
  const [localOwners, setLocalOwners] = useState<Array<LocalDevOwner>>([]);
  const [providersUnread, setProvidersUnread] = useState(false);
  const turnstile = useTurnstile("sign-in-code");
  const root = useRef<HTMLDivElement>(null);
  // Counts what the page was asked to do: a request the person walked away from, whatever its
  // answer, changes nothing any more.
  const asked = useRef(0);

  useEffect(() => {
    const returned = takeProviderError();
    if (returned !== undefined) {
      queueMicrotask(() => setError(providerReturn(returned)));
    }
    void call("/auth/providers").then((answer) => {
      const ids = answer.ok ? offeredIn(answer.body) : [];
      setOffered(knownProviders.filter(({ id }) => ids.includes(id)));
      setLocalOwners(answer.ok ? localDevOwnersIn(answer.body) : []);
      setProvidersUnread(!answer.ok);
    });
    // Back from a provider with the browser's button: the page is as it was left, waiting.
    const restored = (event: PageTransitionEvent): void => {
      if (event.persisted) {
        setBusy(undefined);
      }
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  function show(next: Step): void {
    setStep(next);
    setError(undefined);
    setNotice(undefined);
    setBusy(undefined);
  }

  // Each step takes the keyboard where it starts: its field, or the way back to the code.
  const shown = useRef(step.name);
  useEffect(() => {
    if (shown.current !== step.name) {
      shown.current = step.name;
      root.current?.querySelector<HTMLElement>("[data-step-focus]")?.focus();
    }
  }, [step.name]);

  const codeExpiresAt = step.name === "code" ? step.expiresAt : undefined;
  useEffect(() => {
    if (codeExpiresAt === undefined) {
      return;
    }
    // Rather than one long timer, which a sleeping computer holds back.
    const timer = window.setInterval(() => {
      if (Date.now() >= codeExpiresAt) {
        window.clearInterval(timer);
        setLapsed(codeExpiresAt);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [codeExpiresAt]);

  /**
   * Runs one way of signing in; its failure ends the wait, its success leaves the page. `task`
   * asks `current` whether the person still waits for it.
   */
  async function run(
    what: Busy,
    task: (current: () => boolean) => Promise<string | undefined>,
  ): Promise<void> {
    if (busy !== undefined) {
      return;
    }
    setBusy(what);
    setError(undefined);
    setNotice(undefined);
    asked.current += 1;
    const mine = asked.current;
    const current = (): boolean => mine === asked.current;
    const failure = await task(current);
    if (failure !== undefined && current()) {
      setError(failure);
      setBusy(undefined);
    }
  }

  function withProvider(provider: Provider): void {
    const { id, name } = provider;
    void run(id, async () => {
      const started = await call(`/auth/providers/${id}/sign-in`, {
        return_to: afterProviderOrCode(),
      });
      if (!started.ok) {
        if (started.code === "provider_not_offered") {
          setOffered((known) => known?.filter((provider) => provider.id !== id));
        }
        return providerRefusal(started, name);
      }
      const url = addressIn(started.body);
      if (url === undefined) {
        return `The sign-in with ${name} could not start. Try again, or choose another way.`;
      }
      if (provider.id === "github" || provider.id === "google") {
        saveLastMethod(provider.id);
      }
      leaveForProvider();
      window.location.assign(url);
      return undefined;
    });
  }

  function withPasskey(): void {
    void run("passkey", async () => {
      const failure = await signInWithPasskey();
      if (failure === undefined) {
        saveLastMethod("passkey");
        window.location.assign(signedInPage());
      }
      return failure;
    });
  }

  function withLocalOwner(owner: LocalDevOwner): void {
    void run(`dev:${owner.email}`, async (current) => {
      const signed = await call("/auth/dev/sign-in", { email: owner.email });
      if (!current()) {
        return undefined;
      }
      if (signed.ok) {
        window.location.assign(signedInPage());
        return undefined;
      }
      return signed.message ?? "Local development sign-in failed. Reload the page and try again.";
    });
  }

  function sendCode(email: string): void {
    const again = step.name === "code";
    void run("send", async (current) => {
      const taken = await turnstile.take();
      if ("why" in taken) {
        return taken.why === "left" ? undefined : checkRefusal("code", taken.why);
      }
      const sent = await call("/auth/code", { email, turnstile_token: taken.token });
      if (!current()) {
        return undefined;
      }
      if (!sent.ok) {
        return codeRefusal(sent);
      }
      const lifetime = lifetimeOf(sent.body);
      show({ name: "code", email, lifetime, expiresAt: Date.now() + lifetime });
      setNotice(again ? "A new code is on its way. Only this one works now." : undefined);
      return undefined;
    });
  }

  /** Leaves the code for another step, and the request that still runs, if any. */
  function leaveCode(next: Step): void {
    asked.current += 1;
    turnstile.leave();
    show(next);
  }

  function verifyCode(event: FormEvent<HTMLFormElement>, email: string, expiresAt: number): void {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code") ?? "").replaceAll(/\s/g, "");
    void run("verify", async (current) => {
      const verified = await call("/auth/code/verify", { email, code });
      if (!current()) {
        return undefined;
      }
      if (verified.ok) {
        saveLastMethod("code");
        window.location.assign(afterProviderOrCode());
        return undefined;
      }
      if (verified.code === "waitlisted") {
        saveWaitlistContext({ source: "code", email });
        window.location.assign("/waitlist/joined");
        return undefined;
      }
      // The next code typed replaces this one.
      form.querySelector("input")?.select();
      return wrongCodeRefusal(verified, Date.now() >= expiresAt);
    });
  }

  return (
    <div ref={root} data-island="sign-in">
      {step.name === "ways" ? (
        <div className="mt-7 grid gap-5">
          <Refusal>{error}</Refusal>
          {localOwners.length > 0 ? (
            <div
              className="grid gap-2 rounded-lg border border-dashed border-border bg-muted/30 p-3"
              data-local-dev-owners
            >
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Local development
              </p>
              {localOwners.map((owner) => {
                const key = `dev:${owner.email}` as const;
                const label = owner.name.trim() === "" ? owner.email : owner.name;
                return (
                  <Action
                    key={owner.id}
                    variant="secondary"
                    className="h-auto justify-start py-2.5 text-left"
                    icon={<UserRoundIcon />}
                    working={busy === key}
                    disabled={busy !== undefined}
                    onClick={() => withLocalOwner(owner)}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">
                        {busy === key ? `Signing in as ${label}…` : `Sign in as ${label}`}
                      </span>
                      {owner.name.trim() === "" ? null : (
                        <span className="truncate text-xs font-normal text-muted-foreground">
                          {owner.email}
                        </span>
                      )}
                    </span>
                  </Action>
                );
              })}
            </div>
          ) : null}
          <div className="grid gap-2">
            {offered === undefined || offered.length > 0 ? (
              <div
                className="grid gap-2"
                aria-busy={offered === undefined || undefined}
                data-providers
              >
                {offered === undefined
                  ? knownProviders.map(({ id }) => (
                      <Skeleton key={id} className="h-11 rounded-lg" />
                    ))
                  : offered.map((provider) => (
                      <Way
                        key={provider.id}
                        icon={<provider.Mark />}
                        lastUsed={lastMethod === provider.id}
                        working={busy === provider.id}
                        disabled={busy !== undefined}
                        onClick={() => withProvider(provider)}
                      >
                        {busy === provider.id
                          ? `Opening ${provider.name}…`
                          : `Continue with ${provider.name}`}
                      </Way>
                    ))}
              </div>
            ) : null}
            {providersUnread ? (
              <p className="mb-2 text-sm text-muted-foreground">
                Sign-in with GitHub and Google could not be loaded. Reload the page to see it.
              </p>
            ) : null}
            <Way
              icon={<FingerprintIcon />}
              lastUsed={lastMethod === "passkey"}
              working={busy === "passkey"}
              disabled={busy !== undefined}
              onClick={withPasskey}
            >
              {busy === "passkey" ? "Waiting for your passkey…" : "Use a passkey"}
            </Way>
            <Way
              icon={<MailIcon />}
              lastUsed={lastMethod === "code"}
              disabled={busy !== undefined}
              onClick={() => show({ name: "email", email: "" })}
              data-step-focus
            >
              Email me a code
            </Way>
          </div>
        </div>
      ) : (
        // Each of these steps has a title of its own, in place of the page's (`sign-in.astro`).
        <div data-code-steps>
          <Button
            variant="ghost"
            className="-ml-2.5 text-muted-foreground"
            onClick={() => leaveCode({ name: "ways" })}
          >
            <ArrowLeftIcon /> All the ways to sign in
          </Button>
          {step.name === "email" ? (
            <form
              key="email"
              className="mt-4"
              onSubmit={(event) => {
                event.preventDefault();
                sendCode(String(new FormData(event.currentTarget).get("email") ?? "").trim());
              }}
            >
              <h1 className="text-2xl font-semibold tracking-tight">Email me a code</h1>
              <FieldGroup className="mt-4">
                <Refusal>{error}</Refusal>
                <Field>
                  <FieldLabel htmlFor="email">Email address</FieldLabel>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email webauthn"
                    required
                    maxLength={254}
                    defaultValue={step.email}
                    readOnly={busy !== undefined}
                    className="h-11"
                    aria-describedby="email-note"
                    data-step-focus
                  />
                </Field>
                <Action type="submit" working={busy === "send"} disabled={busy !== undefined}>
                  {busy === "send" ? "Sending…" : "Send the code"}
                </Action>
                <FieldDescription id="email-note">
                  We send 6 digits. Your account is stored in the European Union.
                </FieldDescription>
              </FieldGroup>
            </form>
          ) : (
            <form
              key="code"
              className="mt-4"
              onSubmit={(event) => verifyCode(event, step.email, step.expiresAt)}
            >
              <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
              {/* Read again when the code runs out, which changes it once. */}
              <p
                id="code-note"
                aria-live="polite"
                className="mt-1.5 text-sm text-pretty text-muted-foreground"
              >
                {lapsed !== step.expiresAt ? (
                  <>
                    We sent 6 digits to{" "}
                    <span className="wrap-anywhere text-foreground">{step.email}</span>. They work
                    for {durationOf(step.lifetime)}.
                  </>
                ) : (
                  // The refusal of an expired code says the same, in its own place.
                  error !== codeExpired && codeExpired
                )}
              </p>
              <FieldGroup className="mt-4">
                <Refusal>{error}</Refusal>
                {notice === undefined ? null : (
                  <p role="status" className="text-sm">
                    {notice}
                  </p>
                )}
                <Field>
                  <FieldLabel htmlFor="code">Code</FieldLabel>
                  <Input
                    id="code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\s*(\d\s*){6}"
                    title="The 6 digits of the code"
                    required
                    aria-describedby="code-note"
                    className="h-12 text-center font-mono text-xl tracking-[0.4em] md:text-xl"
                    data-step-focus
                  />
                </Field>
                <Action type="submit" working={busy === "verify"} disabled={busy !== undefined}>
                  {busy === "verify" ? "Checking the code…" : "Sign in"}
                </Action>
                <div className="flex flex-wrap justify-between gap-2">
                  <Button
                    variant="ghost"
                    className="-ml-2.5 text-muted-foreground data-disabled:opacity-50"
                    focusableWhenDisabled
                    disabled={busy !== undefined}
                    onClick={() => sendCode(step.email)}
                  >
                    {busy === "send" ? "Sending…" : "Send a new code"}
                  </Button>
                  <Button
                    variant="ghost"
                    className="-mx-2.5 text-muted-foreground"
                    onClick={() => leaveCode({ name: "email", email: step.email })}
                  >
                    Use another address
                  </Button>
                </div>
              </FieldGroup>
            </form>
          )}
        </div>
      )}
      <TurnstileLine
        turnstile={turnstile}
        waitsFor="the emailed code"
        waiting={busy === "send"}
        shown={step.name !== "ways"}
      />
    </div>
  );
}
