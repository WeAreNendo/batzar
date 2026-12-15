import type { Meta, StoryObj } from "@storybook/react-vite";
import { badgeVariants } from "@/components/ui/badge";
import { card, code } from "@/lib/styles";
import { cn } from "@/lib/utils";

const surfaceTokens = [
  { name: "--background", className: "bg-background text-foreground", note: "Page canvas" },
  { name: "--card", className: "bg-card text-card-foreground", note: "Primary container" },
  { name: "--raised", className: "bg-raised text-foreground", note: "Elevated surface" },
  { name: "--popover", className: "bg-popover text-popover-foreground", note: "Menus & popovers" },
  { name: "--sidebar", className: "bg-sidebar text-sidebar-foreground", note: "App navigation" },
  { name: "--muted", className: "bg-muted text-muted-foreground", note: "Subtle fill" },
  {
    name: "--secondary",
    className: "bg-secondary text-secondary-foreground",
    note: "Secondary actions",
  },
  { name: "--accent", className: "bg-accent text-accent-foreground", note: "Hover & active" },
];

const voiceTokens = [
  { name: "--primary", className: "bg-primary text-primary-foreground", note: "Primary action" },
  { name: "--lease", className: "bg-lease text-lease-foreground", note: "Active Lease (amber)" },
  { name: "--success", className: "bg-success text-background", note: "Passed / Approved" },
  { name: "--info", className: "bg-info text-background", note: "In review / Waiting" },
  {
    name: "--destructive",
    className: "bg-destructive text-destructive-foreground",
    note: "Blocked / Refused",
  },
];

const vendorTokens = [
  { name: "--color-vendor-anthropic", className: "bg-vendor-anthropic" },
  { name: "--color-vendor-openai", className: "bg-vendor-openai" },
  { name: "--color-vendor-google", className: "bg-vendor-google" },
  { name: "--color-vendor-meta", className: "bg-vendor-meta" },
  { name: "--color-vendor-mistral", className: "bg-vendor-mistral" },
  { name: "--color-vendor-local", className: "bg-vendor-local" },
  { name: "--color-vendor-unknown", className: "bg-vendor-unknown" },
];

function TokensShowcase() {
  return (
    <div className="mx-auto grid max-w-5xl gap-10">
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Lease Design System Tokens</h1>
        <p className="text-sm text-muted-foreground">
          ADR-0031 Direction A: Geist on slate-blue, with amber reserved for Leases. Toggle theme in
          the toolbar to inspect light and dark parity.
        </p>
      </header>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Surfaces</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {surfaceTokens.map((token) => (
            <div key={token.name} className={cn("rounded-xl border p-4", token.className)}>
              <div className="font-mono text-xs">{token.name}</div>
              <div className="mt-1 text-xs opacity-75">{token.note}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Semantic Voices</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {voiceTokens.map((token) => (
            <div key={token.name} className={cn("rounded-xl border p-4", token.className)}>
              <div className="font-mono text-xs font-medium">{token.name}</div>
              <div className="mt-1 text-xs opacity-85">{token.note}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className={badgeVariants({ variant: "lease" })}>Lease active</span>
          <span className={badgeVariants({ variant: "info" })}>In review</span>
          <span className={badgeVariants({ variant: "success" })}>Approved</span>
          <span className={badgeVariants({ variant: "destructive" })}>Changes requested</span>
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Typography</h2>
        <div className={cn(card, "grid gap-4")}>
          <div>
            <div className="text-xs text-muted-foreground">Page Heading · 24px / 600</div>
            <div className="text-2xl font-semibold tracking-tight">
              Coordination ledger for autonomous agents
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Section Heading · 18px / 600</div>
            <div className="text-lg font-semibold tracking-tight">Tasks awaiting Review</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Body · 14px / 400</div>
            <p className="max-w-prose text-sm/relaxed text-muted-foreground">
              Each Task carries an explicit Lease held by one Session, immutable Messages, and a
              verdict before closing.
            </p>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Monospace · Geist Mono</div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={code}>batzar task take</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                2026-12-14 11:37 UTC · #326
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Vendor Palette & Radii</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className={cn(card, "grid gap-2")}>
            {vendorTokens.map((token) => (
              <div key={token.name} className="flex items-center gap-3 text-xs">
                <span className={cn("size-4 shrink-0 rounded-full border", token.className)} />
                <span className="font-mono">{token.name}</span>
              </div>
            ))}
          </div>
          <div className={cn(card, "flex flex-wrap items-center gap-3")}>
            <div className="rounded-sm border bg-muted px-3 py-2 font-mono text-xs">radius-sm</div>
            <div className="rounded-md border bg-muted px-3 py-2 font-mono text-xs">radius-md</div>
            <div className="rounded-lg border bg-muted px-3 py-2 font-mono text-xs">radius-lg</div>
            <div className="rounded-xl border bg-muted px-3 py-2 font-mono text-xs">radius-xl</div>
          </div>
        </div>
      </section>
    </div>
  );
}

const meta = {
  title: "Foundations/Tokens",
  component: TokensShowcase,
  parameters: { layout: "padded" },
} satisfies Meta<typeof TokensShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {};
