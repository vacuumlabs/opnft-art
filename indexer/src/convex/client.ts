import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api.js";
import type { Id } from "../../../convex/_generated/dataModel";

const CONVEX_URL = process.env.CONVEX_URL;
if (!CONVEX_URL) {
  throw new Error("CONVEX_URL environment variable is required.");
}

export const convexClient = new ConvexHttpClient(CONVEX_URL, {
  logger: false,
});

export async function insertNftTransfer(args: {
  contractAddress: string;
  operator: string;
  from: string;
  to: string;
  tokenId: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<Id<"nftTransfers">> {
  return convexClient.mutation(api.nftTransfers.insertNftTransfer, args);
}

export async function insertMyNftContract(args: {
  address: string;
  registeredAtBlock: number;
  creator?: string;
  name?: string;
  symbol?: string;
  baseURI?: string;
  maxSupply?: string;
  totalSupply?: string;
  icon?: string;
  banner?: string;
  description?: string;
  website?: string;
}): Promise<Id<"myNftContracts">> {
  return convexClient.mutation(api.myNftContracts.insertMyNftContract, args);
}

export async function getAllMyNftContractAddresses(): Promise<string[]> {
  return convexClient.query(api.myNftContracts.getAllMyNftContractAddresses);
}

export async function updateIndexerState(
  lastProcessedBlock: number,
): Promise<Id<"indexerState">> {
  return convexClient.mutation(api.indexerState.updateIndexerState, {
    lastProcessedBlock,
  });
}

export async function getIndexerState(): Promise<{
  _id: Id<"indexerState">;
  lastProcessedBlock: number;
  updatedAt: number;
} | null> {
  return convexClient.query(api.indexerState.getIndexerState);
}

export async function insertNftApproval(args: {
  contractAddress: string;
  owner: string;
  spender: string;
  tokenId: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<Id<"nftApprovals">> {
  return convexClient.mutation(api.nftEvents.insertNftApproval, args);
}

export async function insertNftApprovalForAll(args: {
  contractAddress: string;
  account: string;
  operator: string;
  approved: boolean;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<Id<"nftApprovalsForAll">> {
  return convexClient.mutation(api.nftEvents.insertNftApprovalForAll, args);
}

export async function insertNftUriUpdate(args: {
  contractAddress: string;
  tokenId: string;
  uri: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<Id<"nftUriUpdates">> {
  return convexClient.mutation(api.nftEvents.insertNftUriUpdate, args);
}

export async function insertListing(args: {
  listingId: string;
  marketplaceAddress: string;
  seller: string;
  collection: string;
  tokenId: string;
  price: string;
  currency: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<Id<"listings">> {
  return convexClient.mutation(api.marketplaceListings.insertListing, args);
}

export async function updateListingSold(args: {
  marketplaceAddress: string;
  listingId: string;
  buyer: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<void> {
  await convexClient.mutation(api.marketplaceListings.updateListingSold, args);
}

export async function updateListingCancelled(args: {
  marketplaceAddress: string;
  listingId: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}): Promise<void> {
  await convexClient.mutation(
    api.marketplaceListings.updateListingCancelled,
    args,
  );
}

export async function insertNft(args: {
  collectionAddress: string;
  tokenId: string;
  ownerAddress: string;
  metadataUri: string;
  imageUri?: string;
}): Promise<Id<"nfts">> {
  return convexClient.mutation(api.nfts.insertNft, args);
}
