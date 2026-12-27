/** What an avatar is made of. `components/avatar/Avatar.tsx` draws each choice. */
export const TRAITS = {
  face_shape: { name: "Face shape", options: ["round", "oval", "square", "heart"] },
  skin_tone: { name: "Skin tone", options: ["light", "fair", "tan", "olive", "brown", "deep"] },
  hair_style: { name: "Hair style", options: ["short", "long", "curly", "bun", "ponytail", "buzz", "bald"] },
  hair_colour: { name: "Hair colour", options: ["black", "brown", "auburn", "blonde", "grey", "purple", "blue", "pink"] },
  eyes: { name: "Eyes", options: ["round", "almond", "happy", "sleepy"] },
  mouth: { name: "Mouth", options: ["smile", "grin", "neutral", "surprised"] },
  glasses: { name: "Glasses", options: ["none", "round", "square", "cat-eye"] },
  headwear: { name: "Headwear", options: ["none", "beanie", "cap", "headscarf"] },
  accessory: { name: "Accessory", options: ["none", "earrings", "scarf", "book-pin"] },
  clothing_colour: { name: "Clothing colour", options: ["lavender", "purple", "teal", "coral", "mustard", "navy"] },
  background_colour: { name: "Background", options: ["lilac", "mint", "peach", "sky", "sand", "cloud"] },
} as const;

export type Trait = keyof typeof TRAITS;
export type Traits = { [T in Trait]: (typeof TRAITS)[T]["options"][number] };
export const TRAIT_KEYS = Object.keys(TRAITS) as Trait[];

export const DEFAULT_TRAITS: Traits = {
  face_shape: "oval", skin_tone: "tan", hair_style: "short", hair_colour: "brown", eyes: "happy", mouth: "smile",
  glasses: "none", headwear: "none", accessory: "none", clothing_colour: "lavender", background_colour: "lilac",
};

/** Keeps only choices we can draw, and fills the rest from `base`. */
export function toTraits(raw: unknown, base: Traits = DEFAULT_TRAITS): Traits {
  const given = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(TRAIT_KEYS.map((trait) => {
    const options: readonly unknown[] = TRAITS[trait].options;
    return [trait, Object.hasOwn(given, trait) && options.includes(given[trait]) ? given[trait] : base[trait]];
  })) as Traits;
}
