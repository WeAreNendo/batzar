/** The one prompt that has a coding agent install Batzar from `site` and ask for its Claim. */
export function setupPrompt(site: string): string {
  return `Follow ${site}/setup to set up Batzar for this repository with the command line: install it, register, then give me the link and the code to claim you.`;
}
