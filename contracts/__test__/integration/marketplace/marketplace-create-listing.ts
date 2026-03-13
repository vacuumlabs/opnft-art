/**
 * Standalone integration test: Create a marketplace listing.
 *
 * IMPORTANT: To run this test, your wallet must already own the NFT at the hardcoded address.
 * The test creates a listing for an existing NFT and retrieves listing details.
 *
 * Run:
 *   npx tsx __test__/integration/marketplace-create-listing.ts
 *
 * Steps covered:
 *   1. Approve marketplace to transfer the NFT
 *   2. Create a listing for the NFT
 *   3. Retrieve listing details via getListing
 */

import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';
import type { INFTCollection } from '../../../abis/NFTCollection';
import type { IOP721 } from '../../../abis/OP721';
import type { IMarketplace } from '../../../abis/Marketplace';
import NFTCollectionAbi from '../../../abis/NFTCollection.abi';
import OP721Abi from '../../../abis/OP721.abi';
import MarketplaceABI from '../../../abis/Marketplace.abi';

// ── Config ─────────────────────────────────────────────────────────────────────

const MARKETPLACE_ADDRESS = 'opt1sqrt05ex8qkjcdlyz7h80s2azwvv4ln3lusa2tr03';
const NFT_COLLECTION_ADDRESS = '0xd490e9b07ae1ec3e2c32b6f7d315e9a53867f2c24be4d13c756480def3f42ee2';
const PILL_TOKEN_ADDRESS = '0xb09fc29c112af8293539477e23d8df1d3126639642767d707277131352040cbb';
// Token ID of the NFT to list. 
// If you minted 1 NFT, check the mint transaction output for firstTokenId, or try 1, 2, etc.
// The test will help you find your token ID by checking ownership.
const NFT_TOKEN_ID = 1n;
const LISTING_PRICE = 10n; // 10 PILL tokens

const RPC_URL = 'https://testnet.opnet.org';
const network = networks.opnetTestnet;

const WIF = process.env.WIF ?? '';
const MLDSA_PRIVATE_KEY = process.env.MLDSA_PRIVATE_KEY ?? '';

if (!WIF || !MLDSA_PRIVATE_KEY) {
  console.error('Missing required env vars: WIF, MLDSA_PRIVATE_KEY. Check .env file.');
  process.exit(1);
}

const wallet = Wallet.fromWif(WIF, MLDSA_PRIVATE_KEY, network);
const provider = new JSONRpcProvider({ url: RPC_URL, network });

// ── Helpers ───────────────────────────────────────────────────────────────────

const myP2TR = wallet.address.p2tr(network);

// Combined ABI: NFTCollection custom methods + OP721 base methods (no duplicates)
const collectionFullAbi: any = [
  ...NFTCollectionAbi,
  ...OP721Abi.filter((entry) => {
    const name = (entry as { name?: string }).name;
    return !name || !NFTCollectionAbi.some((e) => (e as { name?: string }).name === name);
  }),
];

type IFullCollection = INFTCollection & IOP721;

function txParams(): TransactionParameters {
  return {
    signer: wallet.keypair,
    mldsaSigner: wallet.mldsaKeypair,
    refundTo: wallet.p2tr,
    maximumAllowedSatToSpend: 100_000n,
    feeRate: 10,
    network,
  };
}

function log(label: string, value: unknown): void {
  console.log(`  [${label}]`, value);
}

function section(title: string): void {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${title}`);
  console.log('─'.repeat(60));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function poll<T>(
  check: () => Promise<T | null | false | undefined>,
  intervalMs = 5_000,
  timeoutMs = 1_200_000, // 20 minutes
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let attempts = 0;
  while (true) {
    attempts++;
    let result: T | null | false | undefined = false;
    try {
      result = await check();
    } catch {
      result = false;
    }
    if (result) return result as T;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for on-chain state after ${attempts} attempts`);
    process.stdout.write('.');
    await sleep(intervalMs);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  section('Wallet Setup');
  log('P2TR address', myP2TR);
  log('Public key', wallet.keypair.publicKey.toString('hex'));

  const balance = await provider.getBalance(myP2TR);
  log('Balance', `${balance} sats`);
  if (balance < 50_000n) {
    throw new Error(`Balance too low (${balance} sats). Fund ${myP2TR} on the testnet faucet.`);
  }

  const marketplaceAddressInfo = await provider.getPublicKeyInfo(MARKETPLACE_ADDRESS, true);
  const myAddress = await provider.getPublicKeyInfo(myP2TR, false);

  if (!myAddress) {
    throw new Error('Failed to resolve wallet address info.');
  }

  const marketplace = getContract<IMarketplace>(
    marketplaceAddressInfo,
    MarketplaceABI,
    provider,
    network,
    myAddress,
  );

  const nftCollection = getContract<IFullCollection>(
    NFT_COLLECTION_ADDRESS,
    collectionFullAbi,
    provider,
    network,
    myAddress,
  );

  // ── Step 1: Verify NFT ownership ───────────────────────────────────────────
  section('Step 1 — Verify NFT ownership');

  const ownerResult = await nftCollection.ownerOf(NFT_TOKEN_ID);
  if ('error' in ownerResult) throw new Error(`ownerOf failed: ${ownerResult.error}`);
  const ownerAddress = ownerResult.properties.owner as unknown as any;
  const ownerHex = typeof ownerAddress === 'string' ? ownerAddress : ownerAddress.toString?.() || String(ownerAddress);
  log('Token owner (hex)', ownerHex);
  log('My address (opt1)', myP2TR);

  const myAddressStr = (myAddress as any).toString?.() || String(myAddress);
  log('My address (from provider)', myAddressStr);

  if ((ownerResult.properties.owner as any).toBigInt?.() !== (myAddress as any).toBigInt?.()) {
    throw new Error(`Token ${NFT_TOKEN_ID} is owned by: ${ownerHex}\nYour address is: ${myAddressStr}\n\nTry changing NFT_TOKEN_ID to find your token (try 0, 1, 2, etc).`);
  }
  console.log('  ✓ You own the NFT');

  // ── Step 2: Approve marketplace to transfer NFT ────────────────────────────
  section('Step 2 — Approve marketplace to transfer NFT');

  const marketplaceAddressObj = await provider.getPublicKeyInfo(MARKETPLACE_ADDRESS, true);
  if (!marketplaceAddressObj) throw new Error('Failed to get marketplace address info');
  log('Marketplace address object', marketplaceAddressObj);
  
  console.log('  Simulating setApprovalForAll call...');
  const approveAllSim = await nftCollection.setApprovalForAll(marketplaceAddressObj, true);
  if ('error' in approveAllSim) {
    throw new Error(`setApprovalForAll simulation failed: ${approveAllSim.error}`);
  }
  log('setApprovalForAll simulation successful', approveAllSim.properties);

  console.log('  Sending setApprovalForAll transaction...');
  const approveAllTx = await approveAllSim.sendTransaction(txParams());
  log('setApprovalForAll txid', approveAllTx.transactionId);

  console.log('  Polling for approval confirmation...');
  await poll(async () => {
    const r = await nftCollection.isApprovedForAll(myAddress, marketplaceAddressObj);
    if ('error' in r) return false;
    return r.properties.approved ? true : false;
  });
  console.log('\n  ✓ Marketplace approved (approval-for-all)');

  // ── Step 3: Create listing ─────────────────────────────────────────────────
  section('Step 3 — Create marketplace listing');

  log('Creating listing with:', {
    collection: NFT_COLLECTION_ADDRESS,
    tokenId: NFT_TOKEN_ID.toString(),
    price: LISTING_PRICE.toString(),
    currency: PILL_TOKEN_ADDRESS,
  });

  const nftCollectionAddressObj = await provider.getPublicKeyInfo(NFT_COLLECTION_ADDRESS, true);
  const pillTokenAddressObj = await provider.getPublicKeyInfo(PILL_TOKEN_ADDRESS, true);
  
  if (!nftCollectionAddressObj) throw new Error('Failed to get NFT collection address info');
  if (!pillTokenAddressObj) throw new Error('Failed to get PILL token address info');

  const createListingSim = await marketplace.createListing(
    nftCollectionAddressObj,
    NFT_TOKEN_ID,
    LISTING_PRICE,
    pillTokenAddressObj,
  );
  if ('error' in createListingSim) throw new Error(`createListing sim failed: ${createListingSim.error}`);
  const simulatedListingId = createListingSim.properties.listingId;
  log('Simulated listing ID', simulatedListingId.toString());

  const createListingTx = await createListingSim.sendTransaction(txParams());
  log('createListing txid', createListingTx.transactionId);

  console.log('  Polling for listing creation...');
  const listingId = await poll(async () => {
    const start = simulatedListingId > 10n ? simulatedListingId - 10n : 1n;
    const end = simulatedListingId + 50n;

    for (let id = start; id < end; id++) {
      try {
        const r = await marketplace.getListing(id);
        if ('error' in r) continue;

        const seller = (r.properties as any).seller as any;
        const collection = (r.properties as any).collection as any;
        const tokenIdRaw = (r.properties as any).tokenId as unknown;
        const tokenId = typeof tokenIdRaw === 'bigint' ? tokenIdRaw : BigInt((tokenIdRaw as any).toString());

        const sellerOk = seller?.toBigInt?.() === (myAddress as any).toBigInt?.();
        const collectionOk = collection?.toBigInt?.() === nftCollectionAddressObj.toBigInt?.();
        const tokenOk = tokenId === NFT_TOKEN_ID;
        if (sellerOk && collectionOk && tokenOk) {
          return id;
        }
      } catch {
        continue;
      }
    }

    return false;
  });
  console.log('\n  ✓ Listing created on-chain');

  // ── Step 4: Retrieve and display listing details ────────────────────────────
  section('Step 4 — Retrieve listing details');

  const listingResult = await marketplace.getListing(listingId);
  if ('error' in listingResult) throw new Error(`getListing failed: ${listingResult.error}`);

  const listing = listingResult.properties;
  log('Listing ID', listingId.toString());
  log('Seller', listing.seller);
  log('Collection', listing.collection);
  log('Token ID', listing.tokenId.toString());
  log('Price', listing.price.toString());
  log('Currency', listing.currency);
  log('Status', listing.status);

  section('All steps completed ✓');
  log('Listing ID (for buy test)', listingId.toString());
  log('Seller address', listing.seller);
  log('Collection address', listing.collection);
  log('Token ID', listing.tokenId.toString());
  log('Price (in PILL)', listing.price.toString());
  log('Currency address', listing.currency);
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
