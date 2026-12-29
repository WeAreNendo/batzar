import { useRef, useState } from "react";
import { call } from "../auth/client.ts";
import type { InboxEmailSettings } from "../auth/account.ts";
import { RefusedReason, SavedSign } from "@/components/batzar/saved-sign";
import type { SaveStatus } from "@/components/batzar/saved-sign";
import { SettingsSection } from "@/components/batzar/settings-section";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** A delay in minutes, as the page names it. */
function delayName(minutes: number): string {
  if (minutes % 60 !== 0) {
    return `${String(minutes)} minutes`;
  }
  const hours = minutes / 60;
  return hours === 1 ? "1 hour" : hours === 24 ? "1 day" : `${String(hours)} hours`;
}

/**
 * The Owner's Inbox email (#103): whether they are emailed when items await them in their Inbox,
 * and how long after the first one. A choice is saved as it is made, one after the other, so that
 * the last one is in force; one refused gives way to the one that still is.
 */
export function InboxEmail({ settings }: { settings: InboxEmailSettings }) {
  const inForce = settings.enabled ? String(settings.delay_minutes) : "off";
  const [picked, setPicked] = useState(inForce);
  const [status, setStatus] = useState<SaveStatus>();
  const wanted = useRef(inForce);
  const saved = useRef({ choice: inForce, delay: settings.delay_minutes });
  const saving = useRef(false);

  async function save(): Promise<void> {
    if (saving.current) {
      return;
    }
    saving.current = true;
    while (wanted.current !== saved.current.choice) {
      const choice = wanted.current;
      // Turned off, it keeps the delay it had.
      const delay = choice === "off" ? saved.current.delay : Number(choice);
      setStatus({ state: "saving" });
      const answer = await call("/auth/account/inbox-email", {
        enabled: choice !== "off",
        delay_minutes: delay,
      });
      if (answer.ok) {
        saved.current = { choice, delay };
        setStatus({ state: "saved" });
      } else if (wanted.current === choice) {
        wanted.current = saved.current.choice;
        setPicked(saved.current.choice);
        setStatus({ state: "refused", reason: answer.message });
      }
    }
    // Picked again what was in force while another choice was being refused: nothing is left to say.
    setStatus((last) => (last?.state === "saving" ? undefined : last));
    saving.current = false;
  }

  const choices = [
    ...settings.delays.map((delay) => ({
      value: String(delay),
      label: `${delayName(delay)} after the first item`,
    })),
    { value: "off", label: "Never" },
  ];

  return (
    <div data-island="inbox-email">
      <SettingsSection
        id="inbox-email"
        title="Email"
        description={
          <p>
            An email says how many items await you in your <a href="/inbox">Inbox</a>, and in which
            Projects.
          </p>
        }
      >
        <Field>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <FieldLabel htmlFor="inbox-email-delay">Email me when something awaits me</FieldLabel>
            <SavedSign status={status} />
          </div>
          <Select<string>
            name="delay"
            value={picked}
            onValueChange={(choice) => {
              if (choice !== null) {
                wanted.current = choice;
                setPicked(choice);
                void save();
              }
            }}
            items={choices}
          >
            <SelectTrigger
              id="inbox-email-delay"
              aria-describedby="inbox-email-note"
              className="max-w-90"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {choices.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <RefusedReason status={status} />
          <FieldDescription id="inbox-email-note">
            At most once a day, and never with what was written.
          </FieldDescription>
        </Field>
      </SettingsSection>
    </div>
  );
}
