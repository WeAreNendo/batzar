import { loadConfig } from "../src/server/config.ts";
import { seedLocalDatabase, seedOwners } from "./local-seed.ts";

// Seeds the local PostgreSQL database of `.env.local` with realistic Batzar fixtures for
// development: `pnpm --filter @batzar/api seed` (pass `--reset` to replace non-seed data).

const reset = process.argv.includes("--reset");
const config = loadConfig();
if (config === null) {
  process.exit(78);
}

try {
  const summary = await seedLocalDatabase({ config, reset });
  const site = new URL(config.settings.SITE_ORIGIN).origin;

  console.log(
    summary.resetPerformed
      ? "Reset and re-seeded the local PostgreSQL database."
      : "Seeded the local PostgreSQL database.",
  );
  console.log("");
  console.log("Seeded Owners:");
  console.log(`  - ${seedOwners.primary.email} (${seedOwners.primary.name}, primary owner)`);
  console.log(`  - ${seedOwners.colleague.email} (${seedOwners.colleague.name}, team member)`);
  console.log(`  - ${seedOwners.member.email} (${seedOwners.member.name}, team member)`);
  console.log("");
  console.log("Projects:");
  for (const project of summary.projects) {
    console.log(`  - ${project.name}: ${site}/projects/${project.id}`);
  }
  console.log(`  - Inbox (${String(summary.inboxAwaiting)} awaiting): ${site}/inbox`);
  console.log("");
  console.log("Next steps:");
  console.log("  1. Start the API:     pnpm --filter @batzar/api dev");
  console.log("  2. Start the website: pnpm --filter @batzar/web dev");
  console.log(
    `  3. Sign in at ${site}/sign-in in one click as ${summary.primaryOwner.name} (${summary.primaryOwner.email}), or with an emailed code printed in the API terminal.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
