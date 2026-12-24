export type EventDates = {
  applicationStart: Date | null;
  applicationEnd: Date | null;
  trainingStart: Date | null;
  trainingEnd: Date | null;
  jamStart: Date | null;
  jamEnd: Date | null;
  resultsAt: Date | null;
};
export type PhaseState = "done" | "current" | "upcoming";
export type Phase = { key: string; label: string; start: Date | null; end: Date | null; state: PhaseState };

export function eventPhases(e: EventDates, now = new Date()): Phase[] {
  const state = (start: Date | null, end: Date | null): PhaseState =>
    !start || now < start ? "upcoming" : end && now >= end ? "done" : "current";
  return [
    {
      key: "application",
      label: "Başvuru",
      start: e.applicationStart,
      end: e.applicationEnd,
      state: state(e.applicationStart, e.applicationEnd),
    },
    {
      key: "training",
      label: "Eğitim kampı",
      start: e.trainingStart,
      end: e.trainingEnd,
      state: state(e.trainingStart, e.trainingEnd),
    },
    { key: "jam", label: "Game Jam", start: e.jamStart, end: e.jamEnd, state: state(e.jamStart, e.jamEnd) },
    { key: "results", label: "Sonuçlar", start: e.resultsAt, end: null, state: state(e.resultsAt, e.resultsAt) },
  ];
}

/** Geri sayımın hedefi: bir sonraki başlangıç veya bitiş anı. */
export function nextMilestone(e: EventDates, now = new Date()): { label: string; at: Date } | null {
  const all: [string, Date | null][] = [
    ["Başvuruların açılmasına", e.applicationStart],
    ["Başvuruların kapanmasına", e.applicationEnd],
    ["Eğitim kampının başlamasına", e.trainingStart],
    ["Eğitim kampının bitmesine", e.trainingEnd],
    ["Game Jam'in başlamasına", e.jamStart],
    ["Game Jam'in bitmesine", e.jamEnd],
    ["Sonuçların açıklanmasına", e.resultsAt],
  ];
  const next = all.find(([, at]) => at && at > now);
  return next ? { label: next[0], at: next[1]! } : null;
}
