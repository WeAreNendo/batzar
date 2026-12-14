import { describe, expect, test } from "vite-plus/test";
import {
  missingLocalSettings,
  newAuthSecret,
  newSigningKey,
} from "../../../scripts/signing-key.ts";
import { ConfigurationError, deployedSettings, readConfig } from "../../../src/server/config.ts";

function baseEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:55432/postgres",
    SITE_ORIGIN: "http://localhost:4321",
    API_ORIGIN: "http://localhost:8787",
    EMAIL_DELIVERY: "log",
    EMAIL_DAILY_CAP: "1000",
    TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    TOKEN_SIGNING_KEY: newSigningKey(),
    AUTH_SECRET: newAuthSecret(),
    ...overrides,
  };
}

describe("local development sign-in configuration guards", () => {
  test("never includes LOCAL_DEV_SIGN_IN in deployedSettings", () => {
    expect(deployedSettings).not.toContain("LOCAL_DEV_SIGN_IN");
  });

  test("accepts LOCAL_DEV_SIGN_IN=true only on loopback origins and PostgreSQL without real email", () => {
    expect(() => readConfig(baseEnv({ LOCAL_DEV_SIGN_IN: "true" }))).not.toThrow();

    const invalidCases: Array<[string, Record<string, string | undefined>]> = [
      [
        "EMAIL_DELIVERY=send",
        {
          LOCAL_DEV_SIGN_IN: "true",
          EMAIL_DELIVERY: "send",
          EMAIL_ACCOUNT_ID: "acct",
          EMAIL_API_TOKEN: "tok",
        },
      ],
      ["non-local SITE_ORIGIN", { LOCAL_DEV_SIGN_IN: "true", SITE_ORIGIN: "https://batzar.io" }],
      ["non-local API_ORIGIN", { LOCAL_DEV_SIGN_IN: "true", API_ORIGIN: "https://api.batzar.io" }],
      [
        "non-HTTP loopback SITE_ORIGIN",
        { LOCAL_DEV_SIGN_IN: "true", SITE_ORIGIN: "ftp://localhost:4321" },
      ],
      [
        "remote DATABASE_URL",
        {
          LOCAL_DEV_SIGN_IN: "true",
          DATABASE_URL: "postgres://user:pass@db.prod.example.com:5432/batzar",
        },
      ],
      [
        "query-overridden DATABASE_URL host",
        {
          LOCAL_DEV_SIGN_IN: "true",
          DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/batzar?host=db.prod.example.com",
        },
      ],
    ];

    for (const [label, overrides] of invalidCases) {
      let caught: unknown;
      try {
        readConfig(baseEnv(overrides));
      } catch (error) {
        caught = error;
      }
      expect(caught, label).toBeInstanceOf(ConfigurationError);
      if (caught instanceof ConfigurationError) {
        expect(caught.variables, label).toContain("LOCAL_DEV_SIGN_IN");
      }
    }
  });

  test("missingLocalSettings writes LOCAL_DEV_SIGN_IN=true only when effective settings stay local-only", () => {
    expect(missingLocalSettings({}).LOCAL_DEV_SIGN_IN).toBe("true");
    expect(
      missingLocalSettings({ SITE_ORIGIN: "https://tunnel.example.test" }).LOCAL_DEV_SIGN_IN,
    ).toBeUndefined();
    expect(missingLocalSettings({ EMAIL_DELIVERY: "send" }).LOCAL_DEV_SIGN_IN).toBeUndefined();
    expect(
      missingLocalSettings({ DATABASE_URL: "postgres://u:p@db.example.test:5432/batzar" })
        .LOCAL_DEV_SIGN_IN,
    ).toBeUndefined();
    expect(missingLocalSettings({ LOCAL_DEV_SIGN_IN: "false" }).LOCAL_DEV_SIGN_IN).toBeUndefined();
  });

  test("rejects LOCAL_DEV_SIGN_IN=true inside a bundled production server", () => {
    const previous = process.env.BATZAR_SERVER_BUNDLE;
    process.env.BATZAR_SERVER_BUNDLE = "true";
    try {
      let caught: unknown;
      try {
        readConfig(baseEnv({ LOCAL_DEV_SIGN_IN: "true" }));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConfigurationError);
      if (caught instanceof ConfigurationError) {
        expect(caught.variables).toContain("LOCAL_DEV_SIGN_IN");
      }
    } finally {
      if (previous === undefined) {
        delete process.env.BATZAR_SERVER_BUNDLE;
      } else {
        process.env.BATZAR_SERVER_BUNDLE = previous;
      }
    }
  });
});
