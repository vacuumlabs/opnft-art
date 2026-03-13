# opnft.art — Frontend

Web app for discovering, collecting, and trading NFTs on OPNet: Explore collections, view NFT details, create collections, and manage your profile.

## Main routes

| Path | Description |
|------|-------------|
| `/` | Home |
| `/explore` | Explore NFTs and collections |
| `/collection/:contractAddress` | Collection page |
| `/nfts/:contractAddress/:tokenId` | NFT detail |
| `/create` | Create a new collection |
| `/profile/:walletAddress` | User profile |

## Environment

Copy `env.public` to `.env` (or `.env.local`) and fill in the values. Main variables include collection factory address, marketplace contract, and any Supabase/Convex URLs used by the app.

## Work in progress

- **BTC payment** flow in the frontend is pending (smart contract and backend are done).
- **Many UI improvements** are pending.

---

## Getting Started

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying the source in `src/`. The page auto-updates as you edit.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
