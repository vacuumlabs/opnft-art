/**
 * Standalone integration test: Buy an existing marketplace listing.
 *
 * Run:
 *   npx tsx __test__/integration/marketplace-buy.ts
 */

import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';

import type { IMarketplace } from '../../../abis/Marketplace';
import type { IOP20 } from '../../../abis/OP20';
import type { INFTCollection } from '../../../abis/NFTCollection';
import type { IOP721 } from '../../../abis/OP721';

import MarketplaceABI from '../../../abis/Marketplace.abi';
import OP20Abi from '../../../abis/OP20.abi';
import NFTCollectionAbi from '../../../abis/NFTCollection.abi';
import OP721Abi from '../../../abis/OP721.abi';

// ── Config ─────────────────────────────────────────────────────────────────────

const MARKETPLACE_ADDRESS = 'opt1sqrt05ex8qkjcdlyz7h80s2azwvv4ln3lusa2tr03';
const NFT_COLLECTION_ADDRESS = '0xd490e9b07ae1ec3e2c32b6f7d315e9a53867f2c24be4d13c756480def3f42ee2';
const PILL_TOKEN_ADDRESS = '0xb09fc29c112af8293539477e23d8df1d3126639642767d707277131352040cbb';

const LISTING_ID = 1n;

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
    maximumAllowedSatToSpend: 150_000n,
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
  timeoutMs = 1_200_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    let result: T | null | false | undefined = false;
    try {
      result = await check();
    } catch {
      result = false;
    }

    if (result) return result as T;
    if (Date.now() >= deadline) throw new Error('Timed out waiting for on-chain state');
    process.stdout.write('.');
    await sleep(intervalMs);
  }
}

async function waitForReceipt(txid: string): Promise<void> {
  await poll(async () => {
    try {
      const receipt = await provider.getTransactionReceipt(txid);

      if (receipt.failed) {
        throw new Error(`Transaction reverted: ${receipt.revert ?? 'Unknown revert'}`);
      }

      // Some RPC/indexers may omit the raw `receipt` bytes even when the tx is already confirmed.
      // If a receipt is retrievable and not failed, we treat it as confirmed.
      return true;
    } catch {
      return false;
    }
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  section('Wallet Setup');
  log('P2TR address', myP2TR);

  const balance = await provider.getBalance(myP2TR);
  log('Balance', `${balance} sats`);
  if (balance < 50_000n) {
    throw new Error(`Balance too low (${balance} sats). Fund ${myP2TR} on the testnet faucet.`);
  }

  const myAddress = await provider.getPublicKeyInfo(myP2TR, false);
  const marketplaceAddressObj = await provider.getPublicKeyInfo(MARKETPLACE_ADDRESS, true);
  const pillTokenAddressObj = await provider.getPublicKeyInfo(PILL_TOKEN_ADDRESS, true);

  if (!myAddress) throw new Error('Failed to resolve wallet address info.');
  if (!marketplaceAddressObj) throw new Error('Failed to resolve marketplace address info.');
  if (!pillTokenAddressObj) throw new Error('Failed to resolve PILL token address info.');

  const marketplace = getContract<IMarketplace>(
    marketplaceAddressObj,
    MarketplaceABI as any,
    provider,
    network,
    myAddress,
  );

  const pill = getContract<IOP20>(
    pillTokenAddressObj,
    OP20Abi as any,
    provider,
    network,
    myAddress,
  );

  const nftCollection = getContract<IFullCollection>(
    NFT_COLLECTION_ADDRESS,
    collectionFullAbi as any,
    provider,
    network,
    myAddress,
  );

  // ── Step 1: Read listing ───────────────────────────────────────────────────
  section('Step 1 — Read listing');

  const listingResult = await marketplace.getListing(LISTING_ID);
  if ('error' in listingResult) throw new Error(`getListing failed: ${listingResult.error}`);

  const listing = listingResult.properties;
  log('Listing ID', LISTING_ID.toString());
  log('Seller', listing.seller);
  log('Collection', listing.collection);
  log('Token ID', listing.tokenId.toString());
  log('Price', listing.price.toString());
  log('Currency', listing.currency);
  log('Status', listing.status);

  if (listing.status !== 0) {
    throw new Error(`Listing is not active. Status=${listing.status}`);
  }

  // ── Step 2: Ensure OP20 allowance ──────────────────────────────────────────
  section('Step 2 — Approve marketplace to spend PILL');

  const allowanceResult = await pill.allowance(myAddress, marketplaceAddressObj);
  if ('error' in allowanceResult) throw new Error(`allowance failed: ${allowanceResult.error}`);

  const allowance = allowanceResult.properties.remaining;
  log('Current allowance', allowance.toString());

  if (allowance < listing.price) {
    const delta = listing.price - allowance;

    console.log('  Simulating increaseAllowance...');
    const incSim = await pill.increaseAllowance(marketplaceAddressObj, delta);
    if ('error' in incSim) throw new Error(`increaseAllowance sim failed: ${incSim.error}`);

    const incTx = await incSim.sendTransaction(txParams());
    log('increaseAllowance txid', incTx.transactionId);

    console.log('  Waiting for approval tx receipt...');
    await waitForReceipt(incTx.transactionId);
    console.log('\n  ✓ Allowance tx confirmed');

    console.log('  Polling for allowance to be sufficient...');
    await poll(async () => {
      const r = await pill.allowance(myAddress, marketplaceAddressObj);
      if ('error' in r) return false;
      return r.properties.remaining >= listing.price ? true : false;
    });
    console.log('\n  ✓ Allowance confirmed');
  } else {
    console.log('  ✓ Allowance already sufficient');
  }

  // ── Step 3: Buy ────────────────────────────────────────────────────────────
  section('Step 3 — Buy listing');

  console.log('  Simulating buy...');
  const buySim = await marketplace.buy(LISTING_ID);
  if ('error' in buySim) throw new Error(`buy simulation failed: ${buySim.error}`);

  const buyTx = await buySim.sendTransaction(txParams());
  log('buy txid', buyTx.transactionId);

  console.log('  Waiting for buy tx receipt...');
  await waitForReceipt(buyTx.transactionId);
  console.log('\n  ✓ Buy tx confirmed');

  console.log('  Polling for listing status to become Sold...');
  await poll(async () => {
    const r = await marketplace.getListing(LISTING_ID);
    if ('error' in r) return false;
    return r.properties.status === 1 ? true : false;
  });
  console.log('\n  ✓ Listing marked as Sold');

  // ── Step 4: Verify ownership (note: buying with same wallet means no change)
  section('Step 4 — Verify NFT owner');

  const ownerAfter = await nftCollection.ownerOf(listing.tokenId);
  if ('error' in ownerAfter) throw new Error(`ownerOf failed: ${ownerAfter.error}`);

  log('Owner after buy', ownerAfter.properties.owner);
  log('Buyer (me)', myAddress);

  section('All steps completed ✓');
  log('Listing ID', LISTING_ID.toString());
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
