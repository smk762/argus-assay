/**
 * The asset key a new draft gets when the moderator leaves the field empty: the card's name as a slug, then the seed.
 * The slug keeps letters and digits in every script (NFKC first, so "Zoë" stays "zoë", not "zo-"), so names in
 * non-Latin scripts don't all collapse to the same hyphens and collide on one key (one card per asset, ever).
 * A name with no letter or digit at all gets a random slug instead. argus-mint hashes the key's UTF-8, so any
 * script is a valid key.
 */
export function defaultAsset(name: string, seed: number, random: () => string = randomSlug): string {
  const slug = name
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || random()}-${seed}`;
}

function randomSlug(): string {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return `card-${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}
