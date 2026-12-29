/**
 * The name Batzar gives a passkey as it is created (#434): the device and the browser, such as
 * "iPhone, Safari", so that an Owner tells their passkeys apart in their account, where they may
 * rename them. It says where the passkey was created, nothing more: its provider may synchronise
 * it to other devices.
 */

/** What a browser says of itself, from its `navigator`. */
export interface Browser {
  readonly userAgent: string;
  /** Tells an iPad from a Mac, whose user agent it takes. */
  readonly maxTouchPoints: number;
  /** `navigator.userAgentData`, in the browsers built on Chromium. */
  readonly userAgentData?:
    | {
        readonly brands: ReadonlyArray<{ readonly brand: string }>;
        readonly mobile: boolean;
        readonly platform: string;
      }
    | undefined;
}

// Each list in order: a browser names those it derives from too, the first match is its own.
const brands: ReadonlyArray<readonly [brand: string, name: string]> = [
  ["Microsoft Edge", "Edge"],
  ["Opera", "Opera"],
  ["Brave", "Brave"],
  ["Vivaldi", "Vivaldi"],
  ["Samsung Internet", "Samsung Internet"],
  ["Google Chrome", "Chrome"],
  ["Chromium", "Chromium"],
];
const browserSigns: ReadonlyArray<readonly [sign: RegExp, name: string]> = [
  [/\b(?:Edg|EdgA|EdgiOS)\//, "Edge"],
  [/\b(?:OPR|OPT)\//, "Opera"],
  [/\bVivaldi\//, "Vivaldi"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\//, "Firefox"],
  [/\b(?:Chrome|CriOS)\//, "Chrome"],
  [/\bVersion\/.*\bSafari\//, "Safari"],
];
const platforms = new Map([
  ["macOS", "Mac"],
  ["Windows", "Windows"],
  ["Linux", "Linux"],
  ["Chrome OS", "Chromebook"],
  ["Chromium OS", "Chromebook"],
]);
const deviceSigns: ReadonlyArray<readonly [sign: RegExp, name: string]> = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b.*\bMobile\b/, "Android phone"],
  [/\bAndroid\b/, "Android tablet"],
  [/\bCrOS\b/, "Chromebook"],
  [/\bWindows\b/, "Windows"],
  // A browser does not say which Mac it runs on.
  [/\bMacintosh\b/, "Mac"],
  [/\bLinux\b/, "Linux"],
];

function firstSign(
  signs: ReadonlyArray<readonly [RegExp, string]>,
  text: string,
): string | undefined {
  return signs.find(([sign]) => sign.test(text))?.[1];
}

function deviceOf({ userAgent, maxTouchPoints, userAgentData }: Browser): string | undefined {
  if (userAgentData?.platform === "Android") {
    return userAgentData.mobile ? "Android phone" : "Android tablet";
  }
  const device = platforms.get(userAgentData?.platform ?? "") ?? firstSign(deviceSigns, userAgent);
  // Safari on an iPad says it runs on a Mac, and no Mac has a touch screen.
  return device === "Mac" && userAgentData === undefined && maxTouchPoints > 1 ? "iPad" : device;
}

function browserOf({ userAgent, userAgentData }: Browser): string | undefined {
  const named = brands.find(([brand]) =>
    userAgentData?.brands.some((each) => each.brand === brand),
  )?.[1];
  return named ?? firstSign(browserSigns, userAgent);
}

/** The name of a passkey created in `browser`: what is known of it, or else "Passkey". */
export function passkeyNameOf(browser: Browser): string {
  const known = [deviceOf(browser), browserOf(browser)].filter((part) => part !== undefined);
  return known.length === 0 ? "Passkey" : known.join(", ");
}
