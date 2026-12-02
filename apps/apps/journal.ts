export const pillars = ["health", "wealth", "relationships"] as const;
export type Pillar = typeof pillars[number];
export type Milestone = { id: string; title: string; done: boolean };
export type Goal = {
  id: string;
  title: string;
  note: string;
  pillar: Pillar;
  days: string[];
  milestones: Milestone[];
};
export type Journal = { goals: Goal[] };
export type Change =
  | { kind: "read" } | { kind: "reset" }
  | { kind: "goal"; id: string; title: string; note: string; pillar: Pillar }
  | { kind: "remove"; id: string }
  | { kind: "check"; id: string; day: string; done: boolean }
  | { kind: "milestone"; id: string; marker: string; title: string; done: boolean }
  | { kind: "removeMilestone"; id: string; marker: string };

export class JournalError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function seedJournal(): Journal {
  const seeds: [Pillar, string, string, string, string][] = [
    ["health", "Take a 20-minute walk", "A loop after lunch, with the phone on silent.", "Four lunchtime walks", "Walk a new neighborhood route"],
    ["health", "Stretch after getting up", "Five minutes of easy movement before coffee.", "Stretch on five mornings", "Find a routine I can repeat"],
    ["wealth", "Build a $600 rainy-day fund", "Set aside $50 on payday each month.", "Put aside the first $100", "Reach the halfway mark"],
    ["wealth", "Review spending every Friday", "Check the week’s transactions over a cup of tea.", "Finish the first monthly review", "Cancel an unused subscription"],
    ["relationships", "Call home on Sundays", "Leave half an hour to hear how everyone is doing.", "Make three Sunday calls", "Plan an afternoon together"],
    ["relationships", "Plan one screen-free dinner", "Pick a night, put the phones away, and catch up.", "Choose the first dinner date", "Try a new recipe together"],
  ];
  return { goals: seeds.map(([pillar, title, note, first, second], i) => ({
    id: `starter-${i + 1}`, title, note, pillar, days: [],
    milestones: [{ id: "first", title: first, done: false }, { id: "second", title: second, done: false }],
  })) };
}

function shortText(value: string, max: number) {
  if (value.trim().length > max) throw new JournalError(400, "INVALID");
  return value.trim();
}

export function applyChange(journal: Journal, change: Change): Journal {
  if (change.kind === "read") return journal;
  if (change.kind === "reset") return seedJournal();
  const index = journal.goals.findIndex((goal) => goal.id === change.id);
  const goal = journal.goals[index];
  if (change.kind === "goal") {
    const title = shortText(change.title, 72);
    const note = shortText(change.note, 220);
    if (!title || !pillars.includes(change.pillar)) throw new JournalError(400, "INVALID");
    if (!goal && change.id && !change.id.startsWith("goal-")) throw new JournalError(404, "NOT_FOUND");
    if (!goal && journal.goals.length >= 24) throw new JournalError(409, "LIMIT");
    const next = { ...(goal ?? { id: change.id, days: [], milestones: [] }), title, note, pillar: change.pillar };
    return { goals: goal ? journal.goals.map((item) => item.id === goal.id ? next : item) : [...journal.goals, next] };
  }
  if (!goal) throw new JournalError(404, "NOT_FOUND");
  if (change.kind === "remove") return { goals: journal.goals.filter((item) => item.id !== goal.id) };
  let next: Goal;
  if (change.kind === "check") {
    const day = change.day;
    const date = new Date(day + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) {
      throw new JournalError(400, "INVALID");
    }
    if (change.done && goal.days.length >= 400 && !goal.days.includes(day)) throw new JournalError(409, "LIMIT");
    next = { ...goal, days: change.done ? Array.from(new Set([...goal.days, day])).sort() : goal.days.filter((item) => item !== day) };
  } else if (change.kind === "milestone") {
    const title = shortText(change.title, 90);
    const existing = goal.milestones.some((item) => item.id === change.marker);
    if (!title) throw new JournalError(400, "INVALID");
    if (!existing && goal.milestones.length >= 12) throw new JournalError(409, "LIMIT");
    const marker = { id: change.marker, title, done: change.done };
    next = { ...goal, milestones: existing ? goal.milestones.map((item) => item.id === marker.id ? marker : item) : [...goal.milestones, marker] };
  } else if (change.kind === "removeMilestone") {
    next = { ...goal, milestones: goal.milestones.filter((item) => item.id !== change.marker) };
  } else {
    throw new JournalError(400, "INVALID");
  }
  return { goals: journal.goals.map((item) => item.id === goal.id ? next : item) };
}
