import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  indexerState: defineTable({
    lastProcessedBlock: v.number(),
    updatedAt: v.number(),
  }),

  nftTransfers: defineTable({
    contractAddress: v.string(),
    operator: v.string(),
    from: v.string(),
    to: v.string(),
    tokenId: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  })
    .index("by_contract", ["contractAddress"])
    .index("by_contract_token", ["contractAddress", "tokenId"])
    .index("by_contract_token_block", ["contractAddress", "tokenId", "blockNumber"])
    .index("by_block", ["blockNumber"])
    .index("by_from", ["from"])
    .index("by_to", ["to"]),

  /** MyNFT contract addresses and metadata (from factory + on-chain view calls). */
  myNftContracts: defineTable({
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
  })
    .index("by_address", ["address"])
    .index("by_creator", ["creator"]),

  nftApprovals: defineTable({
    contractAddress: v.string(),
    owner: v.string(),
    spender: v.string(),
    tokenId: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  })
    .index("by_contract", ["contractAddress"])
    .index("by_contract_token", ["contractAddress", "tokenId"])
    .index("by_block", ["blockNumber"]),

  nftApprovalsForAll: defineTable({
    contractAddress: v.string(),
    account: v.string(),
    operator: v.string(),
    approved: v.boolean(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  })
    .index("by_contract", ["contractAddress"])
    .index("by_block", ["blockNumber"]),

  nftUriUpdates: defineTable({
    contractAddress: v.string(),
    tokenId: v.string(),
    uri: v.string(),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
  })
    .index("by_contract", ["contractAddress"])
    .index("by_contract_token", ["contractAddress", "tokenId"])
    .index("by_block", ["blockNumber"]),

  listings: defineTable({
    listingId: v.string(),
    marketplaceAddress: v.string(),
    seller: v.string(),
    collection: v.string(),
    tokenId: v.string(),
    price: v.string(),
    currency: v.string(),
    status: v.number(), // 0=Active, 1=Sold, 2=Cancelled
    buyer: v.optional(v.string()),
    blockNumber: v.number(),
    txHash: v.string(),
    timestamp: v.number(),
    soldAtBlock: v.optional(v.number()),
    soldTxHash: v.optional(v.string()),
    soldTimestamp: v.optional(v.number()),
    cancelledAtBlock: v.optional(v.number()),
    cancelledTxHash: v.optional(v.string()),
    cancelledTimestamp: v.optional(v.number()),
  })
    .index("by_marketplace_listing", ["marketplaceAddress", "listingId"])
    .index("by_marketplace", ["marketplaceAddress"])
    .index("by_collection", ["collection"])
    .index("by_seller", ["seller"])
    .index("by_status", ["status"])
    .index("by_marketplace_status", ["marketplaceAddress", "status"]),
  nfts: defineTable({
    collectionAddress: v.string(),
    tokenId: v.string(),
    ownerAddress: v.string(),
    metadataUri: v.string(),
    imageUri: v.optional(v.string()),
  })
    .index("by_collection", ["collectionAddress"])
    .index("by_owner", ["ownerAddress"])
    .index("by_collection_token", ["collectionAddress", "tokenId"]),
});
