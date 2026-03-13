import { mutation } from "./_generated/server";
import { v } from "convex/values";

export const insertNftApproval = mutation({
  args: {
    contractAddress: v.string(),
    owner: v.string(),
    spender: v.string(),
    tokenId: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("nftApprovals", args);
  },
});

export const insertNftApprovalForAll = mutation({
  args: {
    contractAddress: v.string(),
    account: v.string(),
    operator: v.string(),
    approved: v.boolean(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("nftApprovalsForAll", args);
  },
});

export const insertNftUriUpdate = mutation({
  args: {
    contractAddress: v.string(),
    tokenId: v.string(),
    uri: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("nftUriUpdates", args);
  },
});
