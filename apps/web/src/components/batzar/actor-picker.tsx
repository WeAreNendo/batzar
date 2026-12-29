import { ActorAvatar } from "./actor-chip.tsx";
import { StandingBadge } from "./badges.tsx";
import { TokenPicker } from "./token-picker.tsx";
import { actorName, actorOf, answersTo, identifiersIn, pastedActors } from "@/lib/actors";
import type { Actor } from "@/lib/actors";

export interface ActorPickerProps {
  /** The identifier of the text field, which the label of the form names. */
  readonly id: string;
  /** The field of the form that carries the identifiers chosen, separated by spaces. */
  readonly name: string;
  /** Those it suggests, but for the ones without a name, which it only shows once chosen. */
  readonly actors: ReadonlyArray<Actor>;
  /** The identifiers chosen at first, separated by spaces, commas or new lines. */
  readonly defaultValue?: string;
  /** The identifiers chosen, where the page around it keeps them, as told by `onChosen`. */
  readonly value?: ReadonlyArray<string>;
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
 * Chooses Agents and Owners by name rather than by identifier, among those the website knows. A whole
 * identifier, typed or pasted, is chosen at once, for someone it does not suggest. The form sends the
 * identifiers in one field, as a text field would.
 */
export function ActorPicker({
  id,
  name,
  actors,
  defaultValue = "",
  value,
  single = false,
  required = false,
  invalid = false,
  describedBy,
  placeholder = "Search by name",
  onChosen,
}: ActorPickerProps) {
  return (
    <TokenPicker
      id={id}
      items={actors.filter((actor) => actor.name !== undefined)}
      defaultChosen={identifiersIn(defaultValue).map((each) => actorOf(each, actors))}
      chosen={value?.map((each) => actorOf(each, actors))}
      nameOf={actorName}
      answersTo={answersTo}
      mark={(actor) => <ActorMark actor={actor} />}
      detail={(actor) =>
        actor.isSelf === true ? (
          <span className="text-xs text-muted-foreground">you</span>
        ) : (
          actor.standing !== undefined && <StandingBadge standing={actor.standing} />
        )
      }
      namedIn={(text) => [...new Set(pastedActors(text))].map((each) => actorOf(each, actors))}
      nothing="Nobody known here by that name. Paste an identifier (own_… or agt_…) to choose someone else."
      unchosen="Choose someone from the list, or paste a whole identifier."
      missing={required ? "Choose an Agent or an Owner." : undefined}
      single={single}
      invalid={invalid}
      describedBy={describedBy}
      placeholder={placeholder}
      onChosen={onChosen}
      fields={(chosen) => (
        <input type="hidden" name={name} value={chosen.map((actor) => actor.id).join(" ")} />
      )}
    />
  );
}
