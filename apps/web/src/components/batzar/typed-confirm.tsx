import type { ReactNode } from "react";
import { useId, useRef, useState } from "react";
import { BusyButton } from "./busy-button.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface TypedConfirmFieldProps {
  readonly expected: string;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly inputName?: string;
  readonly placeholder?: string;
  readonly submitLabel: string;
  readonly cancelLabel?: string;
  readonly onCancel?: () => void;
  readonly busy?: boolean;
  readonly error?: string;
  readonly onConfirm: (typed: string) => void | Promise<void>;
}

/**
 * High-friction confirmation form requiring the Owner to type an exact slug or address (never
 * pre-filled) before running an irreversible destructive operation.
 */
export function TypedConfirmField({
  expected,
  label,
  hint,
  inputName = "confirm",
  placeholder,
  submitLabel,
  cancelLabel = "Cancel",
  onCancel,
  busy = false,
  error,
  onConfirm,
}: TypedConfirmFieldProps) {
  const [typed, setTyped] = useState("");
  const [localError, setLocalError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const visibleError = error ?? localError;
  const describedBy =
    [hint !== undefined ? hintId : undefined, visibleError !== undefined ? errorId : undefined]
      .filter((part): part is string => part !== undefined)
      .join(" ") || undefined;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    const candidate = typed.trim();
    if (candidate !== expected) {
      setLocalError(`Type "${expected}" exactly to continue.`);
      inputRef.current?.focus();
      return;
    }
    setLocalError(undefined);
    await onConfirm(candidate);
  }

  return (
    <form
      aria-busy={busy || undefined}
      onSubmit={(event) => void handleSubmit(event)}
      className="grid gap-3"
    >
      <div className="grid gap-1.5">
        <Label htmlFor={inputId}>{label}</Label>
        {hint !== undefined && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
        <Input
          ref={inputRef}
          id={inputId}
          name={inputName}
          type="text"
          value={typed}
          placeholder={placeholder ?? expected}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          aria-invalid={visibleError !== undefined || undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            setTyped(event.currentTarget.value);
            if (localError !== undefined) {
              setLocalError(undefined);
            }
          }}
        />
      </div>

      <div
        id={errorId}
        role="alert"
        aria-live="polite"
        className="min-h-4 text-xs text-destructive"
      >
        {visibleError}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel !== undefined && (
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
        <BusyButton type="submit" variant="destructive" busy={busy}>
          {submitLabel}
        </BusyButton>
      </div>
    </form>
  );
}
