import { ConvexError, v } from "convex/values";
import { applyChange, JournalError, seedJournal } from "../../../apps/apps/journal";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { googleAvailable, googleComponent } from "../../disposabl-kit/server/authSettings";
import { changeValue, journalValue } from "./journalValues";

export const change = internalMutation({
  args: { owner: v.id("users"), input: changeValue },
  returns: journalValue,
  handler: async (ctx, { owner, input }) => {
    if (!await ctx.db.get("users", owner)) throw new ConvexError("SIGN_IN_REQUIRED");
    if (("id" in input && !/^[a-zA-Z0-9-]{1,80}$/.test(input.id)) ||
        ("marker" in input && !/^[a-zA-Z0-9-]{1,80}$/.test(input.marker))) throw new ConvexError("INVALID");
    const saved = await ctx.db.query("journals").withIndex("by_owner", (q) => q.eq("owner", owner)).unique();
    try {
      const updated = applyChange(saved?.data ?? seedJournal(), input);
      if (!saved) await ctx.db.insert("journals", { owner, data: updated });
      else if (input.kind !== "read") await ctx.db.patch("journals", saved._id, { data: updated });
      return updated;
    } catch (error) {
      if (error instanceof JournalError) throw new ConvexError(error.message);
      throw error;
    }
  },
});

export const deleteAccount = internalMutation({
  args: { owner: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { owner }) => {
    if (!await ctx.db.get("users", owner)) return null;
    const saved = await ctx.db.query("journals").withIndex("by_owner", (q) => q.eq("owner", owner)).unique();
    if (saved) await ctx.db.delete("journals", saved._id);
    const username = await ctx.runQuery(components.authUsername.public.getUsername, { userId: owner });
    if (username) {
      await ctx.runMutation(components.authPassword.public.deletePassword, { userId: owner });
      await ctx.runMutation(components.authUsername.public.deleteUsername, { userId: owner });
    }
    if (await googleAvailable()) await ctx.runMutation(googleComponent.provider.deleteUser, { userId: owner });
    const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId: owner });
    if (sessions.length) await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map(({ sessionId }) => sessionId),
    });
    await ctx.db.delete("users", owner);
    return null;
  },
});
