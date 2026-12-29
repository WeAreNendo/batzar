// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { TurnstileWidget } from "../src/auth/turnstile.ts";
import { PasskeyOffer } from "../src/components/sign-in/PasskeyOffer.tsx";
import { SignIn } from "../src/components/sign-in/SignIn.tsx";
import { WaitlistJoinedHub } from "../src/components/sign-in/WaitlistJoinedHub.tsx";
import type { WaitlistContext } from "../src/components/sign-in/WaitlistJoinedHub.tsx";

// The sign-in and Waitlist islands, used as a person uses them, against the answers the API gives:
// its routes, statuses and codes are those of `apps/api/src/owners`. Only the browser's passkey
// prompt and Cloudflare's widget are played by the test.

/** Cloudflare's widget, which the test lets pass, fail or ask for an interaction. */
const turnstile = vi.hoisted(() => {
  let options: Parameters<TurnstileWidget["render"]>[1] | undefined;
  return {
    resets: 0,
    loads: true,
    widget: {
      render(_container, given) {
        options = given;
        return "widget";
      },
      reset() {
        turnstile.resets += 1;
      },
      remove() {
        options = undefined;
      },
    } satisfies TurnstileWidget,
    options() {
      if (options === undefined) {
        throw new Error("Turnstile is not rendered.");
      }
      return options;
    },
  };
});
vi.mock("../src/auth/turnstile.ts", () => ({
  loadTurnstile: () =>
    turnstile.loads
      ? Promise.resolve(turnstile.widget)
      : Promise.reject(new Error("Turnstile did not load.")),
}));

/** The browser's passkey prompt. */
const webauthn = vi.hoisted(() => ({
  supported: true,
  prompt: (): Promise<object> => Promise.resolve({ id: "credential" }),
}));
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => webauthn.supported,
  startAuthentication: () => webauthn.prompt(),
  startRegistration: () => webauthn.prompt(),
}));

type Reply =
  | { status?: number; body: unknown }
  | "offline"
  | Promise<{ status?: number; body: unknown }>;

const refusal = (status: number, code: string): Reply => ({
  status,
  body: { code, message: `The API says ${code}.`, hint: "The API's hint." },
});

/** What the API answers on each route; a test changes a route to see a refusal. */
let replies: Map<string, Reply>;
let calls: Array<{ path: string; body: unknown }>;
let left: Array<string>;

beforeEach(() => {
  turnstile.resets = 0;
  turnstile.loads = true;
  webauthn.supported = true;
  webauthn.prompt = () => Promise.resolve({ id: "credential" });
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/sign-in");
  calls = [];
  left = [];
  replies = new Map<string, Reply>([
    [
      "/auth/providers",
      {
        body: {
          providers: [
            { id: "google", name: "Google" },
            { id: "github", name: "GitHub" },
          ],
        },
      },
    ],
    ["/auth/code/options", { body: { turnstile_site_key: "key" } }],
    ["/auth/code", { body: { sent: true, expires_in: 300 } }],
    ["/auth/code/verify", { body: { signed_in: true } }],
    ["/auth/passkey/options", { body: { challenge: "abc" } }],
    ["/auth/passkey/verify", { body: { signed_in: true } }],
    ["/auth/passkey/generate-register-options", { body: { challenge: "abc" } }],
    ["/auth/passkey/verify-registration", { body: {} }],
    [
      "/auth/providers/github/sign-in",
      { body: { url: "https://github.com/login/oauth/authorize?state=1" } },
    ],
    [
      "/auth/providers/google/sign-in",
      { body: { url: "https://accounts.google.com/o/oauth2/v2/auth?state=1" } },
    ],
    ["/auth/waitlist", { status: 202, body: { received: true } }],
  ]);
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    calls.push({
      path,
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const reply = await replies.get(path);
    if (reply === undefined || reply === "offline") {
      throw new TypeError("Failed to fetch");
    }
    return Response.json(reply.body, { status: "status" in reply ? reply.status : 200 });
  });
  vi.spyOn(window.location, "assign").mockImplementation((url) => {
    left.push(String(url));
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** What the page sent to a route, in order. */
const sentTo = (path: string): Array<unknown> =>
  calls.filter((call) => call.path === path).map((call) => call.body);

const button = (name: string | RegExp): HTMLElement => screen.getByRole("button", { name });
const alert = async (): Promise<string | null> => (await screen.findByRole("alert")).textContent;

/** Cloudflare lets the browser pass, with a token. */
async function pass(token = "token-1"): Promise<void> {
  await waitFor(() => turnstile.options());
  act(() => turnstile.options().callback(token));
}

async function openSignIn(search = ""): Promise<void> {
  window.history.replaceState(null, "", `/sign-in${search}`);
  render(<SignIn />);
  await waitFor(() => expect(document.querySelector("[data-providers][aria-busy]")).toBeNull());
}

/** Opens the page and asks for a code at an address. */
async function askForCode(search = ""): Promise<void> {
  await openSignIn(search);
  await pass();
  await userEvent.click(button("Email me a code"));
  await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test");
  await userEvent.click(button("Send the code"));
}

/** Types a code and sends it. */
async function typeCode(code = "123456"): Promise<void> {
  const field = await screen.findByLabelText("Code");
  await userEvent.clear(field);
  await userEvent.type(field, `${code}{Enter}`);
}

describe("the ways to sign in", () => {
  test("are GitHub, Google, a passkey, then a code, none held up by Turnstile", async () => {
    await openSignIn();
    const ways = screen.getAllByRole("button");
    expect(ways.map((way) => way.textContent)).toEqual([
      "Continue with GitHub",
      "Continue with Google",
      "Use a passkey",
      "Email me a code",
    ]);
    // The check runs, and says nothing of it.
    await waitFor(() => turnstile.options());
    expect(screen.queryByText(/browser|Turnstile|person/)).toBeNull();
    for (const way of ways) {
      expect(way.getAttribute("aria-disabled")).not.toBe("true");
      expect(way.hasAttribute("disabled")).toBe(false);
    }
  });

  test("show no provider the API says is off", async () => {
    replies.set("/auth/providers", { body: { providers: [{ id: "google", name: "Google" }] } });
    await openSignIn();
    expect(button("Continue with Google")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue with GitHub" })).toBeNull();
    cleanup();
    replies.set("/auth/providers", { body: { providers: [] } });
    await openSignIn();
    expect(screen.getAllByRole("button").map((way) => way.textContent)).toEqual([
      "Use a passkey",
      "Email me a code",
    ]);
  });

  test("say so when the providers could not be read, and leave the others", async () => {
    replies.set("/auth/providers", "offline");
    await openSignIn();
    expect(screen.getByText(/GitHub and Google could not be loaded/)).toBeTruthy();
    expect(button("Use a passkey")).toBeTruthy();
  });
});

describe("a sign-in with a provider", () => {
  test("goes to the provider before Turnstile is done, and comes back to the page that asked", async () => {
    localStorage.setItem("batzar-passkey-offered", "yes");
    await openSignIn("?next=%2Fclaim%3Fattempt%3Dclk_1");
    await userEvent.click(button("Continue with GitHub"));
    await waitFor(() => expect(left).toEqual(["https://github.com/login/oauth/authorize?state=1"]));
    expect(sentTo("/auth/providers/github/sign-in")).toEqual([
      { return_to: "/claim?attempt=clk_1" },
    ]);
  });

  test("comes back by way of the passkey offer the first time", async () => {
    await openSignIn("?next=%2Fclaim%3Fattempt%3Dclk_1");
    await userEvent.click(button("Continue with Google"));
    await waitFor(() => expect(left).toHaveLength(1));
    expect(sentTo("/auth/providers/google/sign-in")).toEqual([
      { return_to: "/sign-in/passkey?next=%2Fclaim%3Fattempt%3Dclk_1" },
    ]);
  });

  test("comes back straight to an address too long to pass by the passkey offer", async () => {
    const next = `/claim?state=${"%2F".repeat(2000)}`;
    await openSignIn(`?next=${encodeURIComponent(next)}`);
    await userEvent.click(button("Continue with GitHub"));
    await waitFor(() => expect(left).toHaveLength(1));
    expect(sentTo("/auth/providers/github/sign-in")).toEqual([{ return_to: next }]);
  });

  test("is refused when the API does not offer the provider, which then leaves the page", async () => {
    replies.set("/auth/providers/github/sign-in", refusal(404, "provider_not_offered"));
    await openSignIn();
    await userEvent.click(button("Continue with GitHub"));
    expect(await alert()).toBe(
      "Batzar does not offer sign-in with GitHub right now. Choose another way.",
    );
    expect(screen.queryByRole("button", { name: "Continue with GitHub" })).toBeNull();
    expect(left).toEqual([]);
  });

  test("says when it could not start", async () => {
    replies.set("/auth/providers/github/sign-in", refusal(500, "internal_error"));
    await openSignIn();
    await userEvent.click(button("Continue with GitHub"));
    expect(await alert()).toBe(
      "The sign-in with GitHub could not start. Try again, or choose another way.",
    );
    replies.set("/auth/providers/github/sign-in", { body: { url: "javascript:alert(1)" } });
    await userEvent.click(button("Continue with GitHub"));
    expect(await alert()).toContain("could not start");
    expect(left).toEqual([]);
  });

  test.each([
    ["sign_in_cancelled", "The sign-in was cancelled. Try again, or choose another way."],
    [
      "email_not_verified",
      "This account gives Batzar no verified email address. Verify your address with GitHub or Google, or sign in another way.",
    ],
    [
      "sign_in_expired",
      "This sign-in expired, or was started in another browser. Start again from here.",
    ],
    ["sign_in_failed", "The sign-in did not go through. Try again, or choose another way."],
    ["<b>", "The sign-in did not go through. Try again, or choose another way."],
  ])("says what went wrong when it comes back with %s", async (code, message) => {
    await openSignIn(`?error=${encodeURIComponent(code)}`);
    expect(await alert()).toBe(message);
    expect(window.location.search).toBe("");
  });

  test("that failed at the provider leaves the person on their way to the page that asked", async () => {
    await openSignIn("?next=%2Fclaim%3Fattempt%3Dclk_1");
    await userEvent.click(button("Continue with GitHub"));
    await waitFor(() => expect(left).toHaveLength(1));
    cleanup();
    await openSignIn("?error=sign_in_cancelled");
    expect(window.location.search).toBe("?next=%2Fclaim%3Fattempt%3Dclk_1");
    await userEvent.click(button("Use a passkey"));
    await waitFor(() => expect(left.at(-1)).toBe("/claim?attempt=clk_1"));
  });
});

describe("a sign-in with a passkey", () => {
  test("leads to the Owner's home before Turnstile is done, with no passkey offered", async () => {
    const response = { id: "credential", authenticatorAttachment: "platform" };
    webauthn.prompt = () => Promise.resolve(response);
    await openSignIn();
    await userEvent.click(button("Use a passkey"));
    await waitFor(() => expect(left).toEqual(["/home"]));
    expect(sentTo("/auth/passkey/verify")).toEqual([{ response }]);
    expect(localStorage.getItem("batzar-passkey-offered")).toBe("yes");
  });

  test("of a phone leaves this device a passkey to offer", async () => {
    webauthn.prompt = () =>
      Promise.resolve({ id: "credential", authenticatorAttachment: "cross-platform" });
    await openSignIn();
    await userEvent.click(button("Use a passkey"));
    await waitFor(() => expect(left).toEqual(["/home"]));
    expect(localStorage.getItem("batzar-passkey-offered")).toBeNull();
  });

  test.each([
    [
      "/auth/passkey/options",
      refusal(429, "rate_limited"),
      "Too many passkey sign-ins were started from your network. Wait a minute, then try again.",
    ],
    [
      "/auth/passkey/verify",
      refusal(401, "passkey_not_found"),
      "This passkey belongs to no account. Sign in another way, then add a passkey on this device.",
    ],
    [
      "/auth/passkey/verify",
      refusal(401, "passkey_refused"),
      "This passkey could not be verified. Try again, or sign in another way.",
    ],
    ["/auth/passkey/options", "offline", "The network failed. Check the connection."],
  ] as Array<[string, Reply, string]>)("is refused by %s", async (path, reply, message) => {
    replies.set(path, reply);
    await openSignIn();
    await userEvent.click(button("Use a passkey"));
    expect(await alert()).toBe(message);
    expect(left).toEqual([]);
  });

  test("says when the prompt was closed, or the browser has no passkeys", async () => {
    webauthn.prompt = () => Promise.reject(new DOMException("Closed", "NotAllowedError"));
    await openSignIn();
    await userEvent.click(button("Use a passkey"));
    expect(await alert()).toBe("The passkey prompt was closed or timed out.");
    webauthn.supported = false;
    await userEvent.click(button("Use a passkey"));
    await waitFor(async () =>
      expect(await alert()).toBe("This browser cannot use passkeys. Sign in another way."),
    );
  });
});

describe("a sign-in with an emailed code", () => {
  test("works from the keyboard alone, and offers a passkey the first time", async () => {
    await openSignIn();
    await pass();
    button("Email me a code").focus();
    await userEvent.keyboard("{Enter}");
    const email = screen.getByLabelText("Email address");
    expect(document.activeElement).toBe(email);
    await userEvent.keyboard("ada@example.test{Enter}");
    const code = await screen.findByLabelText("Code");
    expect(document.activeElement).toBe(code);
    expect(screen.getByText("ada@example.test")).toBeTruthy();
    await userEvent.keyboard("123 456{Enter}");
    await waitFor(() => expect(left).toEqual(["/sign-in/passkey"]));
    expect(sentTo("/auth/code")).toEqual([
      { email: "ada@example.test", turnstile_token: "token-1" },
    ]);
    expect(sentTo("/auth/code/verify")).toEqual([{ email: "ada@example.test", code: "123456" }]);
  });

  test("goes straight to the Owner's page once this browser was offered a passkey", async () => {
    localStorage.setItem("batzar-passkey-offered", "yes");
    await askForCode("?next=%2Finbox");
    await typeCode();
    await waitFor(() => expect(left).toEqual(["/inbox"]));
  });

  test("goes straight to the Owner's home in a browser without passkeys", async () => {
    webauthn.supported = false;
    await askForCode();
    await typeCode();
    await waitFor(() => expect(left).toEqual(["/home"]));
  });

  test("waits for Turnstile, then sends the code by itself", async () => {
    await openSignIn();
    await userEvent.click(button("Email me a code"));
    await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test{Enter}");
    expect(button("Sending…").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe(
      "Checking this browser first: the emailed code waits for it, and goes on by itself.",
    );
    expect(sentTo("/auth/code")).toEqual([]);
    await pass("late");
    expect(await screen.findByLabelText("Code")).toBeTruthy();
    expect(sentTo("/auth/code")).toEqual([{ email: "ada@example.test", turnstile_token: "late" }]);
  });

  test("left while it waits for Turnstile, sends nothing and frees the other ways", async () => {
    await openSignIn();
    await userEvent.click(button("Email me a code"));
    await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test{Enter}");
    await userEvent.click(button("All the ways to sign in"));
    await pass();
    expect(document.activeElement).toBe(button("Email me a code"));
    expect(sentTo("/auth/code")).toEqual([]);
    await userEvent.click(button("Use a passkey"));
    await waitFor(() => expect(left).toEqual(["/home"]));
  });

  test("left while the API sends it, stays left", async () => {
    const answers: Array<(reply: { body: unknown }) => void> = [];
    replies.set(
      "/auth/code",
      new Promise((resolve) => {
        answers.push(resolve);
      }),
    );
    await askForCode();
    await userEvent.click(button("All the ways to sign in"));
    await act(async () => {
      answers[0]?.({ body: { sent: true, expires_in: 300 } });
      await Promise.resolve();
    });
    expect(screen.queryByLabelText("Code")).toBeNull();
    expect(button("Continue with GitHub")).toBeTruthy();
  });

  test.each([
    ["accepts", { body: { signed_in: true } }],
    ["refuses", { status: 400, body: { code: "invalid_code", message: "No." } }],
  ])("left while the API %s it, stays left", async (_verdict, reply) => {
    const answers: Array<(reply: { status?: number; body: unknown }) => void> = [];
    replies.set(
      "/auth/code/verify",
      new Promise((resolve) => {
        answers.push(resolve);
      }),
    );
    await askForCode();
    await typeCode();
    await userEvent.click(button("All the ways to sign in"));
    await act(async () => {
      answers[0]?.(reply);
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(left).toEqual([]);
  });

  test("puts an address with no account on the Waitlist", async () => {
    replies.set("/auth/code/verify", refusal(403, "waitlisted"));
    await askForCode();
    await typeCode();
    await waitFor(() => expect(left).toEqual(["/waitlist/joined"]));
  });

  test.each([
    [
      "challenge_failed",
      403,
      "The check that you are a person failed or expired. Try again, or sign in another way.",
    ],
    [
      "rate_limited",
      429,
      "Too many codes were asked for this address or from your network. Wait a minute, then ask again. The last code sent still works for 5 minutes.",
    ],
    [
      "codes_paused",
      503,
      "Codes are paused: too many were sent in the last 24 hours. Sign in another way, or try again in an hour.",
    ],
    [
      "codes_unavailable",
      503,
      "Codes cannot be sent right now. Try again in a minute, or sign in another way.",
    ],
    ["code_not_sent", 502, "The code could not be sent. Try again in a moment."],
    ["invalid_request", 400, "This email address was not accepted. Check it, then try again."],
    ["new_refusal", 418, "The API says new_refusal. The API's hint."],
  ])(
    "is not sent when the API answers %s, and may be asked for again",
    async (code, status, message) => {
      replies.set("/auth/code", refusal(status, code));
      await askForCode();
      expect(await alert()).toBe(message);
      // The token was spent: the next request waits for another.
      replies.set("/auth/code", { body: { sent: true, expires_in: 300 } });
      await userEvent.click(button("Send the code"));
      expect(turnstile.resets).toBe(1);
      await pass("token-2");
      expect(await screen.findByLabelText("Code")).toBeTruthy();
      expect(sentTo("/auth/code").at(-1)).toEqual({
        email: "ada@example.test",
        turnstile_token: "token-2",
      });
    },
  );

  test.each([
    [
      "invalid_code",
      400,
      "This code is wrong, or was used already. Check the last email from Batzar, then try again.",
    ],
    [
      "too_many_attempts",
      400,
      "This code was tried too many times and no longer works. Ask for a new one.",
    ],
    [
      "too_many_attempts",
      429,
      "Too many wrong codes were entered for this address in the last hour. Wait an hour, or sign in another way.",
    ],
    ["internal_error", 500, "The API says internal_error. The API's hint."],
  ])("is refused when the API answers %s (%i)", async (code, status, message) => {
    replies.set("/auth/code/verify", refusal(status, code));
    await askForCode();
    await typeCode("000000");
    expect(await alert()).toBe(message);
    // What is typed next replaces the code refused.
    await userEvent.keyboard("654321");
    expect(screen.getByLabelText<HTMLInputElement>("Code").value).toBe("654321");
    expect(left).toEqual([]);
  });

  test("says that a code has expired, once its 5 minutes are over", async () => {
    replies.set("/auth/code/verify", refusal(400, "invalid_code"));
    await askForCode();
    await screen.findByLabelText("Code");
    const sent = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(sent + 5 * 60_000);
    await typeCode();
    expect(await alert()).toBe("This code has expired. Send a new one.");
  });

  test("says once that a code has expired, in place of how long it works", async () => {
    replies.set("/auth/code", { body: { sent: true, expires_in: 120 } });
    await askForCode();
    await screen.findByLabelText("Code");
    const note = document.getElementById("code-note");
    expect(note?.textContent).toBe(
      "We sent 6 digits to ada@example.test. They work for 2 minutes.",
    );
    expect(note?.getAttribute("aria-live")).toBe("polite");

    const sent = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(sent + 2 * 60_000);
    await waitFor(() => expect(note?.textContent).toBe("This code has expired. Send a new one."), {
      timeout: 2000,
    });
    // Typed all the same, it is refused in the same words, which the page does not say twice.
    replies.set("/auth/code/verify", refusal(400, "invalid_code"));
    await typeCode();
    expect(await alert()).toBe("This code has expired. Send a new one.");
    expect(screen.getAllByText("This code has expired. Send a new one.")).toHaveLength(1);

    clock.mockRestore();
    await userEvent.click(button("Send a new code"));
    await pass("token-2");
    await screen.findByText(/A new code is on its way/);
    expect(note?.textContent).toContain("They work for 2 minutes.");
  });

  test("sends another code from the same step, with a new token", async () => {
    await askForCode();
    await screen.findByLabelText("Code");
    await userEvent.click(button("Send a new code"));
    await pass("token-2");
    expect((await screen.findByText(/A new code is on its way/)).getAttribute("role")).toBe(
      "status",
    );
    expect(sentTo("/auth/code")).toHaveLength(2);
    await userEvent.click(button("Use another address"));
    expect(screen.getByLabelText<HTMLInputElement>("Email address").value).toBe("ada@example.test");
  });
});

describe("Turnstile", () => {
  test("that fails holds up the code alone, and runs again when asked", async () => {
    await openSignIn();
    await waitFor(() => turnstile.options());
    act(() => turnstile.options()["error-callback"]());
    expect(screen.queryByText(/Only the emailed code/)).toBeNull();
    expect(button("Continue with GitHub").getAttribute("aria-disabled")).not.toBe("true");
    await userEvent.click(button("Email me a code"));
    expect(screen.getByRole("status").textContent).toContain("Only the emailed code needs it.");
    await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test{Enter}");
    act(() => turnstile.options()["error-callback"]());
    expect(await alert()).toBe(
      "The check that you are a person failed. Try again, or sign in another way.",
    );
    await userEvent.click(button("Send the code"));
    await pass();
    expect(await screen.findByLabelText("Code")).toBeTruthy();
  });

  test("that cannot load, or has no key, says so to whoever asks for a code", async () => {
    turnstile.loads = false;
    await openSignIn();
    await userEvent.click(button("Email me a code"));
    await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test{Enter}");
    expect(await alert()).toBe(
      "The check that you are a person could not load. Try again, or sign in another way.",
    );
    replies.set("/auth/code/options", "offline");
    await userEvent.click(button("Send the code"));
    await waitFor(async () =>
      expect(await alert()).toBe(
        "Batzar could not be reached. Check the connection, then try again.",
      ),
    );
    replies.set("/auth/code/options", refusal(503, "codes_unavailable"));
    await userEvent.click(button("Send the code"));
    await waitFor(async () =>
      expect(await alert()).toBe("Codes cannot be sent right now. Sign in another way."),
    );
  });

  test("that wants an interaction shows it in the step of the code, not before", async () => {
    await openSignIn();
    await waitFor(() => turnstile.options());
    const place = document.querySelector("[data-turnstile]");
    act(() => turnstile.options()["before-interactive-callback"]());
    expect(screen.queryByText(/Confirm below/)).toBeNull();
    expect(place?.closest(".invisible")).toBeTruthy();
    await userEvent.click(button("Email me a code"));
    expect(screen.getByRole("status").textContent).toBe(
      "Confirm below that you are a person. Only the emailed code waits for it.",
    );
    // The same place: Turnstile showed itself in it before the step opened.
    expect(document.querySelector("[data-turnstile]")).toBe(place);
    expect(place?.closest(".invisible")).toBeNull();
  });

  test("that wants an interaction says where, and a token that expires is not used", async () => {
    await openSignIn();
    await pass("old");
    await userEvent.click(button("Email me a code"));
    act(() => turnstile.options()["expired-callback"]());
    act(() => turnstile.options()["before-interactive-callback"]());
    expect(screen.getByRole("status").textContent).toBe(
      "Confirm below that you are a person. Only the emailed code waits for it.",
    );
    act(() => turnstile.options()["after-interactive-callback"]());
    await pass("fresh");
    await userEvent.type(screen.getByLabelText("Email address"), "ada@example.test{Enter}");
    await screen.findByLabelText("Code");
    expect(sentTo("/auth/code")).toEqual([{ email: "ada@example.test", turnstile_token: "fresh" }]);
  });
});

const heading = (): string | null => screen.getByRole("heading", { level: 1 }).textContent;

describe("the passkey offer", () => {
  const onIphone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";

  test("adds a passkey in one click, named after the device, then leads on", async () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(onIphone);
    render(<PasskeyOffer next="/claim?attempt=clk_1" />);
    expect(localStorage.getItem("batzar-passkey-offered")).toBe("yes");
    expect(heading()).toBe("Sign in with one touch next time?");
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(button("Create a passkey"));
    await waitFor(() => expect(heading()).toBe("Your passkey is ready"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(document.body.textContent).toContain("It is named iPhone, Safari in your account.");
    expect(sentTo("/auth/passkey/verify-registration")).toEqual([
      { response: { id: "credential" }, name: "iPhone, Safari" },
    ]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Continue" }).getAttribute("href")).toBe(
      "/claim?attempt=clk_1",
    );
  });

  test("says so, with nothing to fill in, on a device that already has a passkey", async () => {
    webauthn.prompt = () => Promise.reject(new DOMException("Held", "InvalidStateError"));
    render(<PasskeyOffer next="/home" />);
    await userEvent.click(button("Create a passkey"));
    await waitFor(() => expect(heading()).toBe("This device already has a passkey"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Continue" }).getAttribute("href")).toBe("/home");
  });

  test("may be cancelled, then tried again or declined", async () => {
    webauthn.prompt = () => Promise.reject(new DOMException("Closed", "NotAllowedError"));
    render(<PasskeyOffer next="/home" />);
    await userEvent.click(button("Create a passkey"));
    expect(await alert()).toBe("The passkey prompt was closed or timed out.");
    expect(heading()).toBe("Sign in with one touch next time?");
    expect(screen.getByRole("link", { name: "Not now" }).getAttribute("href")).toBe("/home");
    webauthn.prompt = () => Promise.resolve({ id: "credential" });
    await userEvent.click(button("Create a passkey"));
    await waitFor(() => expect(heading()).toBe("Your passkey is ready"));
  });
});

const noteLabel = "What would you use Batzar for?";
const inTab = (context: WaitlistContext): void =>
  sessionStorage.setItem("batzar-waitlist-context", JSON.stringify(context));

/** Opens `/waitlist/joined` directly, with nothing known of the person, and fills in its form. */
async function fill(note = "Two agents on one repository"): Promise<void> {
  render(<WaitlistJoinedHub />);
  await userEvent.type(screen.getByLabelText("Email address on the Waitlist"), "ada@example.test");
  await userEvent.type(screen.getByLabelText(noteLabel), note);
}

describe("the Waitlist's page, for an address just proven", () => {
  test("names the address a provider proved, and asks only for the note", async () => {
    render(<WaitlistJoinedHub address="nora@studio.test" />);
    expect(heading()).toBe("You're on the Waitlist");
    expect(document.body.textContent).toContain(
      "You get one email, at nora@studio.test, when you can create your account.",
    );
    expect(screen.queryByLabelText(/Email address/)).toBeNull();
    expect(screen.getAllByRole("textbox")).toEqual([screen.getByLabelText(noteLabel)]);
    expect(screen.getAllByRole("button")).toEqual([button("Save note")]);

    // A reload finds it again, though the API gives it once.
    cleanup();
    render(<WaitlistJoinedHub />);
    expect(heading()).toBe("You're on the Waitlist");
    expect(document.title).toBe("You're on the Waitlist · Batzar");
    expect(screen.getByText("nora@studio.test")).toBeTruthy();
  });

  test("sends the note once Turnstile passes, shows it, and lets it be edited", async () => {
    inTab({ source: "code", email: "ada@example.test" });
    render(<WaitlistJoinedHub />);
    await waitFor(() => expect(turnstile.options().action).toBe("waitlist"));
    await userEvent.type(screen.getByLabelText(noteLabel), "Two agents on one repository");
    await userEvent.click(button("Save note"));
    expect(button("Saving note…")).toBeTruthy();
    expect(
      screen.getByText(
        "Checking this browser first: your note waits for it, and goes on by itself.",
      ),
    ).toBeTruthy();
    expect(sentTo("/auth/waitlist")).toEqual([]);
    await pass();

    expect(await screen.findByRole("heading", { name: "Your note" })).toBeTruthy();
    expect(screen.getByText("Two agents on one repository")).toBeTruthy();
    expect(screen.getByText("Your note is saved.").getAttribute("role")).toBe("status");
    expect(document.activeElement).toBe(button("Edit your note"));

    await userEvent.click(button("Edit your note"));
    const field = screen.getByLabelText<HTMLTextAreaElement>(noteLabel);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("Two agents on one repository");
    await userEvent.clear(field);
    await userEvent.type(field, "Three agents");
    await userEvent.click(button("Save note"));
    await pass("token-2");
    expect(await screen.findByText("Three agents")).toBeTruthy();
    expect(sentTo("/auth/waitlist")).toEqual([
      {
        email: "ada@example.test",
        note: "Two agents on one repository",
        turnstile_token: "token-1",
      },
      { email: "ada@example.test", note: "Three agents", turnstile_token: "token-2" },
    ]);
    expect(left).toEqual([]);
  });

  test("keeps the note of another address to itself", () => {
    inTab({ source: "code", email: "ada@example.test", note: "Ada's note" });
    render(<WaitlistJoinedHub address="nora@studio.test" />);
    expect(screen.getByLabelText<HTMLTextAreaElement>(noteLabel).value).toBe("");
    expect(document.body.textContent).not.toContain("ada@example.test");
  });

  test("shows the number of characters only near the limit", () => {
    render(<WaitlistJoinedHub address="nora@studio.test" />);
    const field = screen.getByLabelText(noteLabel);
    fireEvent.change(field, { target: { value: "a".repeat(900) } });
    expect(screen.queryByText(/1,000/)).toBeNull();
    fireEvent.change(field, { target: { value: "a".repeat(950) } });
    expect(screen.getByText("950 / 1,000")).toBeTruthy();
  });
});

describe("the Waitlist's page, opened directly", () => {
  test("takes a note without saying whether the address is on the Waitlist", async () => {
    await fill();
    expect(heading()).toBe("Add a note to your request");
    await pass();
    await userEvent.click(button("Save note"));
    await waitFor(() => expect(heading()).toBe("Your note is saved"));
    expect(document.body.textContent).toContain(
      "If this address is on the Waitlist, it gets one email when it can create its account.",
    );
    expect(sentTo("/auth/waitlist")).toEqual([
      {
        email: "ada@example.test",
        note: "Two agents on one repository",
        turnstile_token: "token-1",
      },
    ]);
    // Nor does a reload: typing an address proves nothing.
    cleanup();
    render(<WaitlistJoinedHub />);
    expect(heading()).toBe("Your note is saved");
    expect(document.body.textContent).not.toContain("You're on the Waitlist");
  });

  test("says at the field what is missing, and takes the keyboard there", async () => {
    render(<WaitlistJoinedHub />);
    const email = screen.getByLabelText("Email address on the Waitlist");
    await userEvent.click(button("Save note"));
    expect(await alert()).toBe("Enter an email address, such as you@example.com.");
    expect(document.activeElement).toBe(email);
    await userEvent.type(email, "ada@example.test");
    await userEvent.type(screen.getByLabelText(noteLabel), "   ");
    await userEvent.click(button("Save note"));
    expect(await alert()).toBe("Say in a few words what you would use Batzar for.");
    const note = screen.getByLabelText(noteLabel);
    expect(document.activeElement).toBe(note);
    expect(note.getAttribute("aria-invalid")).toBe("true");
    expect(sentTo("/auth/waitlist")).toEqual([]);
  });

  test.each([
    ["challenge_failed", 403, "The check that you are a person failed or expired. Try again."],
    [
      "rate_limited",
      429,
      "Too many requests were made for this address or from your network. Wait a minute, then try again.",
    ],
    [
      "waitlist_unavailable",
      503,
      "The Waitlist cannot take your address right now. Try again in a minute.",
    ],
    ["invalid_request", 400, "This email address was not accepted. Check it, then try again."],
  ])(
    "says why when the API answers %s, and keeps what was typed",
    async (code, status, message) => {
      replies.set("/auth/waitlist", refusal(status, code));
      await fill();
      await pass();
      await userEvent.click(button("Save note"));
      expect(await alert()).toBe(message);
      expect(screen.getByLabelText<HTMLInputElement>("Email address on the Waitlist").value).toBe(
        "ada@example.test",
      );
      expect(screen.getByLabelText<HTMLTextAreaElement>(noteLabel).value).toBe(
        "Two agents on one repository",
      );
    },
  );

  test("says when Turnstile gave no token, and keeps what was typed", async () => {
    await fill();
    await waitFor(() => turnstile.options());
    await userEvent.click(button("Save note"));
    act(() => turnstile.options()["error-callback"]());
    expect(await alert()).toBe("The check that you are a person failed. Try again.");
    expect(screen.getByLabelText<HTMLTextAreaElement>(noteLabel).value).toBe(
      "Two agents on one repository",
    );
  });
});

describe("local development one-click sign-in", () => {
  test("stays hidden when /auth/providers omits local_dev_owners", async () => {
    render(<SignIn />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Continue with GitHub/ })).toBeTruthy(),
    );
    expect(screen.queryByText(/Local development/i)).toBeNull();
  });

  test("signs in with one click on localhost and honours ?next=", async () => {
    window.history.replaceState(null, "", "/sign-in?next=%2Finbox");
    replies.set("/auth/providers", {
      body: {
        providers: [],
        local_dev_owners: [
          { id: "own_ada", name: "Ada Lovelace", email: "ada@local.batzar.test" },
          { id: "own_claire", name: "Claire Moreau", email: "claire@local.batzar.test" },
        ],
      },
    });
    replies.set("/auth/dev/sign-in", { body: { signed_in: true, owner_id: "own_ada" } });

    render(<SignIn />);
    const adaButton = await screen.findByRole("button", { name: /Sign in as Ada Lovelace/ });
    expect(screen.getByText(/Local development/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sign in as Claire Moreau/ })).toBeTruthy();

    await userEvent.click(adaButton);
    await waitFor(() => expect(left).toEqual(["/inbox"]));
    expect(sentTo("/auth/dev/sign-in")).toEqual([{ email: "ada@local.batzar.test" }]);
  });

  test("shows an error when local development sign-in is refused", async () => {
    replies.set("/auth/providers", {
      body: {
        providers: [],
        local_dev_owners: [{ id: "own_ada", name: "Ada Lovelace", email: "ada@local.batzar.test" }],
      },
    });
    replies.set("/auth/dev/sign-in", refusal(404, "owner_not_found"));

    render(<SignIn />);
    await userEvent.click(await screen.findByRole("button", { name: /Sign in as Ada Lovelace/ }));
    expect(await alert()).toBe("The API says owner_not_found. The API's hint.");
    expect(left).toEqual([]);
  });

  test("ignores local_dev_owners on non-local hostnames", async () => {
    vi.spyOn(window.location, "hostname", "get").mockReturnValue("batzar.io");
    replies.set("/auth/providers", {
      body: {
        providers: [{ id: "github", name: "GitHub" }],
        local_dev_owners: [{ id: "own_ada", name: "Ada Lovelace", email: "ada@local.batzar.test" }],
      },
    });
    render(<SignIn />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Continue with GitHub/ })).toBeTruthy(),
    );
    expect(screen.queryByText(/Local development/i)).toBeNull();
  });
});

describe("Wave 4 returning entry", () => {
  test.each(["github", "google", "passkey", "code"])(
    "says which way was used last (%s), on a button like the others",
    async (method) => {
      localStorage.setItem("batzar-last-sign-in", method);
      await openSignIn();
      const ways = screen.getAllByRole("button");
      expect(ways).toHaveLength(4);
      expect(new Set(ways.map((way) => way.className)).size).toBe(1);
      expect(ways.filter((way) => way.textContent?.endsWith("Last used"))).toEqual([
        ways[["github", "google", "passkey", "code"].indexOf(method)],
      ]);
    },
  );
});
