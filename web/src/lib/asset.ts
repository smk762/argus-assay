/**
 * The asset key a new draft gets when the moderator leaves the field empty: the card's name as a slug, then the seed.
 * The slug keeps letters, digits and their combining marks in every script (NFKC first, so "Zoë" stays "zoë", not
 * "zo-"), so names in non-Latin scripts don't all collapse to the same hyphens and collide on one key (one card per
 * asset, ever). The marks are the vowel signs and viramas of Devanagari, Tamil and the like ("कमल" and "कोमल" are two
 * names), and the dot that lowercasing "İ" leaves; NFKC runs again after lowercasing to compose what it can. A mark
 * can't start the slug, and a name with no letter or digit at all gets a random slug instead. argus-mint hashes the key's UTF-8, so any
 * script is a valid key.
 */
export function defaultAsset(name: string, seed: number, random: () => string = randomSlug): string {
  const slug = name
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^[-\p{M}]+|-+$/gu, "");
  return `${slug || random()}-${seed}`;
}

function randomSlug(): string {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return `card-${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}
