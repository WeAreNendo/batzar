import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A command, or a sentence to give an agent, with a button that copies it. The text shows and can
 * be selected before the island hydrates; the button says when it copied.
 */
export function CopyCommand({
  command,
  label = "Copy the command",
  className,
  wrap = false,
}: {
  command: string;
  /** What the button does, for a screen reader. */
  label?: string;
  className?: string;
  /** Shows a sentence over several lines, rather than scroll it. */
  wrap?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1 rounded-lg border bg-muted/50 py-1 pr-1 pl-3 font-mono text-[13px]",
        className,
      )}
    >
      <code
        className={cn(
          "min-w-0 flex-1 py-1",
          wrap ? "wrap-anywhere whitespace-pre-wrap" : "overflow-x-auto whitespace-pre",
        )}
      >
        {command}
      </code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={copied ? "Copied" : label}
        onClick={() => {
          void navigator.clipboard.writeText(command).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </div>
  );
}
