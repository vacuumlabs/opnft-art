import { BinaryReader } from "@btc-vision/transaction";

const ADDRESS_BYTE_LENGTH = 32;

/** Tx-like shape for event parsing (same as MyNftTxLike). */
export interface FactoryTxLike {
  contractAddress?: string;
  contractTweakedPublicKey?: { toString(): string };
  events?: Record<string, Array<{ type: string; data: Uint8Array | string }>>;
}

function getContractAddress(tx: FactoryTxLike): string | undefined {
  return tx.contractAddress ?? tx.contractTweakedPublicKey?.toString?.() ?? undefined;
}

/**
 * Returns true if the transaction targets the factory contract.
 */
export function isFactoryTransaction(
  transaction: FactoryTxLike,
  factoryAddress: string,
): boolean {
  const target = getContractAddress(transaction);
  if (!target) return false;
  return target.toLowerCase() === factoryAddress.toLowerCase();
}

/** Event shape from receipt. */
export interface TxEventLike {
  type: string;
  data: Uint8Array | string;
}

export interface CollectionCreatedRecord {
  creator: string;
  collectionAddress: string;
}

/**
 * Parse factory "CollectionCreated" event: creator(32), collection(32).
 * Returns the parsed record or null.
 */
function parseCollectionCreatedEvent(eventData: Uint8Array): CollectionCreatedRecord | null {
  if (eventData.length < ADDRESS_BYTE_LENGTH * 2) return null;
  try {
    const reader = new BinaryReader(eventData);
    const creator = reader.readAddress().toHex();
    const collectionAddress = reader.readAddress().toHex();
    return { creator, collectionAddress };
  } catch (err: any) {
    return null;
  }
}

/**
 * Parse all "CollectionCreated" events from a transaction targeting the factory.
 * Returns list of parsed records.
 */
export function parseFactoryCollectionCreated(
  factoryContractAddress: string,
  events: Record<string, TxEventLike[]> | undefined,
  txContractKey?: string,
): CollectionCreatedRecord[] {
  const out: CollectionCreatedRecord[] = [];
  const keysToTry = new Set([factoryContractAddress.toLowerCase()]);
  if (txContractKey) keysToTry.add(txContractKey.toLowerCase());
  
  if (events) {
    for (const k of Object.keys(events)) {
      keysToTry.add(k.toLowerCase());
    }
  }

  const seen = new Set<string>();

  for (const key of keysToTry) {
    const eventList = events?.[key] ?? [];

    for (const ev of eventList) {
      if (ev.type !== "CollectionCreated") continue;
      const data =
        typeof ev.data === "string"
          ? new Uint8Array(Buffer.from(ev.data, "base64"))
          : ev.data;
      const record = parseCollectionCreatedEvent(data);
      if (record) {
        const str = JSON.stringify(record);
        if (!seen.has(str)) {
          seen.add(str);
          out.push(record);
        }
      }
    }
  }
  return out;
}
