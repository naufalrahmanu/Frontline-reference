/**
 * "Who should I add next?" for the formation builder.
 *
 * ## What is actually scored
 *
 * Aura synergy, in both directions, because that is the only thing this engine can compute
 * honestly from the dataset:
 *
 *   - **buffs**  — placed dolls her aura reaches *and* whose class her "Affects" line admits.
 *   - **receives** — placed dolls whose aura reaches her cell and admits her class.
 *
 * Both are counts of dolls, not sums of buff values. Values cannot be compared across dolls:
 * "+18%" and "+24 damage" and "-18% cooldown" are different units, and adding them produces a
 * number that looks authoritative and means nothing. Counting dolls does not.
 *
 * Stats enter only as a tie-break (damage x rate of fire, a rough DPS proxy) so that two dolls
 * with identical synergy do not come back in arbitrary order.
 *
 * ## What is deliberately not scored
 *
 * Skill *effects*. They live in a separate 466 KB dataset that the doll list deliberately does
 * not load (see `lib/data.ts`), and a skill's value is prose plus per-level curves whose shape
 * differs per skill — damage bands, buff durations, cooldowns. Scoring those against each other
 * would be confident-looking nonsense. Skill data still reaches the recommendation indirectly:
 * a doll's aura is what her kit is built around.
 */

import type { Doll } from "./dolls.ts";
import {
  ALL_POSITIONS,
  acceptsAura,
  buffedPositions,
  parseAura,
  type Placement,
  type Position,
} from "./echelon.ts";

export interface AllySuggestion {
  doll: Doll;
  /** 2 * buffs + receives. Higher is better; only comparable within one result set. */
  score: number;
  /** Placed dolls this candidate's aura would reach and admit. */
  buffs: number;
  /** Placed dolls whose aura would reach and admit the candidate. */
  receives: number;
  /** The empty cell this candidate scored best in. */
  position: Position;
}

/** Rough offensive weight, used only to order equal-synergy candidates. */
function dpsProxy(doll: Doll): number {
  const dmg = doll.stats.dmg[1] ?? 0;
  const rof = doll.stats.rof[1] ?? 0;
  return dmg * rof;
}

/**
 * Rank candidates for the next slot in a formation.
 *
 * Returns an empty list when the formation is empty (there is nothing to synergise with) or full.
 * Dolls already placed are never suggested.
 */
export function recommendAllies(
  formation: readonly Placement[],
  bySlug: (slug: string) => Doll | undefined,
  candidates: readonly Doll[],
  limit = 6,
): AllySuggestion[] {
  if (formation.length === 0 || formation.length >= ALL_POSITIONS.length) return [];

  const occupied = new Set<Position>(formation.map((p) => p.position));
  const empties = ALL_POSITIONS.filter((p) => !occupied.has(p));

  const placed = formation
    .map((placement) => ({ placement, doll: bySlug(placement.dollSlug) }))
    .filter((entry): entry is { placement: Placement; doll: Doll } => entry.doll !== undefined);

  if (placed.length === 0) return [];

  const placedSlugs = new Set(formation.map((p) => p.dollSlug));
  const crossed = placed.map((entry) => ({
    position: entry.placement.position,
    doll: entry.doll,
    aura: parseAura(entry.doll.aura),
  }));

  const scored: AllySuggestion[] = [];

  for (const candidate of candidates) {
    if (placedSlugs.has(candidate.slug)) continue;
    const aura = parseAura(candidate.aura);
    if (aura.effects.length === 0) continue; // a doll with no aura cannot synergise

    let best: AllySuggestion | null = null;

    for (const position of empties) {
      const reaches = new Set(buffedPositions(candidate, position));

      let buffs = 0;
      let receives = 0;
      for (const other of crossed) {
        if (reaches.has(other.position) && acceptsAura(aura, other.doll)) buffs += 1;
        if (
          buffedPositions(other.doll, other.position).includes(position) &&
          acceptsAura(other.aura, candidate)
        ) {
          receives += 1;
        }
      }

      const score = buffs * 2 + receives;
      if (!best || score > best.score) best = { doll: candidate, score, buffs, receives, position };
    }

    // A doll that neither buffs nor is buffed is not a recommendation, it is filler.
    if (best && best.score > 0) scored.push(best);
  }

  scored.sort((a, b) => b.score - a.score || dpsProxy(b.doll) - dpsProxy(a.doll));
  return scored.slice(0, limit);
}
