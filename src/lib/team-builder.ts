export type Person = { id: string; category: "programmer" | "designer"; level: number };
export type TeamRules = {
  teamCount: number;
  programmersPerTeam: number;
  designersPerTeam: number;
  extras: "reject" | "distribute";
  balance: "class" | "score" | "none";
};
export class TeamRuleError extends Error {}

/** Tohumlu rastgelelik (mulberry32): aynı tohum aynı sonucu verir, sonuç sonradan denetlenebilir. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = <T>(list: T[], random: () => number) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/**
 * Önce kişileri karıştırır, sonra güçlüden zayıfa doğru, o ana kadar toplamı en düşük olan ve yeri bulunan takıma verir.
 * Kişi sayısı kurala uymuyorsa hiç takım üretmez; yarım ya da tutarsız sonuç dönmez.
 */
export function buildTeams(people: Person[], rules: TeamRules, seed: number): string[][] {
  const random = rng(seed),
    labels = { programmer: "programcı", designer: "tasarımcı" } as const;
  const need = { programmer: rules.programmersPerTeam, designer: rules.designersPerTeam };
  if (need.programmer + need.designer < 1) throw new TeamRuleError("Takım başına en az bir kişi tanımlayın.");
  const teams = Array.from({ length: rules.teamCount }, () => ({ members: [] as string[], level: 0 }));
  const groups = (["programmer", "designer"] as const).map((category) => {
    const group = people.filter((p) => p.category === category),
      required = need[category] * rules.teamCount;
    if (group.length < required)
      throw new TeamRuleError(
        `${required} ${labels[category]} gerekiyor, ${group.length} kişi var. Takım sayısını veya dağılımı değiştirin.`,
      );
    if (group.length > required && rules.extras === "reject")
      throw new TeamRuleError(
        `${group.length - required} ${labels[category]} açıkta kalıyor. Takım sayısını, dağılımı veya "artan katılımcı" kuralını değiştirin.`,
      );
    return { category, group, base: need[category], extra: group.length - required };
  });
  for (const { group, base, extra } of groups) {
    const order = shuffle(
      teams.map((_, i) => i),
      random,
    );
    // Artanlar, o an en kalabalık olmayan takımlardan başlayarak birer birer dağıtılır.
    const capacity = teams.map(() => base + Math.floor(extra / teams.length));
    for (const i of [...order]
      .sort((a, b) => teams[a]!.members.length - teams[b]!.members.length)
      .slice(0, extra % teams.length))
      capacity[i]!++;
    const taken = teams.map(() => 0);
    const sorted = shuffle(group, random);
    if (rules.balance !== "none") sorted.sort((a, b) => b.level - a.level);
    for (const person of sorted) {
      const target = order
        .filter((i) => taken[i]! < capacity[i]!)
        .sort((a, b) => (rules.balance === "none" ? 0 : teams[a]!.level - teams[b]!.level))[0]!;
      teams[target]!.members.push(person.id);
      teams[target]!.level += person.level;
      taken[target]!++;
    }
  }
  return teams.map((t) => t.members);
}
