import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** What a picker chooses among, known by its identifier. */
interface Choosable {
  readonly id: string;
}

export interface TokenPickerProps<Item extends Choosable> {
  /** The identifier of the text field, which the label of the form names. */
  readonly id: string;
  /** Those it suggests. */
  readonly items: ReadonlyArray<Item>;
  /** Those chosen at first. */
  readonly defaultChosen: ReadonlyArray<Item>;
  /** Those chosen, where the page around it keeps them, as told by `onChosen`. */
  readonly chosen?: ReadonlyArray<Item> | undefined;
  /** What an item is called: its token, and what a screen reader says of it. */
  readonly nameOf: (item: Item) => string;
  /** Whether an item answers to what was typed. */
  readonly answersTo: (item: Item, typed: string) => boolean;
  /** How an item shows in its token and in the list, unless by its name alone. */
  readonly mark?: (item: Item) => ReactNode;
  /** What the list says after an item. */
  readonly detail?: (item: Item) => ReactNode;
  /** The items that a text names whole, typed or pasted, which are chosen at once. */
  readonly namedIn?: (text: string) => ReadonlyArray<Item>;
  /** What the list says when nothing answers to what was typed. */
  readonly nothing: ReactNode;
  /** Why the form does not go with a text typed but not chosen. */
  readonly unchosen: string;
  /** Why the form does not go with nothing chosen, where one is required. */
  readonly missing?: string | undefined;
  /** Takes one item only: another replaces it. */
  readonly single?: boolean;
  /** Whether the API refused what was chosen. */
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly placeholder: string;
  /** Told of those chosen each time they change. */
  readonly onChosen?: ((chosen: ReadonlyArray<Item>) => void) | undefined;
  /** The hidden fields that carry those chosen in the form. */
  readonly fields: (chosen: ReadonlyArray<Item>) => ReactNode;
}

/**
 * Chooses among what the website knows: a combobox that suggests as the Owner types, and keeps the
 * chosen ones as tokens to remove.
 */
export function TokenPicker<Item extends Choosable>({
  id,
  items,
  defaultChosen,
  chosen: kept,
  nameOf,
  answersTo,
  mark = (item) => <span className="min-w-0 pl-0.5 wrap-anywhere">{nameOf(item)}</span>,
  detail,
  namedIn,
  nothing,
  unchosen,
  missing,
  single = false,
  invalid = false,
  describedBy,
  placeholder,
  onChosen,
  fields,
}: TokenPickerProps<Item>) {
  const [own, setOwn] = useState<ReadonlyArray<Item>>(defaultChosen);
  const chosen = kept ?? own;
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLDivElement>(null);

  // A text typed but not chosen would be lost: the browser says so rather than send the form.
  useEffect(() => {
    input.current?.setCustomValidity(
      typed.trim() !== "" ? unchosen : chosen.length === 0 ? (missing ?? "") : "",
    );
  }, [typed, chosen, unchosen, missing]);

  const choose = (next: Array<Item>) => {
    const taken = single ? next.slice(-1) : next;
    setOwn(taken);
    onChosen?.(taken);
  };
  /** Chooses those that `text` names whole, if any. */
  const chooseIn = (text: string): boolean => {
    const named = namedIn?.(text) ?? [];
    if (named.length === 0) {
      return false;
    }
    choose([...chosen, ...named.filter((each) => !chosen.some((item) => item.id === each.id))]);
    setTyped("");
    return true;
  };

  return (
    <Combobox.Root
      multiple
      autoHighlight
      items={items}
      filter={answersTo}
      itemToStringLabel={nameOf}
      isItemEqualToValue={(one, other) => one.id === other.id}
      value={[...chosen]}
      onValueChange={(next, details) => {
        // Escape closes the list; pressed again, it would drop everything chosen.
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
        // The list also empties the field as it closes: what was typed stays until one is chosen,
        // so that the form does not go without it.
        if (details.reason === "input-change" && !chooseIn(text)) {
          setTyped(text);
        }
      }}
    >
      {fields(chosen)}
      <Combobox.Chips
        ref={anchor}
        data-slot="token-picker"
        className={cn(
          "flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent px-1.5 py-1 transition-colors pointer-coarse:min-h-11 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          invalid &&
            "border-destructive ring-3 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
        )}
      >
        {chosen.map((item) => (
          <Combobox.Chip
            key={item.id}
            title={item.id}
            aria-label={nameOf(item)}
            className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-secondary py-0.5 pr-0.5 pl-1 text-sm text-secondary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {mark(item)}
            <Combobox.ChipRemove
              aria-label={`Remove ${nameOf(item)}`}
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
          aria-required={missing !== undefined || undefined}
          placeholder={chosen.length === 0 ? placeholder : undefined}
          className="h-6 min-w-32 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </Combobox.Chips>
      <Combobox.Portal>
        <Combobox.Positioner anchor={anchor} sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="max-h-[min(var(--available-height),20rem)] w-(--anchor-width) min-w-56 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="text-sm text-muted-foreground not-empty:px-2 not-empty:py-1.5">
              {nothing}
            </Combobox.Empty>
            <Combobox.List>
              {(item: Item) => (
                <Combobox.Item
                  key={item.id}
                  value={item}
                  className="flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground pointer-coarse:min-h-11"
                >
                  {mark(item)}
                  {detail?.(item)}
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
