import { BinaryReader } from "@btc-vision/transaction";
import { TxEventLike } from "./myNft.js";

const ADDRESS_BYTE_LENGTH = 32;
const U256_BYTE_LENGTH = 32;

export interface MarketplaceTxLike {
  contractAddress?: string;
  contractTweakedPublicKey?: { toString(): string };
  events?: Record<string, Array<{ type: string; data: Uint8Array | string }>>;
}

function getContractAddress(tx: MarketplaceTxLike): string | undefined {
  return tx.contractAddress ?? tx.contractTweakedPublicKey?.toString?.() ?? undefined;
}

export function isMarketplaceTransaction(
  transaction: MarketplaceTxLike,
  marketplaceAddress: string,
): boolean {
  const target = getContractAddress(transaction);
  if (!target) return false;
  return target.toLowerCase() === marketplaceAddress.toLowerCase();
}

export interface ListingCreatedRecord {
  marketplaceAddress: string;
  listingId: string;
  seller: string;
  collection: string;
  tokenId: string;
  price: string;
  currency: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface ListingSoldRecord {
  marketplaceAddress: string;
  listingId: string;
  seller: string;
  buyer: string;
  collection: string;
  tokenId: string;
  price: string;
  currency: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface ListingCancelledRecord {
  marketplaceAddress: string;
  listingId: string;
  seller: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface MarketplaceParseContext {
  contractAddress: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

function parseListingCreatedEvent(
  eventData: Uint8Array,
  ctx: MarketplaceParseContext,
): ListingCreatedRecord | null {
  const expectedLen = U256_BYTE_LENGTH * 3 + ADDRESS_BYTE_LENGTH * 3;
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    const listingId = reader.readU256(true).toString();
    const seller = reader.readAddress().toHex();
    const collection = reader.readAddress().toHex();
    const tokenId = reader.readU256(true).toString();
    const price = reader.readU256(true).toString();
    const currency = reader.readAddress().toHex();
    return {
      marketplaceAddress: ctx.contractAddress,
      listingId,
      seller,
      collection,
      tokenId,
      price,
      currency,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

function parseListingSoldEvent(
  eventData: Uint8Array,
  ctx: MarketplaceParseContext,
): ListingSoldRecord | null {
  const expectedLen = U256_BYTE_LENGTH * 3 + ADDRESS_BYTE_LENGTH * 4;
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    
    // We restore original parsing for ListingSold
    const listingId = reader.readU256(true).toString();
    const seller = reader.readAddress().toHex();
    const buyer = reader.readAddress().toHex();
    const collection = reader.readAddress().toHex();
    const tokenId = reader.readU256(true).toString();
    const price = reader.readU256(true).toString();
    const currency = reader.readAddress().toHex();
    return {
      marketplaceAddress: ctx.contractAddress,
      listingId,
      seller,
      buyer,
      collection,
      tokenId,
      price,
      currency,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch(err) {
    console.log({err});
    return null;
  }
}

function parseListingCancelledEvent(
  eventData: Uint8Array,
  ctx: MarketplaceParseContext,
): ListingCancelledRecord | null {
  const expectedLen = U256_BYTE_LENGTH + ADDRESS_BYTE_LENGTH;
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    const listingId = reader.readU256(true).toString();
    const seller = reader.readAddress().toHex();
    return {
      marketplaceAddress: ctx.contractAddress,
      listingId,
      seller,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

export interface MarketplaceEvents {
  listingCreated: ListingCreatedRecord[];
  listingSold: ListingSoldRecord[];
  listingCancelled: ListingCancelledRecord[];
}

export function parseMarketplaceEvents(
  marketplaceAddress: string,
  events: Record<string, TxEventLike[]> | undefined,
  ctx: MarketplaceParseContext,
): MarketplaceEvents {
  const result: MarketplaceEvents = {
    listingCreated: [],
    listingSold: [],
    listingCancelled: [],
  };

  if (events) {
    // Collect all unique event objects from ALL keys for the marketplace contract.
    // Why? The transaction might have been sent to an intermediary router or 
    // the smart contract engine might use the caller's address as the key.
    // To safely extract marketplace events, we simply iterate through all events 
    // that belong to this transaction, and if they're "ListingCreated", "ListingSold", 
    // or "ListingCancelled", we attempt to parse them.
    // We already know this is a Marketplace transaction because of isMarketplaceTransaction.

    const allEvents = new Set<{ type: string; data: Uint8Array | string }>();
    for (const eventList of Object.values(events)) {
      for (const ev of eventList) {
        allEvents.add(ev);
      }
    }

    for (const ev of allEvents) {
      const data =
        typeof ev.data === "string"
          ? new Uint8Array(Buffer.from(ev.data, "base64"))
          : ev.data;

      if (ev.type === "ListingCreated") {
        const record = parseListingCreatedEvent(data, ctx);
        if (record) result.listingCreated.push(record);
      } else if (ev.type === "ListingSold") {
        const record = parseListingSoldEvent(data, ctx);
        if (record) result.listingSold.push(record);
      } else if (ev.type === "ListingCancelled") {
        const record = parseListingCancelledEvent(data, ctx);
        if (record) result.listingCancelled.push(record);
      }
    }
  }

  return result;
}
