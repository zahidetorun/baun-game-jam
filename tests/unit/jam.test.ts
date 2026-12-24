import { describe, expect, it } from "vitest";
import { rankGames } from "@/lib/scoring";
import { buildTeams, type Person } from "@/lib/team-builder";

const people = (p: number, d: number, level = (i: number) => i % 4): Person[] => [
  ...Array.from({ length: p }, (_, i) => ({ id: `p${i}`, category: "programmer" as const, level: level(i) })),
  ...Array.from({ length: d }, (_, i) => ({ id: `d${i}`, category: "designer" as const, level: level(i) })),
];
const rules = {
  teamCount: 8,
  programmersPerTeam: 2,
  designersPerTeam: 1,
  extras: "reject" as const,
  balance: "class" as const,
};

describe("takım oluşturma", () => {
  it("16 programcı + 8 tasarımcıdan 8 takım kurar: her birinde 2 + 1", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const teams = buildTeams(people(16, 8), rules, seed);
      expect(teams).toHaveLength(8);
      for (const t of teams)
        expect([t.filter((m) => m[0] === "p").length, t.filter((m) => m[0] === "d").length]).toEqual([2, 1]);
      expect(new Set(teams.flat()).size).toBe(24);
    }
  });
  it("yetersiz tasarımcıda hiç takım üretmez, ne gerektiğini söyler", () =>
    expect(() => buildTeams(people(16, 7), rules, 1)).toThrow("8 tasarımcı gerekiyor, 7 kişi var"));
  it("artan kişide kurala göre durur ya da en fazla bir fark bırakarak dağıtır", () => {
    expect(() => buildTeams(people(18, 8), rules, 1)).toThrow("açıkta kalıyor");
    const sizes = buildTeams(people(18, 9), { ...rules, extras: "distribute" }, 3).map((t) => t.length);
    expect(sizes.reduce((a, b) => a + b)).toBe(27);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });
  it("aynı tohum aynı, farklı tohum farklı sonuç verir", () => {
    expect(buildTeams(people(16, 8), rules, 7)).toEqual(buildTeams(people(16, 8), rules, 7));
    expect(buildTeams(people(16, 8), rules, 7)).not.toEqual(buildTeams(people(16, 8), rules, 8));
  });
  it("dengeleme, seviye farkını rastgele dağıtıma göre azaltır", () => {
    const list = people(16, 8, (i) => (i < 8 ? 4 : 1)),
      level = new Map(list.map((p) => [p.id, p.level]));
    const spread = (balance: "class" | "none") => {
      let sum = 0;
      for (let s = 1; s <= 40; s++) {
        const l = buildTeams(list, { ...rules, balance }, s).map((t) => t.reduce((x, m) => x + level.get(m)!, 0));
        sum += Math.max(...l) - Math.min(...l);
      }
      return sum;
    };
    expect(spread("class")).toBeLessThan(spread("none"));
  });
});

describe("puan ve eşitlik", () => {
  const c = [
    { id: "a", minScore: 1, maxScore: 5, weight: 60 },
    { id: "b", minScore: 0, maxScore: 10, weight: 40 },
  ];
  it("farklı aralıkları normalleştirip ağırlıklandırır", () =>
    expect(
      rankGames(
        c,
        [
          {
            gameId: "x",
            votes: 0,
            reviews: [
              { a: 5, b: 5 },
              { a: 3, b: 5 },
            ],
          },
        ],
        "shared",
      )[0]!.score,
    ).toBeCloseTo(65));
  const tie = [
    { gameId: "x", votes: 1, reviews: [{ a: 5, b: 0 }] },
    { gameId: "y", votes: 9, reviews: [{ a: 3, b: 10 }] },
  ];
  const equal = [
    { id: "a", minScore: 1, maxScore: 5, weight: 60 },
    { id: "b", minScore: 0, maxScore: 20, weight: 40 },
  ];
  it("eşitliği seçilen kurala göre bozar", () => {
    // x: 60 + 0 = 60; y: 30 + 20 = 50 → eşitlemek için b aralığı ve puanı ayarlanır
    const games = [tie[0]!, { ...tie[1]!, reviews: [{ a: 3, b: 15 }] }];
    expect(rankGames(equal, games, "shared").map((r) => r.score)).toEqual([60, 60]);
    expect(rankGames(equal, games, "shared").map((r) => r.rank)).toEqual([1, 1]);
    expect(rankGames(equal, games, "criteria").map((r) => r.gameId)).toEqual(["x", "y"]);
    expect(rankGames(equal, games, "votes").map((r) => r.gameId)).toEqual(["y", "x"]);
  });
});
