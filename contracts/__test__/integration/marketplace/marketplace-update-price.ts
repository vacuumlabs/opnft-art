/**
 * Standalone integration test: Update a marketplace listing price.
 *
 * IMPORTANT: To run this test, you must have already created a listing using marketplace-create-listing.ts
 * This test updates the price of an existing listing and verifies the change.
 *
 * Run:
 *   npx tsx __test__/integration/marketplace/marketplace-update-price.ts
 *
 * Steps covered:
 *   1. Get listing ID using getListingForToken (collection + tokenId)
 *   2. Update the listing price via updateListingPrice
 *   3. Verify the new price via getListing
 */

import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';
import type { IMarketplace } from '../../../abis/Marketplace';
import MarketplaceABI from '../../../abis/Marketplace.abi';

// ── Config ─────────────────────────────────────────────────────────────────────

const MARKETPLACE_ADDRESS = 'opt1sqrt05ex8qkjcdlyz7h80s2azwvv4ln3lusa2tr03';
const NFT_COLLECTION_ADDRESS = '0xd490e9b07ae1ec3e2c32b6f7d315e9a53867f2c24be4d13c756480def3f42ee2';
const PILL_TOKEN_ADDRESS = '0xb09fc29c112af8293539477e23d8df1d3126639642767d707277131352040cbb';
// Token ID of the NFT listing to update price for
const NFT_TOKEN_ID = 1n;
// New price to set
const NEW_LISTING_PRICE = 20n; // 20 PILL tokens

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

  // ── Step 1: Get listing ID using getListingForToken ────────────────────────
  section('Step 1 — Get listing ID for token');

  const nftCollectionAddressObj = await provider.getPublicKeyInfo(NFT_COLLECTION_ADDRESS, true);
  if (!nftCollectionAddressObj) throw new Error('Failed to get NFT collection address info');

  log('Getting listing for:', {
    collection: NFT_COLLECTION_ADDRESS,
    tokenId: NFT_TOKEN_ID.toString(),
  });

  const getListingForTokenResult = await marketplace.getListingForToken(
    nftCollectionAddressObj,
    NFT_TOKEN_ID,
  );
  if ('error' in getListingForTokenResult) {
    throw new Error(`getListingForToken failed: ${getListingForTokenResult.error}`);
  }

  const listingId = getListingForTokenResult.properties.listingId;
  const currentPrice = getListingForTokenResult.properties.price;
  log('Listing ID', listingId.toString());
  log('Current price', currentPrice.toString());
  log('New price', NEW_LISTING_PRICE.toString());

  // ── Step 2: Update listing price ───────────────────────────────────────────
  section('Step 2 — Update listing price');

  console.log('  Simulating updateListingPrice call...');
  const pillTokenAddressObj = await provider.getPublicKeyInfo(PILL_TOKEN_ADDRESS, true);
  if (!pillTokenAddressObj) throw new Error('Failed to get PILL token address info');

  const updatePriceSim = await marketplace.updateListingPrice(
    listingId,
    NEW_LISTING_PRICE,
    pillTokenAddressObj,
  );
  if ('error' in updatePriceSim) {
    throw new Error(`updateListingPrice simulation failed: ${updatePriceSim.error}`);
  }
  log('updateListingPrice simulation successful', updatePriceSim.properties);

  console.log('  Sending updateListingPrice transaction...');
  const updatePriceTx = await updatePriceSim.sendTransaction(txParams());
  log('updateListingPrice txid', updatePriceTx.transactionId);

  console.log('  Polling for price update confirmation...');
  await poll(async () => {
    const r = await marketplace.getListing(listingId);
    if ('error' in r) return false;
    const price = typeof r.properties.price === 'bigint' 
      ? r.properties.price 
      : BigInt((r.properties.price as any).toString());
    return price === NEW_LISTING_PRICE ? true : false;
  });
  console.log('\n  ✓ Price updated on-chain');

  // ── Step 3: Verify new price via getListing ────────────────────────────────
  section('Step 3 — Verify updated listing details');

  const listingResult = await marketplace.getListing(listingId);
  if ('error' in listingResult) throw new Error(`getListing failed: ${listingResult.error}`);

  const listing = listingResult.properties;
  const verifiedPrice = typeof listing.price === 'bigint' 
    ? listing.price 
    : BigInt((listing.price as any).toString());

  log('Listing ID', listingId.toString());
  log('Seller', listing.seller);
  log('Collection', listing.collection);
  log('Token ID', listing.tokenId.toString());
  log('Updated price', verifiedPrice.toString());
  log('Currency', listing.currency);
  log('Status', listing.status);

  if (verifiedPrice !== NEW_LISTING_PRICE) {
    throw new Error(`Price verification failed: expected ${NEW_LISTING_PRICE}, got ${verifiedPrice}`);
  }
  console.log('  ✓ Price verified');

  section('All steps completed ✓');
  log('Listing ID', listingId.toString());
  log('Old price (in PILL)', currentPrice.toString());
  log('New price (in PILL)', verifiedPrice.toString());
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
