export type Criterion = { id: string; minScore: number; maxScore: number; weight: number };
export type GameScores = { gameId: string; reviews: Record<string, number>[]; votes: number };
export type Ranked = {
  gameId: string;
  score: number;
  rank: number;
  votes: number;
  byCriterion: Record<string, number>;
};

const normal = (c: Criterion, score: number) => (score - c.minScore) / (c.maxScore - c.minScore);
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** Puan 0–100: her kriter kendi aralığında normalleştirilir, ağırlıklandırılır, jüri ortalaması alınır. */
export function rankGames(
  criteria: Criterion[],
  games: GameScores[],
  tieBreak: "criteria" | "votes" | "shared",
): Ranked[] {
  const byWeight = [...criteria].sort((a, b) => b.weight - a.weight);
  const rows = games.map((g) => {
    const byCriterion = Object.fromEntries(
      criteria.map((c) => [
        c.id,
        g.reviews.length ? g.reviews.reduce((s, r) => s + normal(c, r[c.id]!), 0) / g.reviews.length : 0,
      ]),
    );
    return {
      gameId: g.gameId,
      votes: g.votes,
      byCriterion,
      score: criteria.reduce((s, c) => s + byCriterion[c.id]! * c.weight, 0),
      rank: 0,
    };
  });
  const compare = (a: Ranked, b: Ranked) => {
    if (!same(a.score, b.score)) return b.score - a.score;
    if (tieBreak === "votes") return b.votes - a.votes;
    if (tieBreak === "criteria")
      for (const c of byWeight)
        if (!same(a.byCriterion[c.id]!, b.byCriterion[c.id]!)) return b.byCriterion[c.id]! - a.byCriterion[c.id]!;
    return 0;
  };
  rows.sort((a, b) => compare(a, b) || a.gameId.localeCompare(b.gameId));
  // Kural eşitliği bozamıyorsa sıra paylaşılır (1, 1, 3).
  rows.forEach((r, i) => {
    r.rank = i > 0 && compare(rows[i - 1]!, r) === 0 ? rows[i - 1]!.rank : i + 1;
  });
  return rows;
}
