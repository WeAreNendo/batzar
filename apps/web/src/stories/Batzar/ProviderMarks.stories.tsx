import type { Meta, StoryObj } from "@storybook/react-vite";
import { GitHubMark, GoogleMark } from "@/components/batzar/provider-marks";
import { Button } from "@/components/ui/button";

function ProviderMarksPreview() {
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="outline">
        <GitHubMark />
        Continue with GitHub
      </Button>
      <Button variant="outline">
        <GoogleMark />
        Continue with Google
      </Button>
    </div>
  );
}

const meta = {
  title: "Batzar/ProviderMarks",
  component: ProviderMarksPreview,
} satisfies Meta<typeof ProviderMarksPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
