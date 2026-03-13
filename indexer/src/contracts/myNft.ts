import { BinaryReader } from "@btc-vision/transaction";

const ADDRESS_BYTE_LENGTH = 32;
const U256_BYTE_LENGTH = 32;

/** Tx-like shape used by the indexer for event parsing. */
export interface MyNftTxLike {
  contractAddress?: string;
  contractTweakedPublicKey?: { toString(): string };
  events?: Record<string, Array<{ type: string; data: Uint8Array | string }>>;
}

export interface NftTransferRecord {
  contractAddress: string;
  operator: string;
  from: string;
  to: string;
  tokenId: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface NftTransferParseContext {
  contractAddress: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

/**
 * Returns the contract address from a tx-like (P2OP or raw).
 */
function getContractAddress(tx: MyNftTxLike): string | undefined {
  const a = tx.contractAddress ?? tx.contractTweakedPublicKey?.toString?.();
  return a ?? undefined;
}

/**
 * Returns true if the transaction targets one of the configured MyNFT contract addresses.
 * Addresses are compared in lowercase; contractAddress from block is typically P2OP.
 */
export function isMyNftTransaction(
  transaction: MyNftTxLike,
  myNftContractAddresses: Set<string>,
): boolean {
  const target = getContractAddress(transaction);
  if (!target) return false;
  return myNftContractAddresses.has(target.toLowerCase());
}

/**
 * Parse MyNFT "Transferred" event data: operator(32), from(32), to(32), amount(32).
 * For OP721, amount is the tokenId.
 */
function parseTransferredEvent(
  eventData: Uint8Array,
  ctx: NftTransferParseContext,
): NftTransferRecord | null {
  const expectedLen =
    ADDRESS_BYTE_LENGTH * 3 + U256_BYTE_LENGTH; /* operator, from, to, amount */
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    const operator = reader.readAddress().toHex();
    const from = reader.readAddress().toHex();
    const to = reader.readAddress().toHex();
    const tokenId = reader.readU256(true).toString();
    return {
      contractAddress: ctx.contractAddress,
      operator,
      from,
      to,
      tokenId,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

export interface NftApprovalRecord {
  contractAddress: string;
  owner: string;
  spender: string;
  tokenId: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface NftApprovalForAllRecord {
  contractAddress: string;
  account: string;
  operator: string;
  approved: boolean;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

export interface NftUriUpdateRecord {
  contractAddress: string;
  tokenId: string;
  uri: string;
  blockNumber: number;
  txHash: string;
  timestamp: number;
}

/** Event shape from receipt. */
export interface TxEventLike {
  type: string;
  data: Uint8Array | string;
}

function parseApprovedEvent(
  eventData: Uint8Array,
  ctx: NftTransferParseContext,
): NftApprovalRecord | null {
  const expectedLen = ADDRESS_BYTE_LENGTH * 2 + U256_BYTE_LENGTH;
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    const owner = reader.readAddress().toHex();
    const spender = reader.readAddress().toHex();
    const tokenId = reader.readU256(true).toString();
    return {
      contractAddress: ctx.contractAddress,
      owner,
      spender,
      tokenId,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

function parseApprovedForAllEvent(
  eventData: Uint8Array,
  ctx: NftTransferParseContext,
): NftApprovalForAllRecord | null {
  const expectedLen = ADDRESS_BYTE_LENGTH * 2 + 1;
  if (eventData.length < expectedLen) return null;
  try {
    const reader = new BinaryReader(eventData);
    const account = reader.readAddress().toHex();
    const operator = reader.readAddress().toHex();
    const approved = reader.readBoolean();
    return {
      contractAddress: ctx.contractAddress,
      account,
      operator,
      approved,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

function parseUriEvent(
  eventData: Uint8Array,
  ctx: NftTransferParseContext,
): NftUriUpdateRecord | null {
  if (eventData.length < 4) return null;
  try {
    const reader = new BinaryReader(eventData);
    const uri = reader.readStringWithLength();
    const tokenId = reader.readU256(true).toString();
    return {
      contractAddress: ctx.contractAddress,
      tokenId,
      uri,
      blockNumber: ctx.blockNumber,
      txHash: ctx.txHash,
      timestamp: ctx.timestamp,
    };
  } catch {
    return null;
  }
}

export interface NftCollectionEvents {
  transfers: NftTransferRecord[];
  approvals: NftApprovalRecord[];
  approvalsForAll: NftApprovalForAllRecord[];
  uriUpdates: NftUriUpdateRecord[];
}

/**
 * Parse all known NFTCollection events from a transaction targeting a MyNFT contract.
 * Events are keyed by contract address (lowercase) in tx.events.
 */
export function parseNftCollectionEvents(
  contractAddress: string,
  events: Record<string, TxEventLike[]> | undefined,
  ctx: NftTransferParseContext,
): NftCollectionEvents {
  const result: NftCollectionEvents = {
    transfers: [],
    approvals: [],
    approvalsForAll: [],
    uriUpdates: [],
  };
  const contractKey = contractAddress.toLowerCase();
  const altKey = contractKey.startsWith("0x")
    ? contractKey.replace(/^0x/, "")
    : "0x" + contractKey;
  const eventList =
    events?.[contractKey] ?? events?.[altKey] ?? [];

  for (const ev of eventList) {
    const data =
      typeof ev.data === "string"
        ? new Uint8Array(Buffer.from(ev.data, "base64"))
        : ev.data;

    if (ev.type === "Transferred" || ev.type === "Transfer") {
      const record = parseTransferredEvent(data, ctx);
      if (record) result.transfers.push(record);
    } else if (ev.type === "Approved") {
      const record = parseApprovedEvent(data, ctx);
      if (record) result.approvals.push(record);
    } else if (ev.type === "ApprovedForAll") {
      const record = parseApprovedForAllEvent(data, ctx);
      if (record) result.approvalsForAll.push(record);
    } else if (ev.type === "URI") {
      const record = parseUriEvent(data, ctx);
      if (record) result.uriUpdates.push(record);
    }
  }

  return result;
}
