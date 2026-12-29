import { describe, expect, test } from "vite-plus/test";
import { passkeyNameOf } from "../src/auth/device-name.ts";

// What browsers say of themselves: their user agents and, on Chromium, their `userAgentData`.
const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const linux = "Mozilla/5.0 (X11; Linux x86_64)";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)";
const ipad = "Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X)";
const phone = "Mozilla/5.0 (Linux; Android 10; K)";
const webkit = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const blink = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0";

const named = (userAgent: string): string => passkeyNameOf({ userAgent, maxTouchPoints: 0 });

describe("the name of a passkey", () => {
  test.each([
    ["Mac, Chrome", `${mac} ${blink} Safari/537.36`],
    ["Mac, Edge", `${mac} ${blink} Safari/537.36 Edg/143.0.0.0`],
    ["Mac, Safari", `${mac} ${webkit} Version/26.2 Safari/605.1.15`],
    [
      "Mac, Firefox",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
    ],
    ["Windows, Chrome", `${windows} ${blink} Safari/537.36`],
    ["Windows, Edge", `${windows} ${blink} Safari/537.36 Edg/143.0.0.0`],
    [
      "Windows, Firefox",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
    ],
    ["Windows, Opera", `${windows} ${blink} Safari/537.36 OPR/125.0.0.0`],
    ["Linux, Chrome", `${linux} ${blink} Safari/537.36`],
    ["Linux, Edge", `${linux} ${blink} Safari/537.36 Edg/143.0.0.0`],
    ["Linux, Firefox", "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0"],
    ["Chromebook, Chrome", `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${blink} Safari/537.36`],
    ["iPhone, Safari", `${iphone} ${webkit} Version/26.2 Mobile/15E148 Safari/604.1`],
    ["iPhone, Chrome", `${iphone} ${webkit} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`],
    ["iPhone, Firefox", `${iphone} ${webkit} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`],
    [
      "iPhone, Edge",
      `${iphone} ${webkit} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`,
    ],
    ["iPad, Chrome", `${ipad} ${webkit} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`],
    ["Android phone, Chrome", `${phone} ${blink} Mobile Safari/537.36`],
    ["Android phone, Edge", `${phone} ${blink} Mobile Safari/537.36 EdgA/143.0.0.0`],
    [
      "Android phone, Samsung Internet",
      `${phone} AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`,
    ],
    [
      "Android phone, Firefox",
      "Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
    ],
    ["Android tablet, Chrome", `${phone} ${blink} Safari/537.36`],
  ])("is %s, from the user agent alone", (name, userAgent) => {
    expect(passkeyNameOf({ userAgent, maxTouchPoints: userAgent.includes("iP") ? 5 : 0 })).toBe(
      name,
    );
  });

  test.each([
    ["Mac, Chrome", "macOS", false, "Google Chrome"],
    ["Windows, Edge", "Windows", false, "Microsoft Edge"],
    ["Linux, Chromium", "Linux", false, "Chromium"],
    ["Chromebook, Chrome", "Chrome OS", false, "Google Chrome"],
    ["Mac, Brave", "macOS", false, "Brave"],
    ["Android phone, Chrome", "Android", true, "Google Chrome"],
    ["Android tablet, Edge", "Android", false, "Microsoft Edge"],
  ])("is %s, from what Chromium tells", (name, platform, mobile, brand) => {
    const given = [{ brand: "Not_A Brand" }, { brand: "Chromium" }, { brand }];
    const userAgentData = { brands: given, mobile, platform };
    // The user agent of every one of them says Chrome.
    const userAgent = `${mac} ${blink} Safari/537.36`;
    expect(passkeyNameOf({ userAgent, maxTouchPoints: 0, userAgentData })).toBe(name);
  });

  test("tells an iPad, whose Safari says it runs on a Mac, by its touch screen", () => {
    const userAgent = `${mac} ${webkit} Version/26.2 Safari/605.1.15`;
    expect(passkeyNameOf({ userAgent, maxTouchPoints: 5 })).toBe("iPad, Safari");
  });

  test("uses what it knows of a browser it does not, and is Passkey for want of anything", () => {
    expect(named("Mozilla/5.0 (Windows NT 10.0; Win64; x64) NewBrowser/1.0")).toBe("Windows");
    expect(named("Mozilla/5.0 (NewSystem) Gecko/20100101 Firefox/146.0")).toBe("Firefox");
    expect(named("NewBrowser/1.0")).toBe("Passkey");
    expect(named("")).toBe("Passkey");
  });
});
