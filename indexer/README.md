# Indexer — OPNet events to Convex

Node service that connects to OPNet via WebSocket, subscribes to new blocks, parses NFT collection, factory, and marketplace events, and writes them to the Convex backend. The frontend uses this data to display collections, NFTs, and listings.

## What it does

- Listens for **factory** events (e.g. CollectionCreated) and registers new NFT collection contracts.
- Indexes **NFT collection** events: transfers, approvals, URI updates; fetches token metadata and populates the `nfts` table.
- Listens for **marketplace** events: ListingCreated, ListingSold, ListingCancelled.

## Prerequisites

- Convex project deployed and Convex env vars set (see below).
- OPNet node URL (testnet or regtest).

## Environment

Copy `.env.example` to `.env` and fill in the values. Main variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `OPNET_WS_URL` | Yes | WebSocket URL for OPNet (e.g. `wss://testnet.opnet.org`) |
| `OPNET_RPC_URL` | No | RPC URL for view calls (defaults to WS URL with wss→https) |
| `CONVEX_DEPLOYMENT` / `CONVEX_URL` | Yes* | Convex deployment (set by `npx convex dev` or Convex dashboard) |
| `MY_NFT_FACTORY_ADDRESS` | No | When set, indexer listens for CollectionCreated and indexes all new NFT collections |
| `MARKETPLACE_CONTRACT_ADDRESS` | No | When set, indexer indexes marketplace listing events |
| `MY_NFT_CONTRACT_ADDRESSES` | No | Comma-separated NFT collection addresses to index (if not using factory) |
| `INDEXER_START_BLOCK` | No | Block number to start indexing from (for backfill) |
| `INDEXER_USE_RECEIPT_FALLBACK` | No | Set to `true` to use transaction receipt fallback when block events are missing |

\* Convex CLI typically injects `CONVEX_URL` when running `npx convex dev`; for the indexer process you may need to set these in `.env` from the Convex dashboard or `npx convex env`.

## Run

From the repository root (workspace install):

```bash
npm install
cd indexer && npm run start
```

Or from the `indexer` directory:

```bash
npm install
npm run start
```

This runs `tsx src/index.ts`: connects to OPNet, loads last processed block from Convex, backfills if needed, then subscribes to new blocks and processes events.

## Work in progress

- Backend/indexer for BTC payment and marketplace is done; frontend is pending.
- Many UI improvements are pending.
