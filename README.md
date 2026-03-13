# opnft.art — NFT marketplace on OPNet

Discover, collect, and trade NFTs on the [OPNet](https://opnet.org) protocol. This project runs on **OPNet testnet** and was built for the OPNet vibecoding challenge (week 3).

## Repository structure

This is a monorepo with npm workspaces:

- **[frontend](frontend/README.md)** — Next.js web app (Explore, Create collection, Profile, NFT detail)
- **[contracts](contracts/README.md)** — OPNet smart contracts: NFT collections (NFTCollection, NFTCollectionFactory), Marketplace, and vesting template
- **[indexer](indexer/README.md)** — OPNet event indexer: subscribes to blocks, parses NFT and marketplace events, writes to Convex
- **convex** — [Convex](https://convex.dev) backend ([convex/README.md](convex/README.md)): indexer state, NFT transfers/approvals, collection metadata, marketplace listings

## Prerequisites

- **Node.js** (LTS recommended)
- **npm** or **pnpm**
- **Convex CLI** (optional, for `convex dev`): `npm i -g convex` or use `npx convex`

## Quick start

1. **Install dependencies** (from repo root):

   ```bash
   npm install
   ```

2. **Convex**: Deploy or run Convex dev from the project root (see [Convex docs](https://docs.convex.dev)):

   ```bash
   npx convex dev
   ```

3. **Frontend**: See [frontend/README.md](frontend/README.md). From `frontend/` run `npm run dev` and open the app in the browser.

4. **Indexer**: See [indexer/README.md](indexer/README.md). Set env (e.g. from `indexer/.env.example`), then from repo root or `indexer/`: `npm run start` (in the indexer workspace).

5. **Contracts**: Compile and test from `contracts/` with the Makefile: `make help`, `make compile`, `make test`.

## Work in progress

This project is still **work in progress**.

- **BTC payment feature**: Smart contract and backend are done; **frontend is pending** (paid mint flow in the UI).
- **Many UI improvements are pending.**
