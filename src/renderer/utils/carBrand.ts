/**
 * Which badge a car gets.
 *
 * The names below are the spellings of the game's own badge files
 * (`Brand=Aston Martin.svg`), which is also how its vehicle list spells a make.
 * A car is matched on, in order of trust:
 *
 * 1. **The game's own `manufacturer`**, when the vehicle list knew the car.
 * 2. **Words in the vehicle name** — for cars the list does not know, which is
 *    mostly custom-team liveries ("Mustang Custom Team 2026").
 * 3. **The class**, where it settles the make by itself: every LMP2 is an Oreca.
 *
 * Nothing matching is `undefined`, never a guess. A wrong badge on a car is a
 * worse error than none, and a team name like "Garage 59" says nothing about the
 * make underneath it.
 */

export const BADGE_BRANDS = [
  'ADESS',
  'Alpine',
  'Aston Martin',
  'BMW',
  'Cadillac',
  'Chevrolet',
  'Corvette',
  'Duqueine',
  'Ferrari',
  'Ford',
  'Genesis',
  'Ginetta',
  'Glickenhaus',
  'Isotta Fraschini',
  'Lamborghini',
  'Lexus',
  'Ligier',
  'McLaren',
  'Mercedes-AMG',
  'Oreca',
  'Peugeot',
  'Porsche',
  'Toyota',
] as const;

export type BadgeBrand = (typeof BADGE_BRANDS)[number];

/**
 * Words that name each make, as they appear in a vehicle name or a make string.
 *
 * Model words are written to need no word boundary at the end ("c8r" matches
 * "C8RGTE"), since livery names run model and class together. Bare numbers are
 * deliberately absent: "911" would match the car numbered #911, which is
 * somebody's Porsche only by coincidence of the number.
 *
 * Order matters where one make's words contain another's — Corvette before
 * Chevrolet, so "Chevrolet Corvette Z06" is a Corvette.
 */
const KEYWORDS: Array<[BadgeBrand, RegExp]> = [
  ['Aston Martin', /\baston\s*martin\b|\bvalkyrie\b/i],
  ['Toyota', /\btoyota\b|\bgr\s?010\b/i],
  ['Cadillac', /\bcadillac\b|\bv-?series\.?r\b/i],
  ['BMW', /\bbmw\b|\bm\s?hybrid\b/i],
  ['Alpine', /\balpine\b|\ba424\b/i],
  ['Peugeot', /\bpeugeot\b|\b9x8\b/i],
  ['Ferrari', /\bferrari\b|\b499p\b/i],
  ['Porsche', /\bporsche\b|\b963\b(?=\s*lmdh)|\b911(?=\s?(gte|gt3|rsr))/i],
  ['Genesis', /\bgenesis\b|\bgmr-?001\b/i],
  ['Lamborghini', /\blamborghini\b|\bhuracan|\bhuracán|\bsc63\b/i],
  ['McLaren', /\bmclaren\b|\b720s\b/i],
  ['Mercedes-AMG', /\bmercedes\b|\bamg\b/i],
  ['Corvette', /\bcorvette\b|\bc8\.?r|\bz06/i],
  ['Chevrolet', /\bchevrolet\b|\bchevy\b/i],
  ['Ford', /\bford\b|\bmustang\b/i],
  ['Lexus', /\blexus\b|\brc\s?f\b/i],
  ['Ligier', /\bligier\b/i],
  ['Oreca', /\boreca\b/i],
  ['Glickenhaus', /\bglickenhaus\b|\bscg\b/i],
  ['Isotta Fraschini', /\bisotta\b/i],
  ['Ginetta', /\bginetta\b/i],
  ['Duqueine', /\bduqueine\b/i],
  ['ADESS', /\badess\b/i],
];

/** A make string or a vehicle name, to a badge name, or nothing. */
const matchBrand = (text: string): BadgeBrand | undefined => {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }

  // The game's own spelling first: an exact match is not a guess.
  const exact = BADGE_BRANDS.find(
    (brand) => brand.toLowerCase() === trimmed.toLowerCase(),
  );
  if (exact) {
    return exact;
  }

  return KEYWORDS.find(([, pattern]) => pattern.test(trimmed))?.[0];
};

interface CarBrandInput {
  /** The make from the game's vehicle list, when it knew the car. */
  manufacturer?: string;
  vehicleName?: string;
  /** The app's class code: HY, P2, GT3. */
  carClass?: string;
}

export const resolveCarBrand = ({
  manufacturer,
  vehicleName,
  carClass,
}: CarBrandInput): BadgeBrand | undefined => {
  const fromGame = manufacturer ? matchBrand(manufacturer) : undefined;
  if (fromGame) {
    return fromGame;
  }

  const fromName = vehicleName ? matchBrand(vehicleName) : undefined;
  if (fromName) {
    return fromName;
  }

  // Every LMP2 in the game is an Oreca 07; no other class names its make.
  return carClass === 'P2' ? 'Oreca' : undefined;
};
