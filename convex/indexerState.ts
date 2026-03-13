import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const updateIndexerState = mutation({
  args: {
    lastProcessedBlock: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const all = await ctx.db.query("indexerState").collect();
    const first = all[0];
    if (first) {
      await ctx.db.patch(first._id, {
        lastProcessedBlock: args.lastProcessedBlock,
        updatedAt: now,
      });
      return first._id;
    }
    return await ctx.db.insert("indexerState", {
      lastProcessedBlock: args.lastProcessedBlock,
      updatedAt: now,
    });
  },
});

export const getIndexerState = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("indexerState").collect();
    return all[0] ?? null;
  },
});
