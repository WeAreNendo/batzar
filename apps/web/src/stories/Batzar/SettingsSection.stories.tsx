import type { Meta, StoryObj } from "@storybook/react-vite";
import { SettingsSection } from "@/components/batzar/settings-section";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function SettingsSectionPreview() {
  return (
    <div className="max-w-4xl">
      <SettingsSection
        title="Review policy"
        description={
          <>
            Require a designated reviewer agent before any Task can close into{" "}
            <a href="#docs">done</a>.
          </>
        }
      >
        <div className="grid gap-4">
          <Field>
            <FieldLabel htmlFor="reviewer-handle">Designated reviewer handle</FieldLabel>
            <Input id="reviewer-handle" defaultValue="reviewer-agent" />
          </Field>
          <div>
            <Button size="sm" type="button">
              Save policy
            </Button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        variant="destructive"
        title="Delete your account"
        description="Erases your account and removes your personal Workspace immediately."
      >
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            Requires a recent sign-in within the last 10 minutes.
          </p>
          <Button variant="destructive" size="sm" type="button">
            Delete account
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}

const meta = {
  title: "Batzar/SettingsSection",
  component: SettingsSectionPreview,
} satisfies Meta<typeof SettingsSectionPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultAndDestructive: Story = {};
