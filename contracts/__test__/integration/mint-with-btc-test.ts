/**
 * Integration test for paid-mint NFTCollection deployed via NFTCollectionFactory on OPNet testnet.
 *
 * Run:
 *   npx tsx __test__/integration/mint-with-btc-test.ts
 *
 * Required env vars:
 *   WIF, MLDSA_PRIVATE_KEY
 *
 * Optional env var:
 *   PAID_COLLECTION_ADDRESS — if set, skips collection creation and goes straight to the paid mint.
 *                             Use this to re-test an already-deployed paid collection.
 *                             The collection must already have minting open.
 *
 * Steps (full flow, no PAID_COLLECTION_ADDRESS):
 *   1.  Create a new paid collection via factory (mintPrice = 10_000 sats, treasury = own wallet)
 *   2.  Verify registry (getCollectionByIndex, getCollectionCreator)
 *   3.  getMintInfo (before openMinting)
 *   4.  openMinting — enable public minting
 *   5.  getMintInfo (after openMinting) — verify mintingOpen=true, mintPrice=10_000
 *   6.  Airdrop 2 tokens to ourselves (owner action, no BTC required)
 *   7.  Verify ownerOf, balanceOf, tokenOfOwnerByIndex, tokenURI
 *   8.  Public mint 1 token WITH BTC payment (setTransactionDetails + extraOutputs)
 *   9.  Verify getMintedCount reflects the public mint
 *
 * Steps (fast path, PAID_COLLECTION_ADDRESS set):
 *   1.  Connect to existing collection and read mint state
 *   2.  Public mint 1 token WITH BTC payment
 *   3.  Verify getMintedCount reflects the public mint
 */

import { networks, toSatoshi } from '@btc-vision/bitcoin';
import type { PsbtOutputExtended } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';
import type { INFTCollectionFactory } from '../../abis/NFTCollectionFactory';
import type { INFTCollection } from '../../abis/NFTCollection';
import type { IOP721 } from '../../abis/OP721';
import NFTCollectionFactoryABI from '../../abis/NFTCollectionFactory.abi';
import NFTCollectionABI from '../../abis/NFTCollection.abi';
import OP721Abi from '../../abis/OP721.abi';
import 'dotenv/config';


// ── Config ─────────────────────────────────────────────────────────────────────

const FACTORY_ADDRESS        = 'opt1sqq33k538y6czp5hxl4ur6htmawzeufn7j5p9alfz';
const RPC_URL                = 'https://testnet.opnet.org';
const network                = networks.opnetTestnet;

/** Mint price in satoshis per NFT — must match what was set on the collection. */
const MINT_PRICE_SATS        = 10_000n;

const WIF                    = process.env.WIF                    ?? '';
const MLDSA_PRIVATE_KEY      = process.env.MLDSA_PRIVATE_KEY      ?? '';
const PAID_COLLECTION_ADDRESS = process.env.PAID_COLLECTION_ADDRESS ?? '';

if (!WIF || !MLDSA_PRIVATE_KEY) {
  console.error('Missing required env vars: WIF, MLDSA_PRIVATE_KEY. Copy .env.example → .env.');
  process.exit(1);
}

const wallet   = Wallet.fromWif(WIF, MLDSA_PRIVATE_KEY, network);
const provider = new JSONRpcProvider({ url: RPC_URL, network });

// ── Helpers ───────────────────────────────────────────────────────────────────

const myP2TR = wallet.address.p2tr(network);

// Combined ABI: NFTCollection custom methods + OP721 base methods (no duplicates)
const collectionFullAbi = [
  ...NFTCollectionABI,
  ...OP721Abi.filter((entry) => {
    const name = (entry as { name?: string }).name;
    return !name || !NFTCollectionABI.some((e) => (e as { name?: string }).name === name);
  }),
];

type IFullCollection = INFTCollection & IOP721;

function txParams(): TransactionParameters {
  return {
    signer:                   wallet.keypair,
    mldsaSigner:              wallet.mldsaKeypair,
    refundTo:                 wallet.p2tr,
    maximumAllowedSatToSpend: 200_000n,
    feeRate:                  10,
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
  timeoutMs  = 720_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const result = await check();
    if (result) return result as T;
    if (Date.now() >= deadline) throw new Error('Timed out waiting for on-chain state');
    process.stdout.write('.');
    await sleep(intervalMs);
  }
}

// ── Paid mint (shared between fast-path and full flow) ─────────────────────

async function runPaidMint(
  collection: IFullCollection,
  mintedCountBefore: bigint,
  supplyBefore: bigint,
  mintPrice: bigint,
  treasuryAddress: string,
): Promise<void> {
  const quantity         = 1n;
  const totalPaymentSats = mintPrice * quantity;

  log('Paying', `${totalPaymentSats} sats → treasury ${treasuryAddress}`);

  /**
   * Inject a simulated BTC output so the contract's _verifyBTCPayment() passes
   * during simulation. The `to` field MUST be the bech32 treasury address — NOT
   * a hex/ML-DSA key — to match how the node serialises real tx outputs.
   * Index 0 is reserved by OPNet for the interaction output; use index 1+.
   */
  collection.setTransactionDetails({
    inputs:  [],
    outputs: [
      {
        value: totalPaymentSats,
        index: 1,
        flags: 0,
        to:    treasuryAddress,
      },
    ],
  });

  const mintSim = await collection.mint(quantity);
  if ('error' in mintSim) throw new Error(`mint sim failed: ${mintSim.error}`);
  const mintedTokenId = mintSim.properties.firstTokenId;
  log('Simulated firstTokenId (paid mint)', mintedTokenId.toString());

  /**
   * Include the real BTC output in the transaction so the node's verification
   * also passes. `extraOutputs` are appended to the PSBT before signing.
   */
  const paymentOutput: PsbtOutputExtended = {
    address: treasuryAddress,
    value:   toSatoshi(totalPaymentSats),
  };

  const mintTx = await mintSim.sendTransaction({
    ...txParams(),
    extraOutputs: [paymentOutput],
  });
  log('mint (paid) txid', mintTx.transactionId);

  console.log('  Polling for totalSupply to increase...');
  await poll(async () => {
    const r = await collection.getMintInfo();
    if ('error' in r) return false;
    return r.properties.totalSupply > supplyBefore ? true : false;
  });
  console.log('\n  ✓ Paid public mint confirmed on-chain');

  // Verify getMintedCount
  const myAddress = await provider.getPublicKeyInfo(myP2TR, false);

  const mintedCountResult = await collection.getMintedCount(myAddress);
  if ('error' in mintedCountResult) throw new Error(`getMintedCount failed: ${mintedCountResult.error}`);
  const newCount = mintedCountResult.properties.count;
  log('My public-mint count (airdrop excluded)', newCount.toString());

  if (newCount !== mintedCountBefore + quantity) {
    throw new Error(`Expected getMintedCount=${mintedCountBefore + quantity}, got ${newCount}`);
  }

  const ownerOfMinted = await collection.ownerOf(mintedTokenId);
  if ('error' in ownerOfMinted) throw new Error(`ownerOf minted failed: ${ownerOfMinted.error}`);
  log('ownerOf(mintedToken)', ownerOfMinted.properties.owner);

  const mintInfoFinal = await collection.getMintInfo();
  if ('error' in mintInfoFinal) throw new Error(`getMintInfo failed: ${mintInfoFinal.error}`);
  log('totalSupply (final)', mintInfoFinal.properties.totalSupply.toString());
}

// ── Fast path — use existing collection ───────────────────────────────────────

async function runFastPath(): Promise<void> {
  section(`Fast path — using PAID_COLLECTION_ADDRESS`);
  log('Collection', PAID_COLLECTION_ADDRESS);

  const myAddress        = await provider.getPublicKeyInfo(myP2TR, false);
  const collectionOnChain = await provider.getPublicKeyInfo(PAID_COLLECTION_ADDRESS, true);

  const collection = getContract<IFullCollection>(
    collectionOnChain,
    collectionFullAbi as any,
    provider,
    network,
    myAddress,
  );

  // Read mint state
  section('Step 1 — Mint state');

  const mintInfo = await collection.getMintInfo();
  if ('error' in mintInfo) throw new Error(`getMintInfo failed: ${mintInfo.error}`);
  log('mintingOpen ', mintInfo.properties.mintingOpen);
  log('mintPrice   ', mintInfo.properties.mintPrice.toString());
  log('maxPerWallet', mintInfo.properties.maxPerWallet.toString());
  log('totalSupply ', mintInfo.properties.totalSupply.toString());
  log('maxSupply   ', mintInfo.properties.maxSupply.toString());
  log('treasury    ', mintInfo.properties.treasury);

  if (!mintInfo.properties.mintingOpen) {
    throw new Error('Minting is not open on this collection. Call openMinting() first.');
  }

  const mintedCountBefore = (await collection.getMintedCount(myAddress)).properties?.count ?? 0n;
  const supplyBefore      = mintInfo.properties.totalSupply;
  const treasuryAddress   = mintInfo.properties.treasury;
  const mintPrice         = mintInfo.properties.mintPrice;

  // Paid mint
  section('Step 2 — Public mint 1 token with BTC payment');
  await runPaidMint(collection, mintedCountBefore, supplyBefore, mintPrice, treasuryAddress);

  section('Fast path completed ✓');
}

// ── Full flow — create collection from scratch ────────────────────────────────

async function runFullFlow(): Promise<void> {
  const myAddress = await provider.getPublicKeyInfo(myP2TR, false);

  const factoryOnChain = await provider.getPublicKeyInfo(FACTORY_ADDRESS, true);
  const factory = getContract<INFTCollectionFactory>(
    factoryOnChain,
    NFTCollectionFactoryABI as any,
    provider,
    network,
    myAddress,
  );

  // ── Step 1: Create a paid collection via factory ─────────────────────────
  section('Step 1 — createCollection (paid, mintPrice = 10,000 sats)');

  const countResult = await factory.getCollectionCount();
  if ('error' in countResult) throw new Error(`getCollectionCount failed: ${countResult.error}`);
  const collectionCountBefore = countResult.properties.count;
  log('Collections before', collectionCountBefore.toString());

  const collectionName   = 'Paid NFT Collection';
  const collectionSymbol = 'PNFT';
  const baseURI          = 'https://metadata.example.com/pnft/';
  const maxSupply        = 500n;
  const mintPrice        = MINT_PRICE_SATS;
  const maxPerWallet     = 5n;
  const treasury         = myP2TR;

  log('Creating', { name: collectionName, symbol: collectionSymbol, mintPrice: mintPrice.toString() });

  const createSim = await factory.createCollection(
    collectionName,
    collectionSymbol,
    baseURI,
    maxSupply,
    mintPrice,
    maxPerWallet,
    treasury,
  );
  if ('error' in createSim) throw new Error(`createCollection sim failed: ${createSim.error}`);

  const createTx = await createSim.sendTransaction(txParams());
  log('createCollection txid', createTx.transactionId);

  console.log('  Polling for confirmation...');
  const collectionCountAfter = await poll(async () => {
    const r = await factory.getCollectionCount();
    if ('error' in r) return false;
    const n = r.properties.count;
    return n > collectionCountBefore ? n : false;
  });
  console.log(`\n  ✓ Collection count is now ${collectionCountAfter}`);

  // ── Step 2: Verify registry ───────────────────────────────────────────────
  section('Step 2 — Verify registry');

  const newIndex = collectionCountAfter - 1n;
  const byIndexResult = await factory.getCollectionByIndex(newIndex);
  if ('error' in byIndexResult) throw new Error(`getCollectionByIndex failed: ${byIndexResult.error}`);
  const newCollectionAddress = byIndexResult.properties.collectionAddress;
  log('New collection address (p2op)', newCollectionAddress.p2op(network));

  const creatorResult = await factory.getCollectionCreator(newCollectionAddress);
  if ('error' in creatorResult) throw new Error(`getCollectionCreator failed: ${creatorResult.error}`);
  log('Collection creator', creatorResult.properties.creator);

  const collection = getContract<IFullCollection>(
    newCollectionAddress,
    collectionFullAbi as any,
    provider,
    network,
    myAddress,
  );

  // ── Step 3: getMintInfo (before openMinting) ──────────────────────────────
  section('Step 3 — getMintInfo (before openMinting)');

  const mintInfoBefore = await collection.getMintInfo();
  if ('error' in mintInfoBefore) throw new Error(`getMintInfo failed: ${mintInfoBefore.error}`);
  log('mintingOpen ', mintInfoBefore.properties.mintingOpen);
  log('mintPrice   ', mintInfoBefore.properties.mintPrice.toString());
  log('maxPerWallet', mintInfoBefore.properties.maxPerWallet.toString());
  log('totalSupply ', mintInfoBefore.properties.totalSupply.toString());
  log('maxSupply   ', mintInfoBefore.properties.maxSupply.toString());
  log('owner       ', mintInfoBefore.properties.owner);
  log('treasury    ', mintInfoBefore.properties.treasury);

  if (mintInfoBefore.properties.mintingOpen) {
    throw new Error('Expected minting to be closed before openMinting() is called');
  }

  // ── Step 4: openMinting ───────────────────────────────────────────────────
  section('Step 4 — openMinting');

  const openSim = await collection.openMinting();
  if ('error' in openSim) throw new Error(`openMinting sim failed: ${openSim.error}`);

  const openTx = await openSim.sendTransaction(txParams());
  log('openMinting txid', openTx.transactionId);

  console.log('  Polling for confirmation...');
  await poll(async () => {
    const r = await collection.getMintInfo();
    if ('error' in r) return false;
    return r.properties.mintingOpen ? true : false;
  });
  console.log('\n  ✓ Minting is now open');

  // ── Step 5: getMintInfo (after openMinting) ───────────────────────────────
  section('Step 5 — getMintInfo (after openMinting)');

  const mintInfoAfter = await collection.getMintInfo();
  if ('error' in mintInfoAfter) throw new Error(`getMintInfo failed: ${mintInfoAfter.error}`);
  log('mintingOpen', mintInfoAfter.properties.mintingOpen);
  log('mintPrice  ', mintInfoAfter.properties.mintPrice.toString());

  const treasuryAddress = mintInfoAfter.properties.treasury;

  const supplyBeforeAirdrop = mintInfoAfter.properties.totalSupply;

  // ── Step 6: Airdrop 2 tokens to ourselves ────────────────────────────────
  section('Step 6 — Airdrop 2 tokens to self (owner action)');

  const airdropSim = await collection.airdrop(myAddress, 2n);
  if ('error' in airdropSim) throw new Error(`airdrop sim failed: ${airdropSim.error}`);
  const airdropFirstTokenId = airdropSim.properties.firstTokenId;
  log('Simulated firstTokenId', airdropFirstTokenId.toString());

  const airdropTx = await airdropSim.sendTransaction(txParams());
  log('airdrop txid', airdropTx.transactionId);

  console.log('  Polling for totalSupply to increase...');
  await poll(async () => {
    const r = await collection.getMintInfo();
    if ('error' in r) return false;
    return r.properties.totalSupply > supplyBeforeAirdrop ? true : false;
  });
  console.log('\n  ✓ Airdrop confirmed on-chain');

  // ── Step 7: Verify ownership and token queries ────────────────────────────
  section('Step 7 — Verify ownerOf, balanceOf, tokenOfOwnerByIndex, tokenURI');

  const ownerOfResult = await collection.ownerOf(airdropFirstTokenId);
  if ('error' in ownerOfResult) throw new Error(`ownerOf failed: ${ownerOfResult.error}`);
  log('ownerOf(firstAirdropToken)', ownerOfResult.properties.owner);

  const balanceResult = await collection.balanceOf(myAddress);
  if ('error' in balanceResult) throw new Error(`balanceOf failed: ${balanceResult.error}`);
  log('balanceOf(me)', balanceResult.properties.balance.toString());

  const tokenByIndexResult = await collection.tokenOfOwnerByIndex(myAddress, 0n);
  if ('error' in tokenByIndexResult) throw new Error(`tokenOfOwnerByIndex failed: ${tokenByIndexResult.error}`);
  log('tokenOfOwnerByIndex(me, 0)', tokenByIndexResult.properties.tokenId.toString());

  const tokenUriResult = await collection.tokenURI(airdropFirstTokenId);
  if ('error' in tokenUriResult) throw new Error(`tokenURI failed: ${tokenUriResult.error}`);
  log('tokenURI(firstAirdropToken)', tokenUriResult.properties.uri);

  // ── Step 8: Public mint 1 token WITH BTC payment ──────────────────────────
  section('Step 8 — Public mint 1 token with BTC payment');

  const supplyBeforeMint   = mintInfoAfter.properties.totalSupply + 2n; // after airdrop
  const mintedCountBefore  = 0n; // fresh collection, no public mints yet

  await runPaidMint(collection, mintedCountBefore, supplyBeforeMint, mintPrice, treasuryAddress);

  section('All steps completed ✓');
  const collectionP2Op = newCollectionAddress.p2op(network);
  log('Collection address', collectionP2Op);
  console.log('\n  To skip re-deployment next time, add to your .env:');
  console.log(`  PAID_COLLECTION_ADDRESS=${collectionP2Op}`);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  section('Wallet');
  log('P2TR address', myP2TR);
  log('Public key  ', Buffer.from(wallet.keypair.publicKey).toString('hex'));

  const balance = await provider.getBalance(myP2TR);
  log('Balance     ', `${balance} sats`);
  if (balance < 10_000n) {
    throw new Error(`Balance too low (${balance} sats). Fund ${myP2TR} on the testnet faucet.`);
  }

  if (PAID_COLLECTION_ADDRESS) {
    await runFastPath();
  } else {
    await runFullFlow();
  }
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
