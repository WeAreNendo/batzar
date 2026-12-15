import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { TypedConfirmField } from "@/components/batzar/typed-confirm";
import { code } from "@/lib/styles";

function TypedConfirmPreview() {
  const [status, setStatus] = useState<string>();

  return (
    <div className="max-w-md space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5">
      <TypedConfirmField
        expected="ada@batzar.io"
        label={
          <>
            Type <span className={code}>ada@batzar.io</span> to confirm
          </>
        }
        hint="Deletion erases your personal Workspace at once with no 30-day grace window."
        submitLabel="Delete my account for good"
        onCancel={() => setStatus("Cancelled")}
        onConfirm={async (typed) => {
          setStatus(`Confirmed match for ${typed}`);
        }}
      />
      {status !== undefined && (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      )}
    </div>
  );
}

const meta = {
  title: "Batzar/TypedConfirm",
  component: TypedConfirmPreview,
} satisfies Meta<typeof TypedConfirmPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DestructiveGuard: Story = {};
