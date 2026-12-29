import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A command, or a sentence to give an agent, with a button that copies it. The text shows and can
 * be selected before the island hydrates; the button says when it copied. A sentence shows over
 * several lines, with a button that says "Copy", or `copy`, under it.
 */
export function CopyCommand({
  command,
  label = "Copy the command",
  className,
  wrap = false,
  copy = "Copy",
}: {
  command: string;
  /** What the button does, for a screen reader. */
  label?: string;
  className?: string;
  /** Shows a sentence over several lines, rather than scroll it. */
  wrap?: boolean;
  /** What the button of a sentence shows. */
  copy?: string;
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
        "flex min-w-0 rounded-lg border bg-muted/50 font-mono text-[13px]",
        wrap ? "flex-col items-start gap-3 p-3.5" : "items-center gap-1 py-1 pr-1 pl-3",
        className,
      )}
    >
      <code
        className={cn(
          "min-w-0",
          wrap
            ? "leading-relaxed wrap-anywhere whitespace-pre-wrap"
            : "flex-1 overflow-x-auto py-1 whitespace-pre",
        )}
      >
        {command}
      </code>
      <Button
        variant={wrap ? "default" : "ghost"}
        size={wrap ? "default" : "icon-sm"}
        className={cn(wrap && "font-sans")}
        aria-label={copied ? "Copied" : label}
        onClick={() => {
          void navigator.clipboard.writeText(command).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {wrap ? (
          copied ? (
            "Copied"
          ) : (
            copy
          )
        ) : copied ? (
          <CheckIcon className="text-success" />
        ) : (
          <CopyIcon />
        )}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </div>
  );
}
