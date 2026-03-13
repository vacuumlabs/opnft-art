import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const insertNft = mutation({
  args: {
    collectionAddress: v.string(),
    tokenId: v.string(),
    ownerAddress: v.string(),
    metadataUri: v.string(),
    imageUri: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("nfts", args);
  },
});

export const listAllNfts = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    const nfts = await ctx.db
      .query("nfts")
      .order("desc")
      .take(limit);

    // Join with myNftContracts to get collection names
    const items = await Promise.all(
      nfts.map(async (nft) => {
        const contract = await ctx.db
          .query("myNftContracts")
          .withIndex("by_address", (q) => q.eq("address", nft.collectionAddress))
          .first();

        return {
          contractAddress: nft.collectionAddress,
          tokenId: nft.tokenId,
          to: nft.ownerAddress,
          collectionName: contract?.name ?? nft.collectionAddress,
          timestamp: nft._creationTime,
          imageUrl: nft.imageUri,
        };
      })
    );

    return items;
  },
});

export const getCollectionAndOwnerForToken = query({
  args: {
    contractAddress: v.string(),
    tokenId: v.string(),
  },
  handler: async (ctx, args) => {
    // 1. Get collection info
    const contract = await ctx.db
      .query("myNftContracts")
      .withIndex("by_address", (q) => q.eq("address", args.contractAddress))
      .first();

    // 2. Get the token from nfts table
    const nft = await ctx.db
      .query("nfts")
      .withIndex("by_collection_token", (q) =>
        q
          .eq("collectionAddress", args.contractAddress)
          .eq("tokenId", args.tokenId)
      )
      .first();

    return {
      collectionName: contract?.name ?? args.contractAddress,
      collectionImageUrl: contract?.icon,
      ownerAddress: nft?.ownerAddress ?? null,
      imageUrl: nft?.imageUri,
    };
  },
});

export const listNftsOwnedByUser = query({
  args: {
    userAddress: v.string(),
  },
  handler: async (ctx, args) => {
    const ownedNfts = await ctx.db
      .query("nfts")
      .withIndex("by_owner", (q) => q.eq("ownerAddress", args.userAddress))
      .collect();

    // Join with myNftContracts for metadata
    const items = await Promise.all(
      ownedNfts.map(async (nft) => {
        const contract = await ctx.db
          .query("myNftContracts")
          .withIndex("by_address", (q) => q.eq("address", nft.collectionAddress))
          .first();

        return {
          contractAddress: nft.collectionAddress,
          tokenId: nft.tokenId,
          to: nft.ownerAddress,
          collectionName: contract?.name ?? nft.collectionAddress,
          collectionImageUrl: contract?.icon,
          imageUrl: nft.imageUri,
          timestamp: nft._creationTime,
        };
      })
    );

    // Sort by timestamp descending
    return items.sort((a, b) => b.timestamp - a.timestamp);
  },
});

export const listNftsByCollection = query({
  args: {
    contractAddress: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    
    // Get all NFTs for this contract
    const nfts = await ctx.db
      .query("nfts")
      .withIndex("by_collection", (q) => q.eq("collectionAddress", args.contractAddress))
      .order("desc")
      .take(limit);

    // Get collection metadata
    const contract = await ctx.db
      .query("myNftContracts")
      .withIndex("by_address", (q) => q.eq("address", args.contractAddress))
      .first();

    // Format results
    const items = nfts.map((nft) => ({
      contractAddress: nft.collectionAddress,
      tokenId: nft.tokenId,
      to: nft.ownerAddress,
      collectionName: contract?.name ?? nft.collectionAddress,
      imageUrl: nft.imageUri || contract?.icon || "",
      timestamp: nft._creationTime,
    }));

    // Sort by timestamp descending
    return items.sort((a, b) => b.timestamp - a.timestamp);
  },
});
