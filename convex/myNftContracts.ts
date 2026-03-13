import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const myNftContractFields = {
  address: v.string(),
  registeredAtBlock: v.number(),
  creator: v.optional(v.string()),
  name: v.optional(v.string()),
  symbol: v.optional(v.string()),
  baseURI: v.optional(v.string()),
  maxSupply: v.optional(v.string()),
  totalSupply: v.optional(v.string()),
  icon: v.optional(v.string()),
  banner: v.optional(v.string()),
  description: v.optional(v.string()),
  website: v.optional(v.string()),
};

export const insertMyNftContract = mutation({
  args: myNftContractFields,
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("myNftContracts")
      .withIndex("by_address", (q) => q.eq("address", args.address))
      .first();
    if (existing) {
      const updates: Partial<typeof args> = { registeredAtBlock: args.registeredAtBlock };
      if (args.creator !== undefined) updates.creator = args.creator;
      if (args.name !== undefined) updates.name = args.name;
      if (args.symbol !== undefined) updates.symbol = args.symbol;
      if (args.baseURI !== undefined) updates.baseURI = args.baseURI;
      if (args.maxSupply !== undefined) updates.maxSupply = args.maxSupply;
      if (args.totalSupply !== undefined) updates.totalSupply = args.totalSupply;
      if (args.icon !== undefined) updates.icon = args.icon;
      if (args.banner !== undefined) updates.banner = args.banner;
      if (args.description !== undefined) updates.description = args.description;
      if (args.website !== undefined) updates.website = args.website;
      if (Object.keys(updates).length > 1) {
        await ctx.db.patch(existing._id, updates);
      }
      return existing._id;
    }
    const newContract: any = {
      address: args.address,
      registeredAtBlock: args.registeredAtBlock,
    };
    if (args.creator !== undefined) newContract.creator = args.creator;
    if (args.name !== undefined) newContract.name = args.name;
    if (args.symbol !== undefined) newContract.symbol = args.symbol;
    if (args.baseURI !== undefined) newContract.baseURI = args.baseURI;
    if (args.maxSupply !== undefined) newContract.maxSupply = args.maxSupply;
    if (args.totalSupply !== undefined) newContract.totalSupply = args.totalSupply;
    if (args.icon !== undefined) newContract.icon = args.icon;
    if (args.banner !== undefined) newContract.banner = args.banner;
    if (args.description !== undefined) newContract.description = args.description;
    if (args.website !== undefined) newContract.website = args.website;
    
    return await ctx.db.insert("myNftContracts", newContract);
  },
});

/** Returns all known MyNFT contract addresses (from factory). Used by indexer each block. */
export const getAllMyNftContractAddresses = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("myNftContracts").collect();
    return rows.map((r) => r.address);
  },
});

/** Returns full MyNFT contract record by address. */
export const getMyNftContractByAddress = query({
  args: { address: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("myNftContracts")
      .withIndex("by_address", (q) => q.eq("address", args.address))
      .first();
  },
});

/** List all MyNFT contracts with full metadata. */
export const listMyNftContracts = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("myNftContracts").collect();
  },
});
