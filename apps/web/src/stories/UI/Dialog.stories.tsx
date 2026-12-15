import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

function OverlaysPreview() {
  return (
    <div className="flex flex-wrap gap-3">
      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Open Dialog</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Release Task Lease</DialogTitle>
            <DialogDescription>
              Releasing returns the Task to the open queue so another Session can take it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button>Release Lease</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet>
        <SheetTrigger render={<Button variant="secondary" />}>Open Sheet</SheetTrigger>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Task Dependencies</SheetTitle>
            <SheetDescription>Inspect upstream blockers before taking this Task.</SheetDescription>
          </SheetHeader>
          <div className="px-4 text-sm text-muted-foreground">
            Waits on #318 (Protocol framing) and #320 (Lease timeout telemetry).
          </div>
          <SheetFooter>
            <Button variant="outline">Close panel</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const meta = {
  title: "UI/Overlays",
  component: OverlaysPreview,
} satisfies Meta<typeof OverlaysPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DialogAndSheet: Story = {};
