import { describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import { fromSite, postFromSite, signUp } from "./ceremony.ts";
import { sendWith } from "./harness/index.ts";

const localSite = "http://localhost:4321";
const localApi = "http://localhost:8787";
const localEnabled = {
  LOCAL_DEV_SIGN_IN: "true",
  SITE_ORIGIN: localSite,
  API_ORIGIN: localApi,
  EMAIL_DELIVERY: "capture",
} as const;

function cookieFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .filter((pair) => !/=$/.test(pair ?? ""))
    .join("; ");
}

describe("local development sign-in endpoints", () => {
  test("are hidden (404) and omitted from /auth/providers by default and under non-local settings", async () => {
    const providers = await fromSite("/auth/providers");
    expect(providers.status).toBe(200);
    expect(await providers.json()).not.toHaveProperty("local_dev_owners");

    expect((await fromSite("/auth/dev/owners")).status).toBe(404);
    expect(
      (await postFromSite("/auth/dev/sign-in", { email: "ada@local.batzar.test" })).status,
    ).toBe(404);

    const disabledConfigs: Array<[string, Record<string, string | boolean>, string]> = [
      [
        "non-local SITE_ORIGIN and API_ORIGIN",
        { LOCAL_DEV_SIGN_IN: "true" },
        "https://batzar.test",
      ],
      [
        "local SITE_ORIGIN with non-local API_ORIGIN",
        {
          LOCAL_DEV_SIGN_IN: "true",
          SITE_ORIGIN: localSite,
          API_ORIGIN: "https://api.batzar.test",
        },
        localSite,
      ],
      ["EMAIL_DELIVERY=send", { ...localEnabled, emailServiceDown: true }, localSite],
    ];
    for (const [label, overrides, origin] of disabledConfigs) {
      const ownersRes = await sendWith(overrides, `${origin}/auth/dev/owners`);
      expect(ownersRes.status, `${label}: GET /auth/dev/owners`).toBe(404);

      const signInRes = await sendWith(overrides, `${origin}/auth/dev/sign-in`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email: "ada@local.batzar.test" }),
      });
      expect(signInRes.status, `${label}: POST /auth/dev/sign-in`).toBe(404);

      const provRes = await sendWith(overrides, `${origin}/auth/providers`);
      expect(provRes.status, `${label}: GET /auth/providers`).toBe(200);
      expect(await provRes.json(), `${label}: providers`).not.toHaveProperty("local_dev_owners");
    }
  });

  test("lists local Owners, signs in with a real HttpOnly cookie, and ends previous sessions when switching", async () => {
    const emailA = "dev-ada@local.batzar.test";
    const emailB = "dev-claire@local.batzar.test";
    const ownerA = await signUp(emailA);
    const ownerB = await signUp(emailB);

    const providersRes = await sendWith(localEnabled, `${localSite}/auth/providers`);
    expect(providersRes.status).toBe(200);
    const providersBody = z
      .object({
        local_dev_owners: z.array(
          z.object({ id: z.string(), name: z.string(), email: z.string() }),
        ),
      })
      .parse(await providersRes.json());
    expect(providersBody.local_dev_owners.map((owner) => owner.email)).toEqual(
      expect.arrayContaining([emailA, emailB]),
    );

    const ownersRes = await sendWith(localEnabled, `${localSite}/auth/dev/owners`);
    expect(ownersRes.status).toBe(200);
    const ownersBody = z
      .object({ owners: z.array(z.object({ id: z.string(), email: z.string() })) })
      .parse(await ownersRes.json());
    expect(ownersBody.owners.map((owner) => owner.id)).toEqual(
      expect.arrayContaining([ownerA.ownerId, ownerB.ownerId]),
    );

    const missingOrigin = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: emailA }),
    });
    expect(missingOrigin.status).toBe(403);

    const badOrigin = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.test" },
      body: JSON.stringify({ email: emailA }),
    });
    expect(badOrigin.status).toBe(403);

    const nonJson = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "text/plain", origin: localSite },
      body: JSON.stringify({ email: emailA }),
    });
    expect(nonJson.status).toBe(400);

    const unknown = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: localSite },
      body: JSON.stringify({ email: "nobody@local.batzar.test" }),
    });
    expect(unknown.status).toBe(404);

    const signInA = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: localSite },
      body: JSON.stringify({ email: emailA }),
    });
    expect(signInA.status).toBe(200);
    expect(signInA.headers.get("set-cookie")).toContain("HttpOnly");
    const cookieA = cookieFrom(signInA);
    expect(cookieA).toContain("batzar.session_token=");

    const sessionA = await sendWith(localEnabled, `${localSite}/auth/session`, {
      headers: { cookie: cookieA },
    });
    expect(sessionA.status).toBe(200);
    expect(
      z
        .object({ owner: z.object({ id: z.string(), email: z.string() }) })
        .parse(await sessionA.json()).owner,
    ).toEqual({ id: ownerA.ownerId, email: emailA });

    const signInB = await sendWith(localEnabled, `${localSite}/auth/dev/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: localSite, cookie: cookieA },
      body: JSON.stringify({ email: emailB }),
    });
    expect(signInB.status).toBe(200);
    const cookieB = cookieFrom(signInB);

    const sessionOld = await sendWith(localEnabled, `${localSite}/auth/session`, {
      headers: { cookie: cookieA },
    });
    expect(sessionOld.status).toBe(401);

    const sessionB = await sendWith(localEnabled, `${localSite}/auth/session`, {
      headers: { cookie: cookieB },
    });
    expect(sessionB.status).toBe(200);
    expect(
      z
        .object({ owner: z.object({ id: z.string(), email: z.string() }) })
        .parse(await sessionB.json()).owner,
    ).toEqual({ id: ownerB.ownerId, email: emailB });
  });
});
