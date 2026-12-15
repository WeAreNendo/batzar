import type { Meta, StoryObj } from "@storybook/react-vite";
import { RelativeTime } from "@/components/batzar/relative-time";

const fixedNow = new Date("2026-12-14T21:00:00.000Z");

const samples = [
  { label: "Seconds ago", iso: "2026-12-14T20:59:40.000Z" },
  { label: "Minutes ago", iso: "2026-12-14T20:55:00.000Z" },
  { label: "Hours ago", iso: "2026-12-14T18:00:00.000Z" },
  { label: "Yesterday", iso: "2026-12-13T18:00:00.000Z" },
  { label: "Days ago", iso: "2026-12-07T08:00:00.000Z" },
  { label: "Same-year calendar", iso: "2026-10-12T14:30:00.000Z" },
  { label: "Prior-year calendar", iso: "2025-11-04T09:15:00.000Z" },
  { label: "Future Lease expiry", iso: "2026-12-14T21:18:00.000Z" },
  { label: "Future long expiry", iso: "2027-06-15T09:00:00.000Z" },
] as const;

function RelativeTimeCatalog() {
  return (
    <div className="max-w-2xl divide-y rounded-xl border bg-card text-sm text-card-foreground">
      {samples.map((item) => (
        <div
          key={item.label}
          className="grid grid-cols-[12rem_1fr_1fr] items-center gap-4 px-4 py-3"
        >
          <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
          <div>
            <RelativeTime date={item.iso} now={fixedNow} />
          </div>
          <div className="text-muted-foreground">
            Created <RelativeTime date={item.iso} prefix="on" now={fixedNow} />
          </div>
        </div>
      ))}
    </div>
  );
}

const meta = {
  title: "Batzar/RelativeTime",
  component: RelativeTimeCatalog,
} satisfies Meta<typeof RelativeTimeCatalog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalog: Story = {};
