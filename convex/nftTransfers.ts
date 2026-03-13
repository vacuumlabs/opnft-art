import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const insertNftTransfer = mutation({
  args: {
    contractAddress: v.string(),
    operator: v.string(),
    from: v.string(),
    to: v.string(),
    tokenId: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("nftTransfers", args);
  },
});

export const listNftTransfersByContract = query({
  args: {
    contractAddress: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("nftTransfers")
      .withIndex("by_contract", (q) =>
        q.eq("contractAddress", args.contractAddress),
      )
      .order("desc")
      .take(limit);
  },
});

export const listNftTransfersByContractAndToken = query({
  args: {
    contractAddress: v.string(),
    tokenId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("nftTransfers")
      .withIndex("by_contract_token", (q) =>
        q
          .eq("contractAddress", args.contractAddress)
          .eq("tokenId", args.tokenId),
      )
      .order("desc")
      .take(limit);
  },
});

export const listCollectionsCreatedByUser = query({
  args: {
    userAddress: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("myNftContracts")
      .withIndex("by_creator", (q) => q.eq("creator", args.userAddress))
      .collect();
  },
});
