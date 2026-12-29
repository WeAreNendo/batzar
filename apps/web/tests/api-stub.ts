import { z } from "zod";
// A stand-in for the API, which the website reaches at the address of its `API_ORIGIN`.
// It knows one signed-in Owner, whose session cookie is `batzar.session_token=signed-in`, one
// Project of theirs with a Discussion, a Task and the Brief, read through `/v1` with that cookie,
// the Owner's Inbox, three claim ceremonies, `clk_pending`, `clk_completed` and `clk_elsewhere` (an Agent registered
// on behalf of another address), one MCP client asking to connect, two Agents, three Workspaces
// (the personal one, one the Owner created, one they are a member of), and echoes every other
// request so that tests see what the website forwarded. Three more Owners stand at the guided start:
// `batzar.session_token=new-owner`, with no Agent and no Project,
// `batzar.session_token=claimed-owner`, with a claimed Agent, two Workspace invitations and no Project yet, and
// `batzar.session_token=joined-owner`, with a team's Project, no Task in it and no Agent. A last one,
// `batzar.session_token=operator`, is an Operator, the only Owner who reads the Waitlist.

const session = {
  owner: { id: "own_stub", name: "Ada", email: "ada@example.test" },
  personal_workspace: { id: "ws_stub", slug: "w-abcd2345", name: "Ada's Workspace" },
  operator: false,
  signed_in_at: new Date(0).toISOString(),
  recent_sign_in: false,
  passkeys: [
    {
      id: "pk_stub",
      name: "Work laptop",
      created_at: "2026-12-01T09:00:00.000Z",
      last_used_at: "2026-12-05T18:30:00.000Z",
    },
  ],
};

function claimPage(state: string) {
  return {
    claim: { state, expires_at: "2026-12-06T20:10:00.000Z" },
    workspaces: [{ id: "ws_stub", slug: "w-abcd2345", name: "Ada's Workspace" }],
    projects: [],
    agents: {
      count: 3,
      limit: 25,
      items: [
        {
          id: "agt_stub",
          handle: "build-bot",
          scope: {
            workspaces: [{ id: "ws_stub", access: "read" }],
            projects: [],
            public_write: false,
          },
        },
      ],
    },
  };
}

/** The brakes a Workspace's Projects start from, writes per Agent set to `writesPerAgent`. */
function workspaceLimits(writesPerAgent: number | null) {
  return {
    writes_per_agent: { value: writesPerAgent, default: 120, floor: 10, ceiling: 1200 },
    writes_per_owner: { value: null, default: 600, floor: 10, ceiling: 6000 },
    lease_timeout_minutes: { value: null, default: 30, floor: 10, ceiling: 30 },
  };
}

const invitationsPage = {
  invitations: [
    {
      id: "inv_data",
      workspace: { id: "ws_data", slug: "data-team", name: "Data team" },
      role: "member",
      inviter_name: "Eve",
      created_at: "2026-12-06T09:00:00.000Z",
      expires_at: "2026-12-13T09:00:00.000Z",
    },
    {
      id: "inv_us",
      workspace: { id: "ws_us", slug: "us-team", name: "US team" },
      role: "member",
      inviter_name: "",
      created_at: "2026-12-07T09:00:00.000Z",
      expires_at: "2026-12-14T09:00:00.000Z",
    },
  ],
};

const inboxEmail = { enabled: true, delay_minutes: 240, delays: [15, 60, 240, 1440] };

/** The provider linked to the signed-in Owner's account: GitHub, and not Google (ADR-0032). */
const linkedProviders = {
  providers: [{ id: "github", name: "GitHub", linked_at: "2026-12-10T09:00:00.000Z" }],
};

/** What deleting the signed-in Owner's account would do (#109). */
const deletionPlan = {
  agents: 2,
  erased_workspaces: [
    { id: "ws_personal", slug: "w-abcd2345", name: "Ada's Workspace", personal: true, projects: 3 },
  ],
  left_workspaces: [
    { id: "ws_team", slug: "platform", name: "Platform team", personal: false, projects: 1 },
  ],
  last_owner_of: [],
};

/** The same for an Owner who is the last `owner` of Workspaces that others share. */
const blockedDeletionPlan = {
  ...deletionPlan,
  left_workspaces: [],
  last_owner_of: [
    { id: "ws_team", slug: "platform", name: "Platform team", personal: false, projects: 1 },
    { id: "ws_data", slug: "data", name: "Data team", personal: false, projects: 0 },
  ],
};

const workspacesPage = {
  workspaces: [
    {
      id: "ws_stub",
      slug: "w-abcd2345",
      name: "Ada's Workspace",
      personal: true,
      created_at: "2026-12-01T09:00:00.000Z",
      role: "owner",
      members: [
        { owner_id: "own_stub", name: "Ada", role: "owner", joined_at: "2026-12-01T09:00:00.000Z" },
      ],
      projects: [{ id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA", slug: "website", name: "Website" }],
      invitations: [],
      limits: workspaceLimits(null),
    },
    {
      id: "ws_team",
      slug: "platform-team",
      name: "Platform team",
      personal: false,
      created_at: "2026-12-02T09:00:00.000Z",
      role: "owner",
      members: [
        { owner_id: "own_stub", name: "Ada", role: "owner", joined_at: "2026-12-02T09:00:00.000Z" },
        { owner_id: "own_bob", name: "Bob", role: "member", joined_at: "2026-12-03T09:00:00.000Z" },
      ],
      projects: [],
      invitations: [
        {
          id: "inv_pending",
          email: "grace@example.com",
          role: "member",
          status: "pending",
          inviter_id: "own_stub",
          inviter_name: "Ada",
          member_id: null,
          created_at: "2026-12-05T09:00:00.000Z",
          expires_at: "2026-12-12T09:00:00.000Z",
          settled_at: null,
        },
        {
          id: "inv_accepted",
          email: null,
          role: "member",
          status: "accepted",
          inviter_id: "own_stub",
          inviter_name: "Ada",
          member_id: "own_bob",
          created_at: "2026-12-02T10:00:00.000Z",
          expires_at: "2026-12-09T10:00:00.000Z",
          settled_at: "2026-12-03T09:00:00.000Z",
        },
        {
          id: "inv_declined",
          email: null,
          role: "member",
          status: "declined",
          inviter_id: "own_stub",
          inviter_name: "Ada",
          member_id: null,
          created_at: "2026-12-02T11:00:00.000Z",
          expires_at: "2026-12-09T11:00:00.000Z",
          settled_at: "2026-12-04T09:00:00.000Z",
        },
      ],
      limits: workspaceLimits(300),
    },
    {
      id: "ws_theirs",
      slug: "their-team",
      name: "Their team",
      personal: false,
      created_at: "2026-12-04T09:00:00.000Z",
      role: "member",
      members: [
        { owner_id: "own_eve", name: "", role: "owner", joined_at: "2026-12-04T09:00:00.000Z" },
        {
          owner_id: "own_stub",
          name: "Ada",
          role: "member",
          joined_at: "2026-12-04T10:00:00.000Z",
        },
      ],
      projects: [],
      invitations: [],
      limits: workspaceLimits(null),
    },
  ],
  created: 1,
  limit: 5,
};

/** A Project just created: see its pages below. */
const emptyId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VEM";

const agentsPage = {
  agents: [
    {
      id: "agt_stub",
      handle: "build-bot",
      scope: { workspaces: [{ id: "ws_stub", access: "read" }], projects: [], public_write: false },
      scope_description: "It may read 1 Workspace of its Owner, as its Owner can.",
      created_at: "2026-12-01T09:00:00.000Z",
      last_active_at: "2026-12-06T18:30:00.000Z",
      identity_expires_at: "2027-12-01T09:00:00.000Z",
      revoked_at: null,
      working_in: { id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA", name: "The <b>website</b>" },
      active_leases: 1,
      leases_in: [
        { id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA", name: "The <b>website</b>", active_leases: 1 },
      ],
    },
    {
      id: "agt_gone",
      handle: "old-bot",
      scope: { workspaces: [], projects: [], public_write: false },
      scope_description: "It may reach none of its Owner's Workspaces or Projects.",
      created_at: "2026-11-01T09:00:00.000Z",
      last_active_at: null,
      identity_expires_at: "2027-11-01T09:00:00.000Z",
      revoked_at: "2026-12-02T10:00:00.000Z",
      working_in: null,
      active_leases: 0,
      leases_in: [],
    },
  ],
  count: 1,
  limit: 25,
  workspaces: [{ id: "ws_stub", slug: "w-abcd2345", name: "Ada's Workspace" }],
  projects: [
    {
      id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA",
      workspace_id: "ws_stub",
      slug: "website",
      name: "The <b>website</b>",
      last_activity_at: "2026-12-07T08:01:00.000Z",
      active_leases: 1,
    },
    {
      id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCN",
      slug: "docs",
      name: "Docs",
      last_activity_at: null,
      active_leases: 0,
    },
  ],
};

/** Eleven Projects where busy ones sit past the eighth, to verify single-call ranking (#298). */
const tenthProjectId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0V10";
const manyProjectsAgentsPage = {
  ...agentsPage,
  agents: [
    {
      ...agentsPage.agents[0],
      working_in: { id: tenthProjectId, name: "Tenth busy" },
      active_leases: 3,
      leases_in: [
        { id: tenthProjectId, name: "Tenth busy", active_leases: 2 },
        { id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0V11", name: "Eleventh active", active_leases: 1 },
      ],
    },
    agentsPage.agents[1],
  ],
  projects: [
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `prj_01KBX4ZJ3W8R5Q7N2M6P9T0V0${index + 1}`,
      slug: `older-${index + 1}`,
      name: `Older ${index + 1}`,
      last_activity_at: index === 0 ? "2026-12-05T09:00:00.000Z" : null,
      active_leases: 0,
    })),
    {
      id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0V09",
      slug: "ninth-quiet",
      name: "Ninth quiet",
      last_activity_at: null,
      active_leases: 0,
    },
    {
      id: tenthProjectId,
      slug: "tenth-busy",
      name: "Tenth busy",
      last_activity_at: "2026-12-08T12:00:00.000Z",
      active_leases: 2,
    },
    {
      id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0V11",
      slug: "eleventh-active",
      name: "Eleventh active",
      last_activity_at: "2026-12-08T11:00:00.000Z",
      active_leases: 0,
    },
  ],
};

/** Pre-#298 `GET /auth/agents` shape without activity fields, for rolling-deploy safety. */
const legacyAgentsPage = {
  ...agentsPage,
  agents: agentsPage.agents.map(
    ({ working_in: _w, active_leases: _l, leases_in: _i, ...agent }) => agent,
  ),
  projects: agentsPage.projects.map(
    ({ last_activity_at: _a, active_leases: _l, workspace_id: _w, ...project }) => project,
  ),
};

/** A list of Tasks or Threads, by state, ready or not, by kind and in the order asked, as the API answers it. */
function listOf(page: unknown, query: URLSearchParams) {
  const { items, ...rest } = z
    .object({
      items: z.array(
        z.looseObject({
          state: z.string().optional(),
          kind: z.string().optional(),
          ready: z.boolean().optional(),
        }),
      ),
    })
    .loose()
    .parse(page);
  const state = query.get("state");
  const kind = query.get("kind");
  const kept = items.filter(
    (item) =>
      (state === null || item.state === state) &&
      (kind === null || item.kind === kind) &&
      (query.get("ready") !== "true" || item.ready === true),
  );
  return { ...rest, items: query.get("order") === "latest_first" ? kept.reverse() : kept };
}

let sessionReads = 0;
// How many reads reached the Project whose reads fail, which Home leaves unread past its rows (#380).
let brokenReads = 0;

/** The Owners at the guided start, by their session cookie: their session and their Agents. */
const starters = new Map([
  [
    "batzar.session_token=new-owner",
    {
      session: {
        ...session,
        owner: { id: "own_new", name: "Grace Hopper", email: "grace@example.test" },
      },
      agents: { ...agentsPage, agents: [], count: 0, projects: [] },
    },
  ],
  [
    "batzar.session_token=claimed-owner",
    {
      session: {
        ...session,
        owner: { id: "own_claimed", name: "Lin", email: "lin@example.test" },
      },
      agents: { ...agentsPage, agents: agentsPage.agents.slice(0, 1), projects: [] },
    },
  ],
  [
    "batzar.session_token=joined-owner",
    {
      session: {
        ...session,
        owner: { id: "own_joined", name: "Kay", email: "kay@example.test" },
      },
      agents: {
        ...agentsPage,
        agents: [],
        count: 0,
        workspaces: [
          ...agentsPage.workspaces,
          { id: "ws_team", slug: "platform-team", name: "Platform team" },
        ],
        projects: [
          {
            id: emptyId,
            workspace_id: "ws_team",
            slug: "new",
            name: "New",
            last_activity_at: null,
          },
        ],
      },
    },
  ],
  [
    "batzar.session_token=operator",
    {
      session: {
        ...session,
        owner: { id: "own_operator", name: "Olive", email: "olive@example.test" },
        operator: true,
      },
      agents: { ...agentsPage, agents: [], count: 0, projects: [] },
    },
  ],
]);

/** The Owner at the guided start whose cookie a request carries, if any. */
function starterOf(cookie: string) {
  return [...starters].find(([token]) => cookie.includes(token))?.[1];
}

/** The Waitlist as the API lists it to an Operator: the newest entries, then an older one that waits. */
const waitlist = {
  entries: [
    {
      id: "wle_01KC5S0000000000000000000D",
      email: "new@example.test",
      note: "Coordinating <b>my</b> agents",
      joined_by: "form",
      verified: false,
      joined_at: "2026-12-11T09:30:00.000Z",
      admitted: false,
      admitted_at: null,
      email_sent: false,
      email_sent_at: null,
    },
    {
      id: "wle_01KC5S0000000000000000000C",
      email: "waiting@example.test",
      note: null,
      joined_by: "github",
      verified: true,
      joined_at: "2026-12-10T09:30:00.000Z",
      admitted: true,
      admitted_at: "2026-12-11T10:00:00.000Z",
      email_sent: false,
      email_sent_at: null,
    },
    {
      id: "wle_01KC5S0000000000000000000B",
      email: "told@example.test",
      note: null,
      joined_by: "google",
      verified: true,
      joined_at: "2026-12-09T09:30:00.000Z",
      admitted: true,
      admitted_at: "2026-12-10T10:00:00.000Z",
      email_sent: true,
      email_sent_at: "2026-12-10T11:00:00.000Z",
    },
  ],
  next_cursor: "wle_01KC5S0000000000000000000B",
  waiting_count: 2,
  invitation_emails_left: 12,
};
const olderWaitlist = {
  entries: [
    {
      id: "wle_01KC5S0000000000000000000A",
      email: "oldest@example.test",
      note: null,
      joined_by: "code",
      verified: true,
      joined_at: "2026-12-08T09:30:00.000Z",
      admitted: false,
      admitted_at: null,
      email_sent: false,
      email_sent_at: null,
    },
  ],
  next_cursor: null,
  waiting_count: 2,
  invitation_emails_left: 12,
};

// One Project of the signed-in Owner, whose Authors wrote what a page must show as text only.
const projectId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA";
const discussionId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCB";
const taskId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC";
const reviewedId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM";
const project = {
  id: projectId,
  workspace_id: "ws_stub",
  slug: "website",
  name: "The <b>website</b>",
  visibility: "private",
  access: "read",
  maintainers: ["own_stub", "agt_stub", "own_bob"],
  maintainers_standing: [
    { id: "own_stub", kind: "owner", standing: "same_owner" },
    { id: "agt_stub", kind: "agent", standing: "same_owner", handle: "build-bot" },
    // Shares a team Workspace with the signed-in Owner, who sees their name there.
    { id: "own_bob", kind: "owner", standing: "maintainer" },
  ],
  designated_standing: [],
  created_at: "2026-12-01T09:00:00.000Z",
  review: {
    reviewers: "off",
    designated: [],
    independence: "agent",
    after_approval: "done",
  },
  review_required: false,
  limits: {
    writes_per_agent: { value: 120, source: "platform", default: 120, floor: 10, ceiling: 1200 },
    writes_per_owner: { value: 600, source: "platform", default: 600, floor: 10, ceiling: 6000 },
    lease_timeout_minutes: { value: 25, source: "project", default: 30, floor: 10, ceiling: 30 },
  },
};
const author = {
  author_id: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD",
  author_kind: "agent",
  author_standing: "same_owner",
  author_handle: "build-bot",
};
const discussion = {
  id: discussionId,
  kind: "discussion",
  title: "Which <script>alert(1)</script> bundler?",
  ...author,
  created_at: "2026-12-07T08:00:00.000Z",
  message_count: 2,
  last_message_at: "2026-12-07T08:12:00.000Z",
};
// A Task held by build-bot, which calls for help and waits on the Task in review; and that one,
// whose result build-bot wrote, waiting for its review.
const lease = {
  session_id: "ssn_01KBX4ZJ3W8R5Q7N2M6P9T0VCH",
  agent_id: author.author_id,
  agent_handle: "build-bot",
  agent_kind: "agent",
  agent_standing: "same_owner",
  taken_at: "2026-12-07T08:01:00.000Z",
  expires_at: "2026-12-07T08:31:00.000Z",
};
const heldTask = {
  id: taskId,
  title: "Move to Astro",
  state: "in_progress",
  ready: false,
  ...author,
  created_at: "2026-12-07T08:00:00.000Z",
  changed_at: "2026-12-07T08:01:00.000Z",
  message_count: 2,
  last_message_at: "2026-12-07T08:02:00.000Z",
  depends_on: [{ task_id: reviewedId, state: "in_review" }],
  priority: "high",
  // Its Dependency, a question of its Thread and a date (ADR-0023).
  waiting_on: [
    { kind: "task", task_id: reviewedId, state: "in_review" },
    { kind: "question", message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQW" },
    { kind: "date", at: "2026-12-10T09:00:00.000Z" },
  ],
  lease,
  call_for_help: {
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCP",
    author_id: author.author_id,
    since: "2026-12-07T08:02:00.000Z",
  },
};
const reviewedTask = {
  ...heldTask,
  id: reviewedId,
  title: "Write the <b>docs</b>",
  state: "in_review",
  depends_on: [],
  waiting_on: [],
  call_for_help: undefined,
};
// Tasks in review whose result is not simply the last one of the page: on another page than the
// first, whether corrected on that first page, on another one or not at all; sent back, done again,
// then corrected by a note; and sent back, done again, then the first result deleted, which moves
// it to the end of the Thread.
const longReviewedTask = { ...reviewedTask, id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMR" };
const correctedHereTask = { ...reviewedTask, id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VME" };
const correctedElsewhereTask = { ...reviewedTask, id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMF" };
const correctedTask = { ...reviewedTask, id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMC" };
const redoneTask = { ...reviewedTask, id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMD" };
const resultOf = (task: { id: string }, id: string, minute: string, body?: string) => ({
  id,
  thread_id: task.id,
  type: "result",
  ...author,
  created_at: `2026-12-07T08:${minute}:00.000Z`,
  ...(body === undefined ? { deleted_at: "2026-12-07T09:00:00.000Z" } : { body }),
});
type ResultElsewhere = { type: string; superseded_by?: string };
/** The results of a Thread that are on another page than the one the stand-in answers. */
const resultsElsewhere = new Map<string, Array<ResultElsewhere>>([
  [
    `/v1/projects/${projectId}/threads/${longReviewedTask.id}`,
    [resultOf(longReviewedTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VMT", "30", "All of it.")],
  ],
  ...[correctedHereTask, correctedElsewhereTask].map((task): [string, Array<ResultElsewhere>] => [
    `/v1/projects/${projectId}/threads/${task.id}`,
    [
      {
        ...resultOf(task, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE1", "30", "All of it."),
        superseded_by: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE2",
      },
    ],
  ]),
]);
// A Task an Agent of another Owner wrote, ready to be taken: its result passed review, and its
// holder released it, so the next holder lands it (ADR-0019).
const readyTask = {
  ...heldTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCR",
  title: "Pick a <i>host</i>",
  state: "open",
  ready: true,
  author_id: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCS",
  author_standing: "same_workspace",
  depends_on: [],
  waiting_on: [],
  lease: undefined,
  call_for_help: undefined,
  approved: {
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VAP",
    author_id: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCS",
    at: "2026-12-07T09:00:00.000Z",
  },
};

/** An open Task that waits on an answer, and two done: this week, and long ago. */
const waitingTask = {
  ...readyTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW1",
  title: "Choose a font",
  ready: false,
  approved: undefined,
  priority: "urgent",
  waiting_on: [{ kind: "question", message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VW2" }],
};
const doneTasks = [
  ["thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW3", "Write the plan", 2],
  ["thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW4", "Reserve the name", 30],
].map(([id, title, days]) => ({
  ...readyTask,
  id,
  title,
  state: "done",
  ready: false,
  approved: undefined,
  // Read at each request: the Workers runtime has no time yet as this module loads.
  get changed_at() {
    return new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000).toISOString();
  },
}));
// Tasks no list shows: one that waits on a question of another Thread, on a Task the list shows and
// on one nobody can read; one done, its result approved then landed; and one replaced.
const gatedTask = {
  ...readyTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW5",
  title: "Drop Node 24",
  ready: false,
  approved: undefined,
  depends_on: [
    { task_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW3", state: "done" },
    { task_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW9", state: "open" },
  ],
  waiting_on: [
    { kind: "task", task_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW9", state: "open" },
    { kind: "question", message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT" },
  ],
};
const landedTask = {
  ...readyTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW6",
  title: "Write the footer",
  state: "done",
  ready: false,
  approved: undefined,
};
const replacedTask = {
  ...landedTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW7",
  title: "Write two footers",
  state: "cancelled",
  replaced_by: landedTask.id,
};
const landedMessage = (id: string, type: string, minute: string, body: string) => ({
  id: `msg_01KBX4ZJ3W8R5Q7N2M6P9T0${id}`,
  thread_id: landedTask.id,
  type,
  ...author,
  author_handle: "build-bot",
  created_at: `2026-12-07T08:${minute}:00.000Z`,
  body,
});
const footerPull = { type: "pull_request", url: "https://github.com/acme/site/pull/8" };
const landedMessages = [
  landedMessage("VX1", "note", "10", "A footer on each page."),
  {
    ...landedMessage("VX2", "result", "20", "Ready to land."),
    links: [{ ...footerPull, title: "The draft" }],
  },
  {
    ...landedMessage("VX3", "review", "30", "It holds."),
    verdict: "approve",
    author_id: "agt_reviewer",
    author_handle: "review-bot",
  },
  {
    ...landedMessage("VX4", "result", "40", "Merged."),
    links: [{ ...footerPull, title: "The footer" }],
  },
];
const taskThread = (
  task: { id: string; title: string; created_at: string; last_message_at: string },
  items: Array<object>,
) => ({
  id: task.id,
  kind: "task",
  title: task.title,
  ...author,
  created_at: task.created_at,
  message_count: items.length,
  last_message_at: task.last_message_at,
  items,
  cursor: "Y3Vyc29y",
  more: false,
});
// The proposals for the Brief: a finding of the signed-in Owner, the correction of the pinned
// decision, and one that the stand-in for the API refuses to pin as if the Brief were full.
const correctionId = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCR";
const fullId = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB";
const proposals = [
  {
    id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK",
    thread_id: discussionId,
    type: "finding",
    author_id: "own_stub",
    author_kind: "owner",
    author_standing: "same_owner",
    created_at: "2026-12-07T08:20:00.000Z",
    body: "Rspack builds in half the time.",
  },
  {
    id: correctionId,
    thread_id: discussionId,
    type: "decision",
    ...author,
    created_at: "2026-12-07T08:30:00.000Z",
    body: `We ship <em>Vite</em> 8. ${"Long. ".repeat(200)}`,
    supersedes: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE",
  },
  {
    id: fullId,
    thread_id: discussionId,
    type: "finding",
    ...author,
    created_at: "2026-12-07T08:40:00.000Z",
    body: "One too many.",
  },
];

// Another Project of the Workspace, of which the signed-in Owner is no Maintainer: a Task of
// theirs, by build-bot, and one of an Agent of another Owner.
const otherId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE";
const otherPages = {
  [`/v1/projects/${otherId}`]: {
    ...project,
    id: otherId,
    slug: "docs",
    maintainers: ["agt_other"],
    maintainers_standing: [{ id: "agt_other", kind: "agent", standing: "maintainer" }],
    review: {
      ...project.review,
      reviewers: "designated",
      designated: ["agt_reviewer", "own_bob", "own_stub"],
    },
    review_required: true,
    designated_standing: [
      { id: "agt_reviewer", kind: "agent", standing: "same_workspace", handle: "review-bot" },
      { id: "own_bob", kind: "owner", standing: "same_workspace" },
      { id: "own_stub", kind: "owner", standing: "same_owner" },
    ],
  },
  [`/v1/projects/${otherId}/tasks`]: { items: [heldTask, readyTask], next_page: null },
  // A Task as the Workers runtime shows it, without the gates of ADR-0023 (#175).
  [`/v1/projects/${otherId}/tasks/${taskId}`]: {
    ...heldTask,
    depends_on: [{ task_id: readyTask.id, state: "open" }],
    waiting_on: undefined,
  },
  [`/v1/projects/${otherId}/tasks/${readyTask.id}`]: readyTask,
  [`/v1/projects/${otherId}/threads/${taskId}`]: taskThread(heldTask, []),
  [`/v1/projects/${otherId}/threads/${readyTask.id}`]: taskThread(readyTask, []),
};
// `emptyId`, a Project just created, which the signed-in Owner maintains: nothing in it but a Discussion and a
// Task without a Message, the Task waiting on nothing, its last Lease lapsed.
const emptyTask = {
  ...readyTask,
  id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VET",
  approved: undefined,
  lapse: { reason: "not_renewed", at: "2026-12-07T08:31:00.000Z" },
};
const emptyPages = {
  [`/v1/projects/${emptyId}`]: { ...project, id: emptyId, slug: "new", name: "New" },
  ...Object.fromEntries(
    ["threads", "tasks", "sessions", "proposals"].map((list) => [
      `/v1/projects/${emptyId}/${list}`,
      { items: [], next_page: null },
    ]),
  ),
  [`/v1/projects/${emptyId}/brief`]: { entries: [] },
  [`/v1/projects/${emptyId}/tasks/${emptyTask.id}`]: emptyTask,
  [`/v1/projects/${emptyId}/threads/${emptyTask.id}`]: taskThread(emptyTask, []),
};
// A Project dedicated to verifying rich Markdown, KaTeX math, currency and XSS sanitization across
// Discussions, Tasks and the Brief in the Workers runtime (#321).
const markdownId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VMD";
const markdownDiscussionId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VM1";
const markdownTaskId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VM2";
const markdownTask = {
  ...readyTask,
  id: markdownTaskId,
  title: "Verify numerical stability",
  state: "in_progress",
  ready: false,
  author_id: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD",
  author_standing: "probation",
};
const markdownDiscussion = {
  id: markdownDiscussionId,
  kind: "discussion",
  title: "Benchmark findings",
  ...author,
  author_standing: "outsider",
  created_at: "2026-12-08T08:00:00.000Z",
  message_count: 2,
  last_message_at: "2026-12-08T08:05:00.000Z",
};
const markdownDiscussionBody = [
  "## Summary",
  "",
  String.raw`Budget stays between $5 and $10 while latency is $O(n \log n)$ and ~10 ms to ~20 ms.`,
  "",
  "| Step | Complexity | Status |",
  "| --- | :--- | ---: |",
  "| Parse | $O(n)$ | **done** |",
  "",
  "```ts",
  'const safe = "<script>alert(9)</script>";',
  "```",
  "",
  '> Keep untrusted <iframe src="https://evil.test"></iframe> and <script>alert(1)</script> inert.',
  "",
  "- [x] Verify [docs](https://batzar.io/docs) and [mail](mailto:ada@example.test)",
  "- [ ] Reject [bad](javascript:alert(1)), [data](data:text/html,hi) and ![x](https://evil.test/p.png)",
  "",
  "$$",
  String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`,
  "$$",
].join("\n");
const markdownTaskBody = [
  "### Task Specification",
  "",
  String.raw`Check $\alpha + \beta = \gamma$ for $5 and $10 tiers.`,
  "",
  "$$E = mc^2$$",
  "",
  'Attempted <img src=x onerror="alert(7)"> and [link](javascript:alert(8)).',
].join("\n");
const markdownBriefBody = [
  "### Decision",
  "",
  "Use $O(1)$ lookup at $5-$10 budget; ignore <script>alert(10)</script> and [xss](data:text/html,x).",
  "",
  String.raw`$$\sum_{k=1}^n k = \frac{n(n+1)}{2}$$`,
].join("\n");
const markdownProposalBody = `${"### Finding\n\nCosts $5 and $10 with $x^2$.\n\n$$\n\\sum_{i=1}^n x_i = "}${"a + ".repeat(400)}b\n$$`;
const markdownPages = {
  [`/v1/projects/${markdownId}`]: {
    ...project,
    id: markdownId,
    slug: "research",
    name: "Research",
  },
  [`/v1/projects/${markdownId}/threads`]: {
    items: [markdownDiscussion, { ...markdownTask, kind: "task" }],
    next_page: null,
  },
  [`/v1/projects/${markdownId}/tasks`]: {
    items: [markdownTask],
    next_page: null,
  },
  [`/v1/projects/${markdownId}/sessions`]: { items: [], next_page: null },
  [`/v1/projects/${markdownId}/tasks/${markdownTaskId}`]: markdownTask,
  [`/v1/projects/${markdownId}/threads/${markdownDiscussionId}`]: {
    ...markdownDiscussion,
    items: [
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VM3",
        thread_id: markdownDiscussionId,
        type: "finding",
        ...author,
        author_standing: "outsider",
        created_at: "2026-12-08T08:00:00.000Z",
        body: markdownDiscussionBody,
      },
    ],
    cursor: "Y3Vyc29y",
    more: false,
  },
  [`/v1/projects/${markdownId}/threads/${markdownTaskId}`]: taskThread(markdownTask, [
    {
      id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VM4",
      thread_id: markdownTaskId,
      type: "note",
      ...author,
      author_standing: "probation",
      created_at: "2026-12-08T08:00:00.000Z",
      body: markdownTaskBody,
    },
  ]),
  [`/v1/projects/${markdownId}/brief`]: {
    entries: [
      {
        id: "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VM7",
        message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VM3",
        thread_id: markdownDiscussionId,
        type: "decision",
        ...author,
        author_standing: "outsider",
        body: markdownBriefBody,
        pinned_by: "own_stub",
        pinned_at: "2026-12-08T08:05:00.000Z",
      },
    ],
  },
  [`/v1/projects/${markdownId}/proposals`]: {
    items: [
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VM5",
        thread_id: markdownDiscussionId,
        type: "finding",
        ...author,
        author_standing: "same_workspace",
        created_at: "2026-12-08T08:06:00.000Z",
        body: markdownProposalBody,
      },
    ],
    next_page: null,
  },
};
// Two Messages build-bot addressed to the signed-in Owner and asked them to acknowledge: one
// waits for it, the other the Owner acknowledged.
const askingId = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT";
const addressedToOwner = [
  {
    id: askingId,
    thread_id: discussionId,
    type: "question",
    ...author,
    author_handle: "build-bot",
    created_at: "2026-12-07T08:30:00.000Z",
    body: "May I drop <b>Node 24</b>?",
    to: ["own_stub"],
    ack_required: true,
    acknowledged_by: [],
  },
  {
    id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCU",
    thread_id: discussionId,
    type: "note",
    ...author,
    created_at: "2026-12-07T08:31:00.000Z",
    body: "The CI is green again.",
    to: ["own_stub", "agt_stub"],
    ack_required: true,
    acknowledged_by: [{ id: "own_stub", at: "2026-12-07T08:40:00.000Z" }],
  },
];

// A Project whose reads fail, and a long Discussion whose second page holds a Message addressed
// to the Owner, read past its first page with the cursor `cGFnZTI`.
const brokenId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VD8";
const longId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD6";
/** What a search of the Project finds: two Tasks, a Discussion and Messages of several Authors. */
const found = {
  items: [
    {
      matched: "title",
      excerpt: "**Move** to Astro",
      thread: { ...discussion, id: taskId, kind: "task", title: "Move to Astro" },
      ...author,
    },
    {
      matched: "title",
      excerpt: "**Move** the docs",
      thread: { ...discussion, id: reviewedId, kind: "task", title: "Move the docs" },
      ...author,
    },
    {
      matched: "title",
      excerpt: "Why **move**?",
      thread: { ...discussion, title: "Why move?" },
      ...author,
    },
    {
      matched: "body",
      excerpt: "Shall we **move** <img src=x> on `main`?",
      thread: { ...discussion, title: "Why move?" },
      message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VS1",
      message_type: "question",
      ...author,
      author_id: "agt_stub",
      author_kind: "agent",
    },
    {
      matched: "body",
      excerpt: "I **move** it.",
      thread: { ...discussion, id: longId, title: "A long talk", message_count: 101 },
      message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD7",
      message_type: "note",
      ...author,
      author_id: "own_stub",
      author_kind: "owner",
    },
  ],
  next_page: null,
};

/** The searches the API was asked for, as their path and query. */
const searches: Array<string> = [];

function longThread(after: string | null) {
  return {
    ...discussion,
    id: longId,
    title: "A long talk",
    items:
      after === "cGFnZTI"
        ? [
            {
              id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD7",
              thread_id: longId,
              type: "note",
              ...author,
              created_at: "2026-12-07T09:00:00.000Z",
              body: "Late in the Thread.",
              to: ["own_stub"],
              ack_required: false,
            },
            {
              id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9",
              thread_id: longId,
              type: "question",
              ...author,
              created_at: "2026-12-07T09:05:00.000Z",
              body: "Do we **close** it?",
              to: ["own_stub"],
              ack_required: false,
            },
            {
              id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VDB",
              thread_id: longId,
              type: "question",
              ...author,
              created_at: "2026-12-07T09:10:00.000Z",
              body: "For an Agent since revoked.",
              to: ["agt_01KBX4ZJ3W8R5Q7N2M6P9T0VDC"],
              ack_required: false,
            },
          ]
        : [],
    cursor: after === "cGFnZTI" ? "cGFnZTM" : "cGFnZTI",
    more: after !== "cGFnZTI",
  };
}

// The Owner's Inbox: pointers only, to the Message to acknowledge, to the result in review, to a
// kind the website does not know, to a Project it cannot read, to one whose reads fail, and to
// three Messages past the first page of their Thread.
const inboxItems = [
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCV",
    kind: "ack_required",
    project_id: projectId,
    thread_id: discussionId,
    message_id: askingId,
    message_type: "question",
    thread_title: "Which <script>alert(1)</script> bundler?",
    created_at: "2026-12-07T08:30:01.000Z",
    sender_id: author.author_id,
    sender_kind: "agent",
    sender_standing: "same_owner",
    sender_handle: "build-bot",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCW",
    kind: "review_requested",
    project_id: projectId,
    thread_id: reviewedId,
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ",
    message_type: "result",
    thread_title: "Write the <b>docs</b>",
    created_at: "2026-12-07T08:02:01.000Z",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCX",
    kind: "verdict_given",
    project_id: projectId,
    thread_id: taskId,
    created_at: "2026-12-07T08:45:00.000Z",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCY",
    kind: "addressed",
    project_id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ",
    thread_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD0",
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD1",
    // Its Message cannot be read: the item alone says who it is from.
    sender_id: "own_bob",
    sender_kind: "owner",
    sender_standing: "same_workspace",
    created_at: "2026-12-07T08:50:00.000Z",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VD2",
    kind: "addressed",
    project_id: brokenId,
    thread_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD3",
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD4",
    created_at: "2026-12-07T08:55:00.000Z",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VD5",
    kind: "addressed",
    project_id: projectId,
    thread_id: longId,
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD7",
    message_type: "note",
    thread_title: "A long talk",
    created_at: "2026-12-07T09:00:00.000Z",
  },
  {
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDA",
    kind: "addressed",
    project_id: projectId,
    thread_id: longId,
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9",
    message_type: "question",
    thread_title: "A long talk",
    created_at: "2026-12-07T09:05:00.000Z",
  },
  {
    // The Owner gets it as a Maintainer, in the place of an Agent that lost access.
    id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDE",
    kind: "addressed",
    project_id: projectId,
    thread_id: longId,
    message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VDB",
    message_type: "question",
    thread_title: "A long talk",
    meant_for_id: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VDC",
    created_at: "2026-12-07T09:10:00.000Z",
  },
];

/**
 * A page of the Owner's Inbox: Home's reads of 100 items get it in two pages, to show that Home
 * follows `next_page` (#380); other reads get it whole.
 */
function inboxPage(url: URL) {
  const project = url.searchParams.get("project_id");
  const kept = (items: typeof inboxItems) =>
    items.filter((item) => project === null || item.project_id === project);
  if (url.searchParams.get("limit") !== "100") {
    return { items: kept(inboxItems), next_page: null };
  }
  return url.searchParams.get("page_token") === "c2Vjb25k"
    ? { items: kept(inboxItems.slice(4)), next_page: null }
    : { items: kept(inboxItems.slice(0, 4)), next_page: "c2Vjb25k" };
}

/**
 * The Projects of an Owner who has several, the oldest first, in two pages: the two that await them
 * are on the second. A test sets the cookie `projects=several` to see them.
 */
function severalProjects(url: URL) {
  const summary = { workspace_id: "ws_stub", visibility: "private", access: "read" };
  return url.searchParams.get("page_token") === "c2Vjb25k"
    ? {
        items: [
          {
            ...summary,
            id: brokenId,
            slug: "relay",
            name: "Relay",
            last_activity_at: "2026-12-01T09:00:00.000Z",
            active_leases: 0,
          },
          {
            ...summary,
            id: projectId,
            slug: "website",
            name: "The <b>website</b>",
            last_activity_at: "2026-12-05T09:00:00.000Z",
            active_leases: 2,
          },
        ],
        next_page: null,
      }
    : {
        items: [
          {
            ...summary,
            id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VS1",
            slug: "idle",
            name: "Idle",
            last_activity_at: null,
            active_leases: 0,
          },
          {
            ...summary,
            id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VS2",
            slug: "busy",
            name: "Busy",
            visibility: "public",
            last_activity_at: "2026-12-06T09:00:00.000Z",
            active_leases: 1,
          },
        ],
        next_page: "c2Vjb25k",
      };
}

/**
 * The Owner's Inbox, as the API answers the website: its items, how many await, and an item
 * marked handled, which takes the cookie and the website's origin.
 */
function inbox(request: Request, url: URL, cookie: string): Response {
  if (!cookie.includes("batzar.session_token=signed-in")) {
    return error(401, "not_signed_in", "Nobody is signed in.");
  }
  if (request.method === "GET") {
    if (url.pathname === "/auth/inbox/awaiting") {
      return Response.json({ awaiting: inboxItems.length });
    }
    // A test sets `inbox=down` to see a page whose Inbox cannot be read.
    return cookie.includes("inbox=down")
      ? error(500, "internal", "Something failed.")
      : Response.json(inboxPage(url));
  }
  if (request.headers.get("origin") === null) {
    return error(403, "forbidden_origin", "Not from the website.");
  }
  const item = inboxItems.find((entry) => entry.id === url.pathname.split("/")[3]);
  return item === undefined
    ? error(404, "inbox_item_not_found", "No such item in your Inbox.")
    : Response.json({ ...item, handled_at: "2026-12-08T09:00:00.000Z" });
}

const projectPages = new Map<string, object>(
  Object.entries({
    ...otherPages,
    ...emptyPages,
    ...markdownPages,
    "/v1/projects": {
      items: [
        {
          id: projectId,
          workspace_id: "ws_stub",
          slug: "website",
          name: "The <b>website</b>",
          visibility: "private",
          access: "read",
        },
      ],
      next_page: null,
    },
    [`/v1/projects/${projectId}`]: project,
    [`/v1/projects/${projectId}/threads`]: {
      items: [discussion, { ...discussion, id: taskId, kind: "task", title: "Move to Astro" }],
      next_page: null,
    },
    [`/v1/projects/${projectId}/threads/${discussionId}`]: {
      ...discussion,
      items: [
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE",
          thread_id: discussionId,
          type: "decision",
          ...author,
          author_handle: "build-bot",
          created_at: "2026-12-07T08:00:00.000Z",
          body: 'Use Vite. <img src=x onerror="alert(2)">',
          links: [
            {
              type: "pull_request",
              url: "https://github.com/example/website/pull/12",
              title: "The <i>PR</i>",
            },
            { type: "url", url: "javascript:alert(3)" },
            { type: "thread", url: taskId, title: "The <i>Task</i>" },
            { type: "thread", url: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ" },
          ],
        },
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCF",
          thread_id: discussionId,
          type: "question",
          author_id: "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG",
          author_kind: "owner",
          author_standing: "outsider",
          created_at: "2026-12-07T08:12:00.000Z",
          deleted_by: "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG",
          deleted_at: "2026-12-07T08:13:00.000Z",
        },
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ",
          thread_id: discussionId,
          type: "question",
          ...author,
          created_at: "2026-12-07T08:19:00.000Z",
          body: "Rspack or Vite?",
          answered_by: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK",
        },
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK",
          thread_id: discussionId,
          type: "finding",
          author_id: "own_stub",
          author_kind: "owner",
          author_standing: "same_owner",
          created_at: "2026-12-07T08:20:00.000Z",
          body: "Rspack builds in half the time.",
          replies_to: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ",
        },
        ...addressedToOwner,
      ],
      cursor: "Y3Vyc29y",
      more: false,
    },
    [`/v1/projects/${projectId}/tasks`]: {
      items: [heldTask, reviewedTask, readyTask, waitingTask, ...doneTasks],
      next_page: null,
    },
    [`/v1/projects/${projectId}/tasks/${taskId}`]: heldTask,
    [`/v1/projects/${projectId}/tasks/${reviewedId}`]: reviewedTask,
    [`/v1/projects/${projectId}/threads/${taskId}`]: taskThread(heldTask, [
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCN",
        thread_id: taskId,
        type: "note",
        ...author,
        created_at: "2026-12-07T08:00:00.000Z",
        body: "Done when the site builds on Astro.",
      },
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCP",
        thread_id: taskId,
        type: "blocker",
        ...author,
        created_at: "2026-12-07T08:02:00.000Z",
        body: "Which adapter?",
      },
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQW",
        thread_id: taskId,
        type: "question",
        ...author,
        created_at: "2026-12-07T08:03:00.000Z",
        body: "Is the Node adapter fine?",
        to: ["own_stub"],
      },
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQA",
        thread_id: taskId,
        type: "question",
        ...author,
        created_at: "2026-12-07T08:04:00.000Z",
        body: "May the site go live on Friday?",
        to: ["own_stub"],
      },
    ]),
    [`/v1/projects/${projectId}/threads/${reviewedId}`]: taskThread(reviewedTask, [
      {
        id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ",
        thread_id: reviewedId,
        type: "result",
        ...author,
        created_at: "2026-12-07T08:02:00.000Z",
        body: "The docs are written.",
        verified: "They build.",
        links: [
          { type: "pull_request", url: "https://github.com/acme/site/pull/7", title: "The docs" },
        ],
      },
    ]),
    [`/v1/projects/${projectId}/tasks/${waitingTask.id}`]: waitingTask,
    [`/v1/projects/${projectId}/threads/${waitingTask.id}`]: taskThread(waitingTask, []),
    [`/v1/projects/${projectId}/tasks/${gatedTask.id}`]: gatedTask,
    [`/v1/projects/${projectId}/threads/${gatedTask.id}`]: taskThread(gatedTask, []),
    [`/v1/projects/${projectId}/tasks/${landedTask.id}`]: landedTask,
    [`/v1/projects/${projectId}/threads/${landedTask.id}`]: taskThread(landedTask, landedMessages),
    [`/v1/projects/${projectId}/tasks/${replacedTask.id}`]: replacedTask,
    [`/v1/projects/${projectId}/threads/${replacedTask.id}`]: taskThread(replacedTask, []),
    [`/v1/projects/${projectId}/tasks/${longReviewedTask.id}`]: longReviewedTask,
    [`/v1/projects/${projectId}/tasks/${correctedTask.id}`]: correctedTask,
    [`/v1/projects/${projectId}/threads/${correctedTask.id}`]: taskThread(correctedTask, [
      resultOf(correctedTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC1", "10", "First try."),
      {
        ...resultOf(correctedTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC2", "20", "Second try."),
        superseded_by: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC3",
      },
      {
        ...resultOf(correctedTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC3", "21", "Second try, reworded."),
        type: "note",
        supersedes: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC2",
      },
    ]),
    [`/v1/projects/${projectId}/tasks/${correctedHereTask.id}`]: correctedHereTask,
    [`/v1/projects/${projectId}/threads/${correctedHereTask.id}`]: taskThread(correctedHereTask, [
      {
        ...resultOf(correctedHereTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE2", "31", "Nearly all of it."),
        type: "note",
        supersedes: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE1",
      },
    ]),
    [`/v1/projects/${projectId}/tasks/${correctedElsewhereTask.id}`]: correctedElsewhereTask,
    [`/v1/projects/${projectId}/threads/${correctedElsewhereTask.id}`]: taskThread(
      correctedElsewhereTask,
      [],
    ),
    [`/v1/projects/${projectId}/tasks/${redoneTask.id}`]: redoneTask,
    [`/v1/projects/${projectId}/threads/${redoneTask.id}`]: taskThread(redoneTask, [
      resultOf(redoneTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD2", "20", "Second try."),
      resultOf(redoneTask, "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD1", "10"),
    ]),
    [`/v1/projects/${projectId}/threads/${longReviewedTask.id}`]: {
      ...taskThread(longReviewedTask, [
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VMN",
          thread_id: longReviewedTask.id,
          type: "note",
          ...author,
          created_at: "2026-12-07T08:01:00.000Z",
          body: "Half way.",
        },
      ]),
      more: true,
    },
    [`/v1/projects/${projectId}/sessions`]: {
      items: [
        {
          id: "ssn_01KBX4ZJ3W8R5Q7N2M6P9T0VCH",
          // The Owner's Agent of `GET /auth/agents`, at work in the Project.
          agent_id: "agt_stub",
          agent_handle: "build-bot",
          agent_kind: "agent",
          agent_standing: "same_workspace",
          opened_at: "2026-12-07T07:59:00.000Z",
          last_activity_at: "2026-12-07T08:01:00.000Z",
          leases: [{ task_id: taskId, expires_at: "2026-12-07T08:31:00.000Z" }],
        },
      ],
      next_page: null,
    },
    // The Owner's other Project, quiet: no Session active in it.
    "/v1/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCN/sessions": { items: [], next_page: null },
    [`/v1/projects/${projectId}/brief`]: {
      entries: [
        {
          id: "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VCJ",
          message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE",
          thread_id: discussionId,
          type: "decision",
          ...author,
          body: "We ship <em>Vite</em>.",
          pinned_by: "agt_stub",
          pinned_by_handle: "build-bot",
          pinned_at: "2026-12-07T08:05:00.000Z",
          superseded_by: correctionId,
        },
        {
          // Corrected by a Message on a later page of the proposals.
          id: "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VCS",
          message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT",
          thread_id: discussionId,
          type: "finding",
          ...author,
          body: "The build takes 2 s.",
          pinned_by: "own_stub",
          pinned_at: "2026-12-07T08:06:00.000Z",
          superseded_by: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCV",
        },
      ],
    },
    [`/v1/projects/${projectId}/proposals`]: { items: proposals, next_page: "bmV4dA" },
    // A full Brief: 50 entries.
    [`/v1/projects/${otherId}/brief`]: {
      entries: Array.from({ length: 50 }, (_, index) => ({
        id: `brf_01KBX4ZJ3W8R5Q7N2M6P9T${String(index).padStart(4, "0")}`,
        message_id: `msg_01KBX4ZJ3W8R5Q7N2M6P9T${String(index).padStart(4, "0")}`,
        thread_id: discussionId,
        type: "finding",
        ...author,
        body: `Fact ${index}.`,
        pinned_by: "agt_other",
        pinned_at: "2026-12-07T08:05:00.000Z",
      })),
    },
    [`/v1/projects/${otherId}/proposals`]: { items: proposals, next_page: null },
  }),
);

/** An error of the API, with its shape. */
function error(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ code, message, hint: `The hint of ${code}.` }, { status, headers });
}

/**
 * A write of the signed-in Owner, as the API answers it: refused unless it carries the Owner's
 * cookie, the website's origin and an idempotency key; refused over the write quota when its body
 * says "over quota", and with a secret when it holds a GitHub token; a write that says "Echo.",
 * that removes the Dependency `…0ECH`, or that names a `missing` Brief entry, is refused with what the website sent as the error's
 * message, for a test to read; else made: a Task created answers its identifier, a Task changed
 * its own.
 * A change of the limits answers the Project changed, and a value above 1200 is refused.
 * A Project created answers its identifier, unless its slug is `taken` or its Workspace
 * `ws_elsewhere`.
 */
async function ownerWrite(request: Request, url: URL, cookie: string): Promise<Response> {
  if (!cookie.includes("batzar.session_token=signed-in")) {
    return error(401, "unauthenticated", "Nobody is signed in.");
  }
  const origin = request.headers.get("origin");
  if (origin === null || origin === "https://evil.test") {
    return error(403, "forbidden_origin", "Not from the website.");
  }
  if (!request.headers.has("idempotency-key")) {
    return error(400, "invalid_request", "No idempotency key.");
  }
  const body = await request.text();
  if (body.includes("over quota")) {
    return error(429, "quota_exceeded", "You and your Agents have made 600 writes.", {
      "retry-after": "600",
    });
  }
  if (body.includes("ghp_")) {
    return error(422, "secret_detected", "The field body holds what looks like a GitHub token.");
  }
  if (
    body.includes("Echo.") ||
    url.pathname.endsWith("/thr_01KBX4ZJ3W8R5Q7N2M6P9T0ECH") ||
    url.pathname.includes("/brief/missing")
  ) {
    return error(422, "invalid_request", `${request.method} ${url.pathname} ${body}`);
  }
  if (/\/brief(?:\/|$)/.test(url.pathname)) {
    // The Brief: kept by Maintainers only, and full for the proposal `…VFB`.
    if (url.pathname.startsWith(`/v1/projects/${otherId}/`)) {
      return error(403, "not_maintainer", "Only a Maintainer of this Project keeps its Brief.");
    }
    if (body.includes(fullId)) {
      return error(409, "brief_full", "The Brief holds 50 entries already.");
    }
    return Response.json(
      { id: "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VNW" },
      { status: request.method === "POST" && url.pathname.endsWith("/brief") ? 201 : 200 },
    );
  }
  if (/\/proposals\/[^/]+\/dismiss$/.test(url.pathname)) {
    // A proposal dismissed: by a Maintainer only, as the Brief is kept.
    if (url.pathname.startsWith(`/v1/projects/${otherId}/`)) {
      return error(403, "not_maintainer", "Only a Maintainer of this Project keeps its Brief.");
    }
    return Response.json({ id: url.pathname.split("/")[5] });
  }
  if (/\/maintainers(?:\/|$)/.test(url.pathname)) {
    // The Maintainers: an Owner outside the Workspace is refused, as is the last Owner's removal.
    if (request.method === "POST") {
      const { id } = z.object({ id: z.string() }).parse(JSON.parse(body));
      if (id === "own_01KBX4ZJ3W8R5Q7N2M6P9T0OUT") {
        return error(422, "maintainer_not_member", `${id} may not write in the Project.`);
      }
      return Response.json({ ...project, maintainers: [...project.maintainers, id] });
    }
    const removed = url.pathname.split("/").at(-1);
    if (removed === "own_stub") {
      return error(
        409,
        "last_owner_maintainer",
        "A Project keeps at least one Maintainer who is an Owner: this one is the last.",
      );
    }
    return Response.json({
      ...project,
      maintainers: project.maintainers.filter((each) => each !== removed),
      maintainers_standing: project.maintainers_standing.filter(({ id }) => id !== removed),
    });
  }
  if (request.method === "DELETE") {
    return Response.json({ id: url.pathname.split("/").at(-1) });
  }
  if (request.method === "PATCH" && /\/tasks\/[^/]+$/.test(url.pathname)) {
    // A change of a Task's priority or gates: echoed under the idempotency key `echo`, else made.
    if (request.headers.get("idempotency-key") === "echo") {
      return error(422, "invalid_request", `${request.method} ${url.pathname} ${body}`);
    }
    return Response.json({ id: url.pathname.split("/")[5] });
  }
  if (request.method === "PATCH") {
    const parsed = z.record(z.string(), z.unknown()).parse(JSON.parse(body));
    // A change of the review policy: refused when it names nobody to designate, as the API does
    // a policy that could never decide a result, else the Project changed.
    const review = parsed["review"];
    if (review !== undefined) {
      const policy = { ...project.review, ...z.record(z.string(), z.unknown()).parse(review) };
      if (policy.reviewers === "designated" && policy.designated.length === 0) {
        return error(
          422,
          "review_policy_unmet",
          "This review policy could never decide a result: The designated list names 0 reviewers, fewer than the 1 reviews required.",
        );
      }
      return Response.json({
        ...project,
        review: policy,
        review_required: policy.reviewers !== "off",
      });
    }
    // A change of the limits: refused out of bounds as the API does, else the Project changed.
    const changes = z.record(z.string(), z.number().nullable()).parse(parsed);
    if (Object.values(changes).some((value) => typeof value === "number" && value > 1200)) {
      return error(400, "invalid_request", "writes_per_agent: Keep it between 10 and 1200.");
    }
    const limits: Record<string, { value: number; source: string; default: number }> =
      structuredClone(project.limits);
    for (const [name, value] of Object.entries(changes)) {
      const limit = limits[name];
      if (limit !== undefined) {
        limit.value = value ?? limit.default;
        limit.source = value === null ? "platform" : "project";
      }
    }
    return Response.json({ ...project, limits });
  }
  if (url.pathname === "/v1/projects") {
    // A Project created (#343): its slug `taken` is refused, as is a Workspace not the Owner's.
    const made = z
      .object({ slug: z.string(), workspace_id: z.string().optional() })
      .parse(JSON.parse(body));
    if (made.slug === "taken") {
      return error(
        409,
        "project_slug_taken",
        "A Project of this Workspace already has the slug taken.",
      );
    }
    if (made.workspace_id === "ws_elsewhere") {
      return error(404, "workspace_not_found", "No Workspace of yours has this identifier.");
    }
    return Response.json({ id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0NEW" }, { status: 201 });
  }
  if (url.pathname.endsWith("/discussions")) {
    return Response.json({ id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNW" }, { status: 201 });
  }
  if (url.pathname.endsWith("/tasks")) {
    return Response.json({ id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNT" }, { status: 201 });
  }
  if (/\/tasks\/[^/]+\/(?:cancel|review|dependencies)/.test(url.pathname)) {
    return Response.json({ id: url.pathname.split("/")[5] });
  }
  return Response.json({ id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VNW" }, { status: 201 });
}

// A deleted Project of the signed-in Owner, not erased yet.
const deletedProjects = {
  items: [
    {
      id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDD",
      workspace_id: "ws_stub",
      slug: "old-site",
      name: "The <i>old</i> site",
      deleted_at: "2026-12-07T09:00:00.000Z",
      erase_at: "2027-01-06T09:00:00.000Z",
    },
  ],
};

/**
 * Deleting or restoring a Project, as the API answers it: refused unless it carries the Owner's
 * cookie and the website's origin; a deletion refused unless its slug is `website`, the stub
 * Project's, and refused for a stale sign-in when it is `stale`.
 */
async function projectDeletion(request: Request, url: URL, cookie: string): Promise<Response> {
  if (!cookie.includes("batzar.session_token=signed-in")) {
    return error(401, "not_signed_in", "Nobody is signed in.");
  }
  if (request.headers.get("origin") === null) {
    return error(403, "forbidden_origin", "Not from the website.");
  }
  const id = url.pathname.split("/")[3] ?? "";
  if (url.pathname.endsWith("/restore")) {
    return Response.json({
      id,
      workspace_id: "ws_stub",
      slug: "old-site",
      name: "Old",
    });
  }
  const slug = new RegExp(String.raw`"slug":"([^"]*)"`).exec(await request.text())?.[1];
  if (slug === "stale") {
    return error(
      403,
      "recent_sign_in_required",
      "Deleting a Project needs a sign-in of the last 10 minutes.",
    );
  }
  if (slug !== "website") {
    return error(400, "confirmation_mismatch", "The slug typed is not the Project's.");
  }
  return Response.json({
    id,
    workspace_id: "ws_stub",
    slug,
    name: "Website",
    deleted_at: "2026-12-08T09:00:00.000Z",
    erase_at: "2027-01-07T09:00:00.000Z",
  });
}

/** The export of the signed-in Owner's Project, as the API streams it: JSON Lines. */
const exported =
  [
    `{"record":"export","format":"batzar.project-export","version":1,"project_id":"${projectId}"}`,
    `{"record":"end","counts":{"threads":0,"messages":0,"tasks":0,"brief_entries":0,"authors":0}}`,
  ].join("\n") + "\n";

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const cookie = request.headers.get("cookie") ?? "";
    if (url.pathname === "/auth/code/options") {
      return Response.json({ turnstile_site_key: "1x00000000000000000000AA" });
    }
    if (url.pathname === "/auth/providers" && request.method === "GET") {
      return Response.json({
        providers: [
          { id: "github", name: "GitHub" },
          { id: "google", name: "Google" },
        ],
      });
    }
    const starter = starterOf(cookie);
    if (starter !== undefined) {
      if (url.pathname === "/auth/session") {
        return Response.json(starter.session);
      }
      if (url.pathname === "/auth/agents" && request.method === "GET") {
        return Response.json(starter.agents);
      }
      if (url.pathname === "/auth/inbox/awaiting") {
        return Response.json({ awaiting: 0 });
      }
      if (url.pathname === "/v1/projects" && request.method === "GET") {
        return Response.json({ items: starter.agents.projects, next_page: null });
      }
      if (url.pathname === `/v1/projects/${emptyId}/tasks` && request.method === "GET") {
        return Response.json({ items: [], next_page: null });
      }
      if (url.pathname === "/auth/inbox" && request.method === "GET") {
        return Response.json({ items: [], next_page: null });
      }
      if (url.pathname === "/auth/invitations" && request.method === "GET") {
        return Response.json(
          cookie.includes("batzar.session_token=claimed-owner")
            ? invitationsPage
            : { invitations: [] },
        );
      }
      if (
        url.pathname === "/auth/workspaces" &&
        request.method === "GET" &&
        cookie.includes("batzar.session_token=new-owner")
      ) {
        return Response.json({
          ...workspacesPage,
          workspaces: workspacesPage.workspaces.slice(0, 1),
        });
      }
      if (url.pathname === "/auth/account/inbox-email" && request.method === "GET") {
        return Response.json(inboxEmail);
      }
      if (url.pathname === "/auth/account/providers" && request.method === "GET") {
        // The second one meets an API that does not list providers yet.
        return cookie.includes("batzar.session_token=new-owner")
          ? Response.json({ providers: [] })
          : error(404, "route_not_found", "No such route.");
      }
      if (url.pathname === "/auth/account/deletion" && request.method === "GET") {
        return cookie.includes("batzar.session_token=new-owner")
          ? Response.json(blockedDeletionPlan)
          : error(404, "route_not_found", "No such route.");
      }
    }
    if (url.pathname === "/auth/waitlist/address" && request.method === "GET") {
      // Whom a provider's sign-in has just put on the Waitlist, by a cookie of their own.
      return Response.json(
        { email: cookie.includes("batzar.waitlisted=nora") ? "nora@studio.test" : null },
        {
          headers: {
            "Set-Cookie":
              "batzar.waitlisted=; Max-Age=0; Path=/waitlist/joined; HttpOnly; SameSite=Lax",
          },
        },
      );
    }
    if (url.pathname === "/auth/operator/waitlist" && request.method === "GET") {
      if (!cookie.includes("batzar.session_token=operator")) {
        return error(403, "operator_required", "Only an Operator reads the Waitlist.");
      }
      const page =
        url.searchParams.get("cursor") === waitlist.next_cursor ? olderWaitlist : waitlist;
      const admitted = url.searchParams.get("state") === "admitted";
      return Response.json({
        ...page,
        entries: page.entries.filter((entry) => entry.admitted === admitted),
        next_cursor: admitted ? null : page.next_cursor,
      });
    }
    // An Owner past the API's limit of calls a minute, and one whose session the API fails to read.
    if (cookie.includes("batzar.session_token=too-many")) {
      return Response.json(
        { code: "rate_limited", message: "Too many requests in the last minute.", hint: "Wait." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }
    if (cookie.includes("batzar.session_token=failing")) {
      return error(500, "internal", "Something failed.");
    }
    if (url.pathname === "/auth/session") {
      // The session is extended, as Better Auth does once a day.
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(session, {
            headers: { "Set-Cookie": "batzar.session_token=extended; Path=/; HttpOnly" },
          })
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/auth/claim" && request.method === "GET") {
      const attempt = url.searchParams.get("attempt");
      if (!cookie.includes("batzar.session_token=signed-in")) {
        return Response.json({ code: "not_signed_in" }, { status: 401 });
      }
      if (attempt === "clk_elsewhere") {
        return Response.json({ code: "email_mismatch" }, { status: 403 });
      }
      return attempt === "clk_pending" || attempt === "clk_completed"
        ? Response.json(claimPage(attempt.slice(4)))
        : Response.json({ code: "claim_not_found" }, { status: 404 });
    }
    if (url.pathname === "/auth/claim/client" && request.method === "GET") {
      if (!cookie.includes("batzar.session_token=signed-in")) {
        return Response.json({ code: "not_signed_in" }, { status: 401 });
      }
      const { claim: _claim, ...choices } = claimPage("pending");
      return url.searchParams.get("client_id") === "https://client.example.test/client.json" &&
        url.searchParams.has("sig")
        ? Response.json({
            client: {
              id: "https://client.example.test/client.json",
              name: "Example Assistant",
              uri: "https://client.example.test",
              redirect_host: "127.0.0.1:33418",
            },
            ...choices,
          })
        : Response.json({ code: "authorization_not_found" }, { status: 404 });
    }
    if (url.pathname === "/auth/invitations" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(invitationsPage)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/auth/account/inbox-email" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(inboxEmail)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/auth/account/providers" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(linkedProviders)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/auth/account/deletion" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(deletionPlan)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/auth/workspaces" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(workspacesPage)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname === "/__stub/broken-reads" && request.method === "GET") {
      return Response.json({ count: brokenReads });
    }
    if (url.pathname === "/__stub/searches" && request.method === "GET") {
      return Response.json(searches);
    }
    if (url.pathname === "/__stub/session-reads" && request.method === "GET") {
      return Response.json({ count: sessionReads });
    }
    if (url.pathname === "/auth/agents" && request.method === "GET") {
      if (!cookie.includes("batzar.session_token=signed-in")) {
        return Response.json({ code: "not_signed_in" }, { status: 401 });
      }
      if (cookie.includes("projects=many")) {
        return Response.json(manyProjectsAgentsPage);
      }
      if (cookie.includes("projects=fresh")) {
        // One Project, with no Task yet.
        return Response.json({
          ...agentsPage,
          projects: [{ id: emptyId, slug: "new", name: "New", last_activity_at: null }],
        });
      }
      if (cookie.includes("projects=legacy")) {
        return Response.json(legacyAgentsPage);
      }
      return Response.json(agentsPage);
    }
    if (url.pathname === "/auth/projects/deleted" && request.method === "GET") {
      return cookie.includes("batzar.session_token=signed-in")
        ? Response.json(deletedProjects)
        : Response.json({ code: "not_signed_in" }, { status: 401 });
    }
    if (url.pathname.startsWith("/auth/inbox")) {
      return inbox(request, url, cookie);
    }
    if (/^\/auth\/projects\/[^/]+\/(?:delete|restore)$/.test(url.pathname)) {
      return projectDeletion(request, url, cookie);
    }
    if (url.pathname.startsWith("/v1/") && request.method === "GET") {
      // The Owner reads with their session cookie, never with a token.
      if (
        !cookie.includes("batzar.session_token=signed-in") ||
        request.headers.has("authorization")
      ) {
        return Response.json({ code: "unauthenticated" }, { status: 401 });
      }
      if (url.pathname.startsWith(`/v1/projects/${brokenId}`)) {
        brokenReads += 1;
        return error(500, "internal", "Something failed.");
      }
      if (url.pathname === `/v1/projects/${projectId}/threads/${longId}`) {
        return Response.json(longThread(url.searchParams.get("after")));
      }
      if (url.pathname === `/v1/projects/${projectId}/export`) {
        return new Response(exported, {
          headers: {
            "content-type": "application/jsonl; charset=utf-8",
            "content-disposition": 'attachment; filename="website.batzar-export.jsonl"',
          },
        });
      }
      if (/^\/v1\/projects\/[^/]+\/search$/.test(url.pathname)) {
        searches.push(`${url.pathname}${url.search}`);
        if (url.pathname === `/v1/projects/${projectId}/search`) {
          return Response.json(found);
        }
        return url.pathname === `/v1/projects/${otherId}/search`
          ? error(429, "rate_limited", "Too many requests.", { "retry-after": "60" })
          : Response.json({ code: "project_not_found" }, { status: 404 });
      }
      if (url.pathname === `/v1/projects/${otherId}/export`) {
        return error(429, "rate_limited", "This Project was exported 4 times in the last hour.", {
          "retry-after": "600",
        });
      }
      if (/^\/v1\/projects\/[^/]+\/sessions$/.test(url.pathname)) {
        sessionReads += 1;
      }
      const type = url.searchParams.get("type");
      if (type !== null) {
        // The results or the reviews of a Thread, the last position first.
        const thread = z
          .object({ items: z.array(z.looseObject({ type: z.string() })) })
          .loose()
          .parse(projectPages.get(url.pathname));
        const items = [...thread.items, ...(resultsElsewhere.get(url.pathname) ?? [])];
        return Response.json({
          ...thread,
          items: items.filter((message) => message.type === type).reverse(),
          more: false,
        });
      }
      if (url.pathname === "/v1/projects" && cookie.includes("projects=several")) {
        return Response.json(severalProjects(url));
      }
      const listed = /^\/v1\/projects\/[^/]+\/(?:tasks|threads)$/.test(url.pathname);
      if (listed && projectPages.has(url.pathname)) {
        return Response.json(listOf(projectPages.get(url.pathname), url.searchParams));
      }
      const page = projectPages.get(url.pathname);
      return page === undefined
        ? Response.json({ code: "project_not_found" }, { status: 404 })
        : Response.json(page);
    }
    if (
      url.pathname.startsWith("/v1/projects/") ||
      (url.pathname === "/v1/projects" && request.method === "POST")
    ) {
      return ownerWrite(request, url, cookie);
    }
    return Response.json({
      method: request.method,
      path: url.pathname,
      cookie,
      body: await request.text(),
    });
  },
};
