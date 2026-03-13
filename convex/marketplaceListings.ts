import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const insertListing = mutation({
  args: {
    listingId: v.string(),
    marketplaceAddress: v.string(),
    seller: v.string(),
    collection: v.string(),
    tokenId: v.string(),
    price: v.string(),
    currency: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("listings", {
      ...args,
      status: 0, // 0 = Active
    });
  },
});

export const updateListingSold = mutation({
  args: {
    marketplaceAddress: v.string(),
    listingId: v.string(),
    buyer: v.string(),
    seller: v.optional(v.string()),
    collection: v.optional(v.string()),
    tokenId: v.optional(v.string()),
    price: v.optional(v.string()),
    currency: v.optional(v.string()),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query("listings")
      .withIndex("by_marketplace_listing", (q) =>
        q
          .eq("marketplaceAddress", args.marketplaceAddress)
          .eq("listingId", args.listingId),
      )
      .first();

    if (!listing) {
      console.warn(
        `Listing not found for sold event: ${args.marketplaceAddress} ${args.listingId}`,
      );
      return null;
    }

    return await ctx.db.patch(listing._id, {
      status: 1, // 1 = Sold
      buyer: args.buyer,
      soldAtBlock: args.blockNumber,
      soldTxHash: args.txHash,
      soldTimestamp: args.timestamp,
    });
  },
});

export const updateListingCancelled = mutation({
  args: {
    marketplaceAddress: v.string(),
    listingId: v.string(),
    seller: v.optional(v.string()),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query("listings")
      .withIndex("by_marketplace_listing", (q) =>
        q
          .eq("marketplaceAddress", args.marketplaceAddress)
          .eq("listingId", args.listingId),
      )
      .first();

    if (!listing) {
      console.warn(
        `Listing not found for cancelled event: ${args.marketplaceAddress} ${args.listingId}`,
      );
      return null;
    }

    return await ctx.db.patch(listing._id, {
      status: 2, // 2 = Cancelled
      cancelledAtBlock: args.blockNumber,
      cancelledTxHash: args.txHash,
      cancelledTimestamp: args.timestamp,
    });
  },
});

export const getActiveListings = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("listings").withIndex("by_status", (q) => q.eq("status", 0)).collect();
  },
});

export const getListing = query({
  args: {
    marketplaceAddress: v.string(),
    listingId: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("listings")
      .withIndex("by_marketplace_listing", (q) =>
        q
          .eq("marketplaceAddress", args.marketplaceAddress)
          .eq("listingId", args.listingId),
      )
      .first();
  },
});
