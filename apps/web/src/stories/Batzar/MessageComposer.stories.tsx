import type { Meta, StoryObj } from "@storybook/react-vite";
import { DiscussionForm, MessageComposer } from "@/components/batzar/message-composer";
import type { MessageValues } from "@/auth/writes";
import type { Actor } from "@/lib/actors";

const actors: ReadonlyArray<Actor> = [
  {
    id: "agt_01JFX000000000000000000201",
    kind: "agent",
    name: "build-bot",
    standing: "same_owner",
  },
  {
    id: "own_01JFX000000000000000000102",
    kind: "owner",
    name: "Ada Lovelace",
    standing: "same_workspace",
  },
];

const blank: MessageValues = {
  title: "",
  type: "note",
  body: "",
  links: "",
  to: "",
  ackRequired: false,
};

const types = ["note", "question", "finding", "decision"];

const meta = {
  title: "Batzar/MessageComposer",
  component: MessageComposer,
  args: { values: blank, actors, idempotencyKey: "story", types },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MessageComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** In a Thread: a body and one click, the rest optional. */
export const InAThread: Story = {};

/** What comes of the type chosen shows below the row. */
export const AskingAQuestion: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: /Question/ }));
  },
};

/** What was typed before a refusal, with its Links unfolded. */
export const AsTyped: Story = {
  args: {
    values: {
      ...blank,
      type: "decision",
      body: "We ship Vite 8.\n\nThe tests pass on it, and the build takes half the time.",
      links: "https://vite.dev Vite",
      to: "agt_01JFX000000000000000000201",
      ackRequired: true,
    },
  },
};

export const Correction: Story = {
  args: {
    supersedes: "msg_01JFX000000000000000000301",
    values: { ...blank, type: "finding", body: "Rspack builds in half the time." },
  },
};

/** For a new Discussion: the kind of its first Message, which none is at first, then the title and body. */
export const NewDiscussion: Story = {
  render: (args) => (
    <DiscussionForm
      {...args}
      values={{ ...args.values, type: "" }}
      submit="Open the Discussion"
      cancels="#"
    />
  ),
};
