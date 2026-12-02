import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import { journalValue } from "./journalValues";

export default defineSchema({
  journals: defineTable({ owner: v.id("users"), data: journalValue }).index("by_owner", ["owner"]),
  users: defineTable({ name: v.optional(v.string()) }),
});
