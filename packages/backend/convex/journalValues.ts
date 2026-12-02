import { v } from "convex/values";

const pillar = v.union(v.literal("health"), v.literal("wealth"), v.literal("relationships"));
const milestone = v.object({ id: v.string(), title: v.string(), done: v.boolean() });
export const journalValue = v.object({
  goals: v.array(v.object({
    id: v.string(), title: v.string(), note: v.string(), pillar,
    days: v.array(v.string()), milestones: v.array(milestone),
  })),
});
export const changeValue = v.union(
  v.object({ kind: v.literal("read") }),
  v.object({ kind: v.literal("reset") }),
  v.object({ kind: v.literal("goal"), id: v.string(), title: v.string(), note: v.string(), pillar }),
  v.object({ kind: v.literal("remove"), id: v.string() }),
  v.object({ kind: v.literal("check"), id: v.string(), day: v.string(), done: v.boolean() }),
  v.object({ kind: v.literal("milestone"), id: v.string(), marker: v.string(), title: v.string(), done: v.boolean() }),
  v.object({ kind: v.literal("removeMilestone"), id: v.string(), marker: v.string() }),
);
