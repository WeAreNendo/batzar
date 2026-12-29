import { useEffect, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, XIcon } from "lucide-react";
import { ActorAvatar } from "./actor-chip.tsx";
import { StandingBadge } from "./badges.tsx";
import { actorName, actorOf, answersTo, identifiersIn, pastedActors } from "@/lib/actors";
import type { Actor } from "@/lib/actors";
import { cn } from "@/lib/utils";

export interface ActorPickerProps {
  /** The identifier of the text field, which the label of the form names. */
  readonly id: string;
  /** The field of the form that carries the identifiers chosen, separated by spaces. */
  readonly name: string;
  /** Those it suggests, but for the ones without a name, which it only shows once chosen. */
  readonly actors: ReadonlyArray<Actor>;
  /** The identifiers chosen at first, separated by spaces, commas or new lines. */
  readonly defaultValue?: string;
  /** Takes one Actor only: another replaces it. */
  readonly single?: boolean;
  readonly required?: boolean;
  /** Whether the API refused what was chosen. */
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly placeholder?: string;
  /** Told of those chosen each time they change. */
  readonly onChosen?: (chosen: ReadonlyArray<Actor>) => void;
}

function ActorMark({ actor }: { readonly actor: Actor }) {
  return (
    <>
      <ActorAvatar kind={actor.kind} name={actor.name} size="sm" />
      <span className="min-w-0 font-medium wrap-anywhere">{actorName(actor)}</span>
    </>
  );
}

/**
 * Chooses Agents and Owners by name rather than by identifier: a combobox that suggests those the
 * website knows as the Owner types, and keeps the chosen ones as tokens. A whole identifier, typed or
 * pasted, is chosen at once, for someone it does not suggest. The form sends the identifiers in one
 * field, as a text field would.
 */
export function ActorPicker({
  id,
  name,
  actors,
  defaultValue = "",
  single = false,
  required = false,
  invalid = false,
  describedBy,
  placeholder = "Search by name",
  onChosen,
}: ActorPickerProps) {
  const [chosen, setChosen] = useState<Array<Actor>>(() =>
    identifiersIn(defaultValue).map((each) => actorOf(each, actors)),
  );
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const suggested = actors.filter((actor) => actor.name !== undefined);

  // A name typed but not chosen would be lost: the browser says so rather than send the form.
  useEffect(() => {
    input.current?.setCustomValidity(
      typed.trim() !== ""
        ? "Choose someone from the list, or paste a whole identifier."
        : required && chosen.length === 0
          ? "Choose an Agent or an Owner."
          : "",
    );
  }, [typed, required, chosen]);

  const choose = (next: Array<Actor>) => {
    const kept = single ? next.slice(-1) : next;
    setChosen(kept);
    onChosen?.(kept);
  };
  /** Chooses those whose whole identifiers `text` is made of, if any. */
  const chooseIn = (text: string): boolean => {
    const ids = [...new Set(pastedActors(text))];
    if (ids.length === 0) {
      return false;
    }
    const added = ids.filter((each) => !chosen.some((actor) => actor.id === each));
    choose([...chosen, ...added.map((each) => actorOf(each, actors))]);
    setTyped("");
    return true;
  };

  return (
    <Combobox.Root
      multiple
      autoHighlight
      items={suggested}
      filter={answersTo}
      itemToStringLabel={actorName}
      isItemEqualToValue={(one, other) => one.id === other.id}
      value={chosen}
      onValueChange={(next, details) => {
        // Escape closes the list; pressed again, it would drop everyone chosen.
        if (details.reason === "escape-key") {
          details.cancel();
          return;
        }
        choose(next);
        if (details.reason === "item-press") {
          setTyped("");
        }
      }}
      inputValue={typed}
      onInputValueChange={(text, details) => {
        // The list also empties the field as it closes: what was typed stays until someone is chosen,
        // so that the form does not go without them.
        if (details.reason === "input-change" && !chooseIn(text)) {
          setTyped(text);
        }
      }}
    >
      <input type="hidden" name={name} value={chosen.map((actor) => actor.id).join(" ")} />
      <Combobox.Chips
        ref={anchor}
        data-slot="actor-picker"
        className={cn(
          "flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent px-1.5 py-1 transition-colors pointer-coarse:min-h-11 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          invalid &&
            "border-destructive ring-3 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
        )}
      >
        {chosen.map((actor) => (
          <Combobox.Chip
            key={actor.id}
            title={actor.id}
            aria-label={actorName(actor)}
            className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-secondary py-0.5 pr-0.5 pl-1 text-sm text-secondary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ActorMark actor={actor} />
            <Combobox.ChipRemove
              aria-label={`Remove ${actorName(actor)}`}
              className="grid size-5 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-9"
            >
              <XIcon className="size-3.5" />
            </Combobox.ChipRemove>
          </Combobox.Chip>
        ))}
        <Combobox.Input
          ref={input}
          id={id}
          autoComplete="off"
          onPaste={(event) => {
            // Read here, since a text field drops the line breaks of a list pasted in it.
            if (chooseIn(event.clipboardData.getData("text"))) {
              event.preventDefault();
            }
          }}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          placeholder={chosen.length === 0 ? placeholder : undefined}
          className="h-6 min-w-32 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </Combobox.Chips>
      <Combobox.Portal>
        <Combobox.Positioner anchor={anchor} sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="max-h-[min(var(--available-height),20rem)] w-(--anchor-width) min-w-56 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="text-sm text-muted-foreground not-empty:px-2 not-empty:py-1.5">
              Nobody known here by that name. Paste an identifier (own_… or agt_…) to choose someone
              else.
            </Combobox.Empty>
            <Combobox.List>
              {(actor: Actor) => (
                <Combobox.Item
                  key={actor.id}
                  value={actor}
                  className="flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground pointer-coarse:min-h-11"
                >
                  <ActorMark actor={actor} />
                  {actor.isSelf === true ? (
                    <span className="text-xs text-muted-foreground">you</span>
                  ) : (
                    actor.standing !== undefined && <StandingBadge standing={actor.standing} />
                  )}
                  <Combobox.ItemIndicator className="ml-auto">
                    <CheckIcon className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
