export type SmallParrotColor =
  | 'small-green'
  | 'small-yellow'
  | 'small-blue'
  | 'small-grey'
  | 'small-white'
  | 'small-black'
  | 'small-brown'
  | 'small-orange'
  | 'small-red'
  | 'small-pink'
  | 'small-purple';

export type LargeParrotSpecies = 'grey' | 'macaw' | 'cockatoo' | 'eclectus';

export type ParrotSpecies = SmallParrotColor | LargeParrotSpecies;

export type SmallCageRowZone = 'island-north' | 'island-south' | 'south-wall';

/**
 * 7 large cages along the north brick wall (leftmost index 0 -> rightmost index 6).
 * Ordered right-to-left as: Macaw, Macaw, Cockatoo, Grey, Grey, Grey, Eclectus.
 */
export const LARGE_CAGE_SPECIES: readonly LargeParrotSpecies[] = [
  'eclectus', // 0 (leftmost: 折衷鸚鵡)
  'grey',     // 1 (灰鸚鵡)
  'grey',     // 2 (灰鸚鵡)
  'grey',     // 3 (灰鸚鵡)
  'cockatoo', // 4 (巴丹鸚鵡)
  'macaw',    // 5 (金剛鸚鵡)
  'macaw',    // 6 (rightmost: 金剛鸚鵡)
];

export interface ColorShareSpec {
  species: SmallParrotColor;
  label: string;
  targetPercent: number;
}

export const SMALL_CAGE_COLOR_SPECS: readonly ColorShareSpec[] = [
  { species: 'small-green', label: '綠色', targetPercent: 30 },
  { species: 'small-yellow', label: '黃色（金太陽）', targetPercent: 16 },
  { species: 'small-blue', label: '藍色', targetPercent: 13 },
  { species: 'small-grey', label: '灰色（玄鳳）', targetPercent: 12 },
  { species: 'small-white', label: '白色', targetPercent: 9 },
  { species: 'small-black', label: '黑色', targetPercent: 8 },
  { species: 'small-brown', label: '棕色', targetPercent: 4 },
  { species: 'small-orange', label: '橘色', targetPercent: 3 },
  { species: 'small-red', label: '紅色', targetPercent: 2 },
  { species: 'small-pink', label: '粉紅色', targetPercent: 1 },
  { species: 'small-purple', label: '紫色', targetPercent: 1 },
];

/**
 * Compute per-color integer counts summing to totalCages while matching
 * the requested percentage shares and guaranteeing at least 1 bird for
 * every specified color when totalCages >= SMALL_CAGE_COLOR_SPECS.length.
 */
export function allocateSmallColorCounts(
  totalCages: number,
): Record<SmallParrotColor, number> {
  const counts = {} as Record<SmallParrotColor, number>;
  if (totalCages <= 0) {
    for (const spec of SMALL_CAGE_COLOR_SPECS) counts[spec.species] = 0;
    return counts;
  }

  const totalWeight = SMALL_CAGE_COLOR_SPECS.reduce(
    (sum, s) => sum + s.targetPercent,
    0,
  );

  // Give every color at least 1 slot if totalCages allows, then distribute remainder proportionally
  const seedBase = totalCages >= SMALL_CAGE_COLOR_SPECS.length ? 1 : 0;
  let assigned = 0;
  const remainders: { species: SmallParrotColor; rem: number; weight: number }[] = [];

  for (const spec of SMALL_CAGE_COLOR_SPECS) {
    const exact = (spec.targetPercent / totalWeight) * totalCages;
    const base = Math.max(seedBase, Math.floor(exact));
    counts[spec.species] = base;
    assigned += base;
    remainders.push({
      species: spec.species,
      rem: exact - base,
      weight: spec.targetPercent,
    });
  }

  // Adjust if seedBase pushed total over or under totalCages
  while (assigned < totalCages) {
    remainders.sort((a, b) => b.rem - a.rem || b.weight - a.weight);
    const pick = remainders[0];
    counts[pick.species] += 1;
    pick.rem -= 1;
    assigned += 1;
  }

  while (assigned > totalCages) {
    // Trim from colors whose actual share exceeds targetPercent the most (keeping >= 1 if possible)
    const candidates = SMALL_CAGE_COLOR_SPECS.filter(
      (s) => counts[s.species] > seedBase,
    ).sort((a, b) => {
      const overA = counts[a.species] / totalCages - a.targetPercent / totalWeight;
      const overB = counts[b.species] / totalCages - b.targetPercent / totalWeight;
      return overB - overA;
    });
    const pick = candidates[0] ?? SMALL_CAGE_COLOR_SPECS[0];
    if (counts[pick.species] > 0) {
      counts[pick.species] -= 1;
      assigned -= 1;
    } else {
      break;
    }
  }

  return counts;
}

/**
 * Deterministic PRNG (Mulberry32) so the randomized parrot arrangement is
 * well-scrambled yet reproducible across loads.
 */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a scrambled list of SmallParrotColor entries for all small cages,
 * avoiding repeating cycles (like green-blue-green-blue) and avoiding identical
 * colors sitting side-by-side inside a 2-cage shelf pair ([0,1], [2,3], ...).
 */
export function buildShuffledSmallParrotColors(
  totalCages = 31,
  seed = 20190520,
): SmallParrotColor[] {
  const counts = allocateSmallColorCounts(totalCages);
  const pool: SmallParrotColor[] = [];
  for (const spec of SMALL_CAGE_COLOR_SPECS) {
    for (let i = 0; i < counts[spec.species]; i++) {
      pool.push(spec.species);
    }
  }

  const rng = createSeededRng(seed);
  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Pass 1: eliminate adjacent equal pairs and short A-B-A-B repeating runs
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < pool.length; i++) {
      const sameAsPrev = pool[i] === pool[i - 1];
      const formsABAB =
        i >= 3 &&
        pool[i] === pool[i - 2] &&
        pool[i - 1] === pool[i - 3];
      if (sameAsPrev || formsABAB) {
        // Find a swap candidate further away that breaks adjacency and ABAB
        let swapped = false;
        for (let offset = 2; offset < pool.length; offset++) {
          const k = (i + offset) % pool.length;
          if (k === i || k === i - 1) continue;
          const cand = pool[k];
          const curr = pool[i];
          if (cand === pool[i - 1]) continue;
          if (i + 1 < pool.length && cand === pool[i + 1]) continue;
          if (k > 0 && curr === pool[k - 1]) continue;
          if (k + 1 < pool.length && curr === pool[k + 1]) continue;
          pool[i] = cand;
          pool[k] = curr;
          swapped = true;
          break;
        }
        if (!swapped && i + 2 < pool.length) {
          const k = i + 2;
          if (pool[k] !== pool[i - 1]) {
            [pool[i], pool[k]] = [pool[k], pool[i]];
          }
        }
      }
    }
  }

  return pool;
}

/**
 * Returns local Y-axis rotation (radians) so the parrot inside an unrotated
 * cage/rack faces strictly toward its adjacent wide aisle:
 * - 'island-north' (z = -0.18): faces -Z (North wide aisle between 7 large cages & center island) -> Math.PI
 * - 'island-south' (z = +0.36): faces +Z (South wide aisle between center island & south wall) -> 0
 * - 'south-wall'   (z = +1.98): faces -Z (South wide aisle) -> Math.PI
 */
export function getSmallCageFacingYaw(zone: SmallCageRowZone): number {
  return zone === 'island-south' ? 0 : Math.PI;
}
