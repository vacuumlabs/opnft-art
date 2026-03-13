import "dotenv/config";

import { WebSocketRpcProvider } from "opnet";
import { Address } from "@btc-vision/transaction";
import { networks } from "@btc-vision/bitcoin";
import {
  getIndexerState,
  updateIndexerState,
  insertNftTransfer,
  insertNftApproval,
  insertNftApprovalForAll,
  insertNftUriUpdate,
  insertMyNftContract,
  getAllMyNftContractAddresses,
  insertListing,
  updateListingSold,
  updateListingCancelled,
  insertNft,
} from "./convex/client.js";
import {
  isMyNftTransaction,
  parseNftCollectionEvents,
  isFactoryTransaction,
  parseFactoryCollectionCreated,
  isMarketplaceTransaction,
  parseMarketplaceEvents,
  type MyNftTxLike,
} from "./contracts/index.js";
import {
  fetchMyNftMetadata,
  fetchTokenUri,
  fetchTokenMetadataImageUrl,
} from "./fetchMyNftMetadata.js";
import { applyNotificationCompat } from "./opnet/notificationCompat.js";

function getOptionalEnv(name: string): string | undefined {
  return process.env[name];
}

const network = networks.regtest;

/** Comma-separated list of MyNFT contract addresses (env). */
const ENV_MY_NFT_CONTRACT_ADDRESSES = (() => {
  const raw = getOptionalEnv("MY_NFT_CONTRACT_ADDRESSES");
  if (!raw || raw.trim() === "") return new Set<string>();
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const set = new Set<string>();
  for (const addr of list) {
    set.add(addr.toLowerCase());
  }
  return set;
})();

/** Factory contract address (optional). When set, indexer listens for NFTRegistered and indexes all new MyNFT instances. */
const MY_NFT_FACTORY_ADDRESS = (() => {
  const raw = getOptionalEnv("MY_NFT_FACTORY_ADDRESS");
  if (!raw || raw.trim() === "") return undefined;
  return raw.toLowerCase();
})();

/** Marketplace contract address (optional). When set, indexer listens for marketplace events. */
const MARKETPLACE_CONTRACT_ADDRESS = (() => {
  const raw = getOptionalEnv("MARKETPLACE_CONTRACT_ADDRESS");
  if (!raw || raw.trim() === "") return undefined;
  return raw.toLowerCase();
})();

const OPNET_WS_URL = process.env.OPNET_WS_URL ?? "wss://regtest.opnet.org";
/** RPC URL for view calls (fetching MyNFT metadata). Defaults to WS URL with wss->https. */
const OPNET_RPC_URL =
  process.env.OPNET_RPC_URL ??
  (OPNET_WS_URL.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://"));
const INDEXER_START_BLOCK = process.env.INDEXER_START_BLOCK
  ? parseInt(process.env.INDEXER_START_BLOCK, 10)
  : undefined;
const INDEXER_USE_RECEIPT_FALLBACK = getOptionalEnv("INDEXER_USE_RECEIPT_FALLBACK") === "true";

let lastProcessedBlock: number = -1;

function toTxLike(tx: {
  contractAddress?: string;
  contract_address?: string;
  contractPublicKey?: { toHex(): string };
  contract_public_key?: { toHex(): string };
  events?: Record<string, Array<{ type: string; data: Uint8Array | string }>>;
}): MyNftTxLike {
  const contractAddress =
    tx.contractAddress ??
    tx.contract_address ??
    tx.contractPublicKey?.toHex?.() ??
    (tx.contract_public_key && typeof tx.contract_public_key.toHex === "function"
      ? tx.contract_public_key.toHex()
      : undefined);
  return {
    contractAddress: contractAddress ?? undefined,
    contractTweakedPublicKey:
      tx.contractPublicKey ?? tx.contract_public_key
        ? {
            toString: () =>
              (tx.contractPublicKey ?? tx.contract_public_key)!.toHex(),
          }
        : undefined,
    events: tx.events,
  };
}

/** Ensure set contains both 0x-prefixed and raw-hex forms so RPC format doesn’t matter. */
function ensureBothAddressForms(set: Set<string>): void {
  const toAdd: string[] = [];
  for (const a of set) {
    const lower = a.toLowerCase();
    if (lower.startsWith("0x")) toAdd.push(lower.replace(/^0x/, ""));
    else if (/^[0-9a-f]{64}$/i.test(lower)) toAdd.push("0x" + lower);
  }
  toAdd.forEach((x) => set.add(x));
}

/** Build the set of MyNFT contract addresses: env list + all from DB (factory-registered). */
async function getMyNftAddressSet(): Promise<Set<string>> {
  const set = new Set<string>(ENV_MY_NFT_CONTRACT_ADDRESSES);
  try {
    const fromDb = await getAllMyNftContractAddresses();
    for (const addr of fromDb) {
      set.add(addr.toLowerCase());
    }
  } catch (err) {
    console.warn("Could not fetch MyNFT addresses from DB:", err);
  }
  ensureBothAddressForms(set);
  return set;
}

async function processBlock(
  provider: WebSocketRpcProvider,
  blockNumber: number,
): Promise<void> {
  const block = await provider.getBlock(blockNumber, true);
  const height = Number(block.height);
  const blockTimestamp =
    "time" in block && typeof (block as { time?: number }).time === "number"
      ? (block as { time: number }).time
      : Math.floor(Date.now() / 1000);

  const myNftAddresses = await getMyNftAddressSet();

  for (const tx of block.transactions) {
    const txLike = toTxLike(tx as Parameters<typeof toTxLike>[0]);
    const txHash = (tx as { hash?: string }).hash ?? "unknown";
    const resolved =
      txLike.contractAddress ?? txLike.contractTweakedPublicKey?.toString?.() ?? "";

    if (MY_NFT_FACTORY_ADDRESS && isFactoryTransaction(txLike, MY_NFT_FACTORY_ADDRESS)) {
      const txContractKey = txLike.contractAddress ?? txLike.contractTweakedPublicKey?.toString?.() ?? "";
      let created = parseFactoryCollectionCreated(
        MY_NFT_FACTORY_ADDRESS,
        txLike.events as Record<string, Array<{ type: string; data: Uint8Array | string }>> | undefined,
        txContractKey
      );

      if (created.length === 0 && INDEXER_USE_RECEIPT_FALLBACK && txHash !== "unknown") {
        try {
          const receipt = await provider.getTransactionReceipt(txHash);
          if (receipt && receipt.events) {
            const receiptEvents: Record<string, Array<{ type: string; data: Uint8Array | string }>> = {};
            for (const [addr, evs] of Object.entries(receipt.events)) {
              receiptEvents[addr] = evs.map((e: any) => ({
                type: e.eventType ?? e.type, // fallback to e.type just in case
                data: e.eventData ?? e.data
              }));
            }
            created = parseFactoryCollectionCreated(
              MY_NFT_FACTORY_ADDRESS,
              receiptEvents,
              txContractKey
            );
          }
        } catch (err) {
          console.warn(`Could not fetch receipt for fallback parsing in block ${height}:`, err);
        }
      }

      for (const record of created) {
        const { collectionAddress: nftAddress, creator } = record;
        try {
          const metadata = await fetchMyNftMetadata(nftAddress, OPNET_RPC_URL, network);
          const payload: Parameters<typeof insertMyNftContract>[0] = {
            address: nftAddress,
            registeredAtBlock: height,
            creator,
          };
          if (metadata) {
            if (metadata.name != null) payload.name = metadata.name;
            if (metadata.symbol != null) payload.symbol = metadata.symbol;
            if (metadata.baseURI != null) payload.baseURI = metadata.baseURI;
            if (metadata.maxSupply != null) payload.maxSupply = metadata.maxSupply;
            if (metadata.totalSupply != null) payload.totalSupply = metadata.totalSupply;
            if (metadata.icon != null) payload.icon = metadata.icon;
            if (metadata.banner != null) payload.banner = metadata.banner;
            if (metadata.description != null) payload.description = metadata.description;
            if (metadata.website != null) payload.website = metadata.website;
          }
          await insertMyNftContract(payload);
          myNftAddresses.add(nftAddress.toLowerCase());
        } catch (err) {
          console.error(`Error registering MyNFT ${nftAddress} in block ${height}:`, err);
        }
      }
    }

    let nftContractFromEvents: string | null = null;
    if (
      myNftAddresses.size > 0 &&
      !resolved &&
      txLike.events &&
      Object.keys(txLike.events).length > 0
    ) {
      for (const key of Object.keys(txLike.events)) {
        const norm = key.toLowerCase().replace(/^0x/, "");
        const with0x = norm.length === 64 ? "0x" + norm : key.toLowerCase();
        if (myNftAddresses.has(norm) || myNftAddresses.has(with0x)) {
          nftContractFromEvents = key;
          break;
        }
      }
    }

    let effectiveContract: string | null =
      myNftAddresses.size > 0 && isMyNftTransaction(txLike, myNftAddresses)
        ? (txLike.contractAddress ??
           txLike.contractTweakedPublicKey?.toString?.() ??
           "")
        : nftContractFromEvents;

    if (
      !effectiveContract &&
      myNftAddresses.size > 0 &&
      txLike.contractTweakedPublicKey
    ) {
      const pkHex = txLike.contractTweakedPublicKey.toString();
      const pkNorm = pkHex.toLowerCase().replace(/^0x/, "");
      const pkWith0x = pkNorm.length === 64 ? "0x" + pkNorm : pkHex.toLowerCase();
      if (myNftAddresses.has(pkNorm) || myNftAddresses.has(pkWith0x)) {
        effectiveContract = pkHex;
      }
    }

    if (effectiveContract) {
      const contractAddress = effectiveContract;
      let eventsMap = txLike.events as Record<string, Array<{ type: string; data: Uint8Array | string }>> | undefined;
      const contractKeyLower = contractAddress.toLowerCase();
      const contractAltKey = contractKeyLower.startsWith("0x")
        ? contractKeyLower.replace(/^0x/, "")
        : "0x" + contractKeyLower;
      const hasEventsUnderHex =
        eventsMap?.[contractKeyLower]?.length ||
        eventsMap?.[contractAltKey]?.length;
      if (eventsMap && !hasEventsUnderHex && Object.keys(eventsMap).length > 0) {
        const firstKey = Object.keys(eventsMap)[0];
        const list = eventsMap[firstKey];
        if (list?.length) {
          eventsMap = {
            ...eventsMap,
            [contractAddress]: list,
            [contractKeyLower]: list,
            [contractAltKey]: list,
          };
        }
      }
      let events = parseNftCollectionEvents(
        contractAddress,
        eventsMap,
        {
          contractAddress,
          blockNumber: height,
          txHash,
          timestamp: blockTimestamp,
        },
      );

      if (
        events.transfers.length === 0 &&
        events.approvals.length === 0 &&
        events.approvalsForAll.length === 0 &&
        events.uriUpdates.length === 0 &&
        INDEXER_USE_RECEIPT_FALLBACK &&
        txHash !== "unknown"
      ) {
        try {
          const receipt = await provider.getTransactionReceipt(txHash);
          if (receipt && receipt.events) {
            const receiptKeys = Object.keys(receipt.events);
            const receiptEvents: Record<
              string,
              Array<{ type: string; data: Uint8Array | string }>
            > = {};
            for (const [addr, evs] of Object.entries(receipt.events)) {
              const list = (evs as any[]).map((e: any) => ({
                type: e.eventType ?? e.type,
                data: e.eventData ?? e.data,
              }));
              receiptEvents[addr] = list;
            }
            const rpcContractKey = contractAddress.toLowerCase();
            const rpcContractAlt = rpcContractKey.startsWith("0x")
              ? rpcContractKey.replace(/^0x/, "")
              : "0x" + rpcContractKey;
            if (
              receiptKeys.length === 1 &&
              !receiptEvents[rpcContractKey] &&
              !receiptEvents[rpcContractAlt]
            ) {
              const list = (receipt.events as any)[receiptKeys[0]] as any[];
              const mapped = list.map((e: any) => ({
                type: e.eventType ?? e.type,
                data: e.eventData ?? e.data,
              }));
              receiptEvents[contractAddress] = mapped;
              receiptEvents[rpcContractKey] = mapped;
              receiptEvents[rpcContractAlt] = mapped;
            }
            events = parseNftCollectionEvents(
              contractAddress,
              receiptEvents,
              {
                contractAddress,
                blockNumber: height,
                txHash,
                timestamp: blockTimestamp,
              },
            );
          }
        } catch (err) {
          console.warn(
            `Could not fetch receipt for MyNFT events fallback in block ${height} tx ${txHash}:`,
            err,
          );
        }
      }

      for (const record of events.transfers) {
        try {
          await insertNftTransfer(record);
          
          // Check for mint
          const fromNorm = record.from.replace(/^0x/, "").toLowerCase();
          if (fromNorm === "0000000000000000000000000000000000000000000000000000000000000000") {
            const uriUpdate = events.uriUpdates.find(
              (u) => u.contractAddress.toLowerCase() === record.contractAddress.toLowerCase() && u.tokenId === record.tokenId
            );
            let metadataUri = uriUpdate ? uriUpdate.uri : "";
            if (!metadataUri) {
              metadataUri = await fetchTokenUri(
                record.contractAddress,
                record.tokenId,
                OPNET_RPC_URL,
                network,
              );
            }
            const imageUri = await fetchTokenMetadataImageUrl(metadataUri);
            await insertNft({
              collectionAddress: record.contractAddress,
              tokenId: record.tokenId,
              ownerAddress: record.to,
              metadataUri,
              imageUri: imageUri || undefined,
            });
          }
        } catch (err) {
          console.error(`Error inserting NFT transfer ${txHash} in block ${height}:`, err);
        }
      }
      for (const record of events.approvals) {
        try {
          await insertNftApproval(record);
        } catch (err) {
          console.error(`Error inserting NFT approval ${txHash} in block ${height}:`, err);
        }
      }
      for (const record of events.approvalsForAll) {
        try {
          await insertNftApprovalForAll(record);
        } catch (err) {
          console.error(`Error inserting NFT approvalForAll ${txHash} in block ${height}:`, err);
        }
      }
      for (const record of events.uriUpdates) {
        try {
          await insertNftUriUpdate(record);
        } catch (err) {
          console.error(`Error inserting NFT URI update ${txHash} in block ${height}:`, err);
        }
      }
    }

    if (MARKETPLACE_CONTRACT_ADDRESS && isMarketplaceTransaction(txLike, MARKETPLACE_CONTRACT_ADDRESS)) {
      let eventsMap = txLike.events as Record<string, Array<{ type: string; data: Uint8Array | string }>> | undefined;
      const marketplaceKeyLower = MARKETPLACE_CONTRACT_ADDRESS.toLowerCase();
      const marketplaceAltKey = marketplaceKeyLower.startsWith("0x")
        ? marketplaceKeyLower.replace(/^0x/, "")
        : "0x" + marketplaceKeyLower;

      const hasEventsUnderHex =
        eventsMap?.[marketplaceKeyLower]?.length ||
        eventsMap?.[marketplaceAltKey]?.length;

      if (eventsMap && !hasEventsUnderHex && Object.keys(eventsMap).length > 0) {
        const firstKey = Object.keys(eventsMap)[0];
        const list = eventsMap[firstKey];
        if (list?.length) {
          eventsMap = {
            ...eventsMap,
            [MARKETPLACE_CONTRACT_ADDRESS]: list,
            [marketplaceKeyLower]: list,
            [marketplaceAltKey]: list,
          };
        }
      }

      let events = parseMarketplaceEvents(
        MARKETPLACE_CONTRACT_ADDRESS,
        eventsMap,
        {
          contractAddress: MARKETPLACE_CONTRACT_ADDRESS,
          blockNumber: height,
          txHash,
          timestamp: blockTimestamp,
        },
      );

      if (
        events.listingCreated.length === 0 &&
        events.listingSold.length === 0 &&
        events.listingCancelled.length === 0 &&
        INDEXER_USE_RECEIPT_FALLBACK &&
        txHash !== "unknown"
      ) {
        try {
          const receipt = await provider.getTransactionReceipt(txHash);
          if (receipt && receipt.events) {
            const receiptKeys = Object.keys(receipt.events);
            const receiptEvents: Record<
              string,
              Array<{ type: string; data: Uint8Array | string }>
            > = {};
            for (const [addr, evs] of Object.entries(receipt.events)) {
              const list = (evs as any[]).map((e: any) => ({
                type: e.eventType ?? e.type,
                data: e.eventData ?? e.data,
              }));
              receiptEvents[addr] = list;
            }

            if (
              receiptKeys.length === 1 &&
              !receiptEvents[marketplaceKeyLower] &&
              !receiptEvents[marketplaceAltKey]
            ) {
              const list = (receipt.events as any)[receiptKeys[0]] as any[];
              const mapped = list.map((e: any) => ({
                type: e.eventType ?? e.type,
                data: e.eventData ?? e.data,
              }));
              receiptEvents[MARKETPLACE_CONTRACT_ADDRESS] = mapped;
              receiptEvents[marketplaceKeyLower] = mapped;
              receiptEvents[marketplaceAltKey] = mapped;
            }

            events = parseMarketplaceEvents(
              MARKETPLACE_CONTRACT_ADDRESS,
              receiptEvents,
              {
                contractAddress: MARKETPLACE_CONTRACT_ADDRESS,
                blockNumber: height,
                txHash,
                timestamp: blockTimestamp,
              },
            );
          }
        } catch (err) {
          console.warn(
            `Could not fetch receipt for Marketplace events fallback in block ${height} tx ${txHash}:`,
            err,
          );
        }
      }

      if(events.listingCreated.length > 0) console.log({events: events.listingCreated});

      for (const record of events.listingCreated) {
        try {
          await insertListing(record);
        } catch (err) {
          console.error(`Error inserting listing created ${txHash} in block ${height}:`, err);
        }
      }
      for (const record of events.listingSold) {
        try {
          await updateListingSold(record);
        } catch (err) {
          console.error(`Error updating listing sold ${txHash} in block ${height}:`, err);
        }
      }
      for (const record of events.listingCancelled) {
        try {
          await updateListingCancelled(record);
        } catch (err) {
          console.error(`Error updating listing cancelled ${txHash} in block ${height}:`, err);
        }
      }
    }
  }

  lastProcessedBlock = height;
  await updateIndexerState(height);
}

async function backfillBlocks(
  provider: WebSocketRpcProvider,
  fromBlock: number,
  toBlock: number,
): Promise<void> {
  for (let h = fromBlock; h <= toBlock; h++) {
    try {
      await processBlock(provider, h);
      if ((h - fromBlock + 1) % 10 === 0) {
        console.log(
          `Backfill progress: ${h - fromBlock + 1}/${toBlock - fromBlock + 1} blocks`,
        );
      }
    } catch (err) {
      console.error(`Error processing block ${h} during backfill:`, err);
    }
  }
}

/** Heartbeat interval to detect dead connections (ms). */
const HEARTBEAT_MS = 30_000;
/** Initial reconnect delay (ms). */
const RECONNECT_INITIAL_MS = 2_000;
/** Max reconnect delay (ms). */
const RECONNECT_MAX_MS = 60_000;

/**
 * Run a single indexer session: connect, backfill, subscribe to blocks.
 * Resolves only when the connection is lost (heartbeat fails or WS closes);
 * used so the caller can reconnect.
 */
async function runSession(): Promise<void> {
  const provider = new WebSocketRpcProvider({
    url: OPNET_WS_URL,
    network,
  });
  applyNotificationCompat(provider);

  return new Promise<void>((resolve, reject) => {
    const cleanup = (err?: Error) => {
      if (heartbeatId != null) clearInterval(heartbeatId);
      // Remove listener if provider exposes it (no-op if not)
      const p = provider as unknown as { removeListener?(e: string, fn: () => void): void };
      if (p.removeListener) {
        p.removeListener("close", onClose);
        p.removeListener("error", onError);
      }
      if (err) reject(err);
      else resolve();
    };

    const onClose = () => cleanup(new Error("WebSocket closed"));
    const onError = () => cleanup(new Error("WebSocket error"));

    // Hook into provider's WebSocket close/error if available (opnet may expose EventEmitter)
    const patchable = provider as unknown as { on?(e: string, fn: () => void): void };
    if (typeof patchable.on === "function") {
      patchable.on("close", onClose);
      patchable.on("error", onError);
    }

    let heartbeatId: ReturnType<typeof setInterval> | null = null;

    (async () => {
      try {
        // Initial state from Convex (only matters on first run; lastProcessedBlock is in memory on reconnect)
        let state: { lastProcessedBlock: number } | null = null;
        try {
          state = await getIndexerState();
        } catch (e) {
          console.warn("Could not fetch indexer state from Convex:", e);
        }

        if (state) {
          lastProcessedBlock = state.lastProcessedBlock;
        }

        await provider.connect();

        const currentBlock = Number(await provider.getBlockNumber());
        const fromBlock =
          INDEXER_START_BLOCK != null &&
          (state == null || state.lastProcessedBlock < INDEXER_START_BLOCK)
            ? INDEXER_START_BLOCK
            : lastProcessedBlock + 1;
        if (fromBlock <= currentBlock) {
          console.log(`Backfilling blocks ${fromBlock} to ${currentBlock}`);
          await backfillBlocks(provider, fromBlock, currentBlock);
        }

        await provider.subscribeBlocks(async (notification) => {
          const blockNumber = Number(notification.blockNumber);

          if (lastProcessedBlock >= 0 && blockNumber > lastProcessedBlock + 1) {
            console.log(
              `Gap detected: processing ${lastProcessedBlock + 1} to ${blockNumber - 1}`,
            );
            await backfillBlocks(provider, lastProcessedBlock + 1, blockNumber - 1);
          }

          try {
            await processBlock(provider, blockNumber);
          } catch (err) {
            console.error(`Error processing block ${blockNumber}:`, err);
          }
        });

        console.log("Indexer running (WebSocket blocks subscription).");

        // Heartbeat: if getBlockNumber fails, connection is dead → reconnect
        heartbeatId = setInterval(async () => {
          try {
            await provider.getBlockNumber();
          } catch (err) {
            console.warn("Heartbeat failed, connection likely dead:", err);
            cleanup(err instanceof Error ? err : new Error(String(err)));
          }
        }, HEARTBEAT_MS);
      } catch (err) {
        cleanup(err instanceof Error ? err : new Error(String(err)));
      }
    })();
  });
}

const main = async () => {
  let backoffMs = RECONNECT_INITIAL_MS;

  for (;;) {
    try {
      await runSession();
    } catch (err) {
      console.error("Session ended, reconnecting:", err);
    }

    console.log(`Reconnecting in ${backoffMs}ms...`);
    await new Promise((r) => setTimeout(r, backoffMs));
    backoffMs = Math.min(backoffMs * 2, RECONNECT_MAX_MS);
  }
};

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
