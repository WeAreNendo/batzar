// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ReviewPolicy, restBeforeSaving } from "../src/components/batzar/review-policy.tsx";

// The review policy of a Project's settings, which saves each choice as it is picked.

const path = "/projects/prj_1/settings";
const bot = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD";
const ada = "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG";
const inForce = {
  reviewers: "maintainers",
  designated: new Array<string>(),
  independence: "agent",
  after_approval: "return",
};

/** What was sent, in order, and the answers not given yet. */
let sent: Array<Record<string, FormDataEntryValue>>;
let waiting: Array<(response: Response) => void>;

beforeEach(() => {
  sent = [];
  waiting = [];
  vi.stubGlobal("fetch", (to: string, init: { body: FormData }) => {
    expect(to).toBe(path);
    sent.push(Object.fromEntries(init.body.entries()));
    return new Promise<Response>((resolve) => {
      waiting.push(resolve);
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show(policy: Partial<typeof inForce> = {}) {
  const now = { ...inForce, ...policy };
  render(
    <ReviewPolicy
      path={path}
      idempotencyKey="key"
      inForce={now}
      shown={now}
      actors={[
        { id: bot, kind: "agent", name: "review-bot" },
        { id: ada, kind: "owner", name: "Ada" },
      ]}
    />,
  );
}

async function answer(response: Response) {
  await act(async () => {
    waiting.shift()?.(response);
    await Promise.resolve();
  });
}
const accept = () => answer(Response.json({ address: `${path}#review` }, { status: 201 }));
const refuse = () =>
  answer(Response.json({ code: "forbidden", message: "Only a Maintainer." }, { status: 403 }));

const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });
const groupOf = (name: string) => within(screen.getByRole("radiogroup", { name }));

test("saves a choice as it is picked, and says so beside the title of its group", async () => {
  show();
  const choice = radio(/^Another Owner/);
  choice.focus();
  fireEvent.click(choice);

  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    form: "review",
    reviewers: "maintainers",
    designated: "",
    independence: "owner",
    after_approval: "return",
  });
  const independence = groupOf("How independent a reviewer must be");
  expect(independence.getByRole("status").textContent).toBe("Saving…");

  await accept();
  await waitFor(() => expect(independence.getByRole("status").textContent).toBe("Saved"));
  expect(groupOf("Who reviews").getByRole("status").textContent).toBe("");
  expect(document.activeElement).toBe(choice);
  expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
});

test("sends quick choices in order, and ends on the last one", async () => {
  show();
  fireEvent.click(radio(/^Nobody/));
  fireEvent.click(radio(/^Everyone who may write/));
  fireEvent.click(radio(/^Make the Task done/));
  // One at a time.
  expect(sent.map(({ reviewers }) => reviewers)).toEqual(["off"]);

  await accept();
  await waitFor(() => expect(sent).toHaveLength(2));
  // The late answer about an older choice changes nothing on the screen.
  expect(radio(/^Everyone who may write/).checked).toBe(true);
  expect(sent[1]).toMatchObject({ reviewers: "writers", after_approval: "done" });
  expect(sent[1]?.["idempotency_key"]).not.toBe(sent[0]?.["idempotency_key"]);

  await accept();
  await waitFor(() => expect(groupOf("Who reviews").getByRole("status").textContent).toBe("Saved"));
  expect(sent).toHaveLength(2);
  expect(radio(/^Everyone who may write/).checked).toBe(true);
});

test("goes back to the policy in force when a change is refused, and says why", async () => {
  show();
  fireEvent.click(radio(/^Nobody/));
  fireEvent.click(radio(/^Another Owner/));
  await refuse();

  const reason = await groupOf("Who reviews").findByRole("alert");
  expect(reason.textContent).toBe("Not saved. Only a Maintainer.");
  expect(radio(/^The Maintainers/).checked).toBe(true);
  // What was picked meanwhile is still wanted, without what was refused.
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({ reviewers: "maintainers", independence: "owner" });
});

test("waits for a name before it leaves the review to designated reviewers", async () => {
  const user = userEvent.setup();
  show();
  await user.click(radio(/^Designated reviewers/));
  expect(sent).toHaveLength(0);
  expect(screen.getByText(/^Name at least one reviewer\. Until then/).role).toBe("status");

  // Another choice is saved meanwhile, with the reviewers in force.
  await user.click(radio(/^Another Owner/));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ reviewers: "maintainers", independence: "owner" });
  await accept();

  await user.click(screen.getByRole("combobox", { name: "Designated reviewers" }));
  await user.keyboard("review");
  await user.click(await screen.findByRole("option", { name: /review-bot/ }));
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({ reviewers: "designated", designated: bot });
  expect(screen.queryByText(/^Name at least one reviewer/)).toBeNull();
});

test("keeps the last designated reviewer in force once removed, and shows them again if refused", async () => {
  const user = userEvent.setup();
  show({ reviewers: "designated", designated: [bot] });
  await user.click(screen.getByRole("button", { name: "Remove review-bot" }));
  expect(sent).toHaveLength(0);
  expect(screen.getByText(/^Name at least one reviewer/)).toBeTruthy();

  cleanup();
  show({ reviewers: "designated", designated: [bot, ada] });
  await user.click(screen.getByRole("button", { name: "Remove review-bot" }));
  expect(sent[0]).toMatchObject({ reviewers: "designated", designated: ada });
  await refuse();
  expect(await screen.findByRole("button", { name: "Remove review-bot" })).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("Not saved. Only a Maintainer.");
});

test("says that those named are not saved while others review, and saves them once chosen", async () => {
  const user = userEvent.setup();
  show({ reviewers: "designated", designated: [bot] });
  await user.click(radio(/^Nobody/));
  // The API forgets them then.
  expect(sent[0]).toMatchObject({ reviewers: "off", designated: "" });
  await accept();
  expect(screen.getByText(/^Not saved until you choose “Designated reviewers”/)).toBeTruthy();
  expect(groupOf("Who reviews").getByRole("status").textContent).toBe("Saved");

  await user.click(screen.getByRole("combobox", { name: "Designated reviewers" }));
  await user.keyboard("Ada");
  await user.click(await screen.findByRole("option", { name: /Ada/ }));
  expect(sent).toHaveLength(1);
  await user.click(radio(/^Designated reviewers/));
  expect(sent[1]).toMatchObject({ reviewers: "designated", designated: `${bot} ${ada}` });
  expect(screen.queryByText(/^Not saved until/)).toBeNull();
});

test("saves once when the arrow keys cross a group, as they rest or as the focus leaves", () => {
  vi.useFakeTimers();
  show({ reviewers: "off" });
  const cross = (names: ReadonlyArray<RegExp>) => {
    for (const name of names) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "ArrowDown" });
      radio(name).focus();
      fireEvent.click(radio(name));
      vi.advanceTimersByTime(restBeforeSaving / 2);
    }
  };
  radio(/^Nobody/).focus();
  cross([/^The Maintainers/, /^Everyone who may write/]);
  expect(sent).toHaveLength(0);
  act(() => {
    vi.advanceTimersByTime(restBeforeSaving);
  });
  expect(sent.map(({ reviewers }) => reviewers)).toEqual(["writers"]);

  cleanup();
  sent = [];
  show();
  radio(/^Return the Task/).focus();
  cross([/^Make the Task done/]);
  expect(sent).toHaveLength(0);
  fireEvent.blur(radio(/^Make the Task done/));
  expect(sent.map(({ after_approval }) => after_approval)).toEqual(["done"]);
});
