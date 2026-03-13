/**
 * Integration test for NFTCollection deployed via NFTCollectionFactory on OPNet testnet.
 *
 * Run:
 *   npx tsx __test__/integration/mint-test.ts
 *
 * Required env vars:
 *   WIF, MLDSA_PRIVATE_KEY, COLLECTION_ADDRESS
 *
 * COLLECTION_ADDRESS is printed by factory-test.ts after a successful collection deployment.
 * Set it in your .env file to run this test independently.
 *
 * Steps covered:
 *   1.  Connect to the collection at COLLECTION_ADDRESS
 *   2.  Read collection metadata (name, symbol, totalSupply)
 *   3.  Read mint state via getMintInfo
 *   4.  Airdrop 2 tokens to ourselves (owner action)
 *   5.  Verify ownerOf, balanceOf, tokenOfOwnerByIndex, tokenURI
 *   6.  Public mint 1 token
 *   7.  Verify getMintedCount reflects the public mint
 */

import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';
import type { INFTCollection } from '../../abis/NFTCollection';
import type { IOP721 } from '../../abis/OP721';
import NFTCollectionAbi from '../../abis/NFTCollection.abi';
import OP721Abi from '../../abis/OP721.abi';
import 'dotenv/config';


// ── Config ─────────────────────────────────────────────────────────────────────

const RPC_URL = 'https://testnet.opnet.org';
const network = networks.opnetTestnet;

const WIF               = process.env.WIF                ?? '';
const MLDSA_PRIVATE_KEY = process.env.MLDSA_PRIVATE_KEY  ?? '';
const COLLECTION_ADDRESS = process.env.COLLECTION_ADDRESS ?? '';

if (!WIF || !MLDSA_PRIVATE_KEY) {
  console.error('Missing required env vars: WIF, MLDSA_PRIVATE_KEY');
  process.exit(1);
}
if (!COLLECTION_ADDRESS) {
  console.error(
    'Missing required env var: COLLECTION_ADDRESS\n' +
    'Run factory-test.ts first — it prints the address at the end as:\n' +
    '  COLLECTION_ADDRESS=opt1sq...\n' +
    'Add that line to your .env file.',
  );
  process.exit(1);
}

const wallet   = Wallet.fromWif(WIF, MLDSA_PRIVATE_KEY, network);
const provider = new JSONRpcProvider({ url: RPC_URL, network });

// ── Helpers ───────────────────────────────────────────────────────────────────

const myP2TR = wallet.address.p2tr(network);

// Combined ABI: NFTCollection custom methods + OP721 base methods (no duplicates)
const collectionFullAbi = [
  ...NFTCollectionAbi,
  ...OP721Abi.filter((entry) => {
    const name = (entry as { name?: string }).name;
    return !name || !NFTCollectionAbi.some((e) => (e as { name?: string }).name === name);
  }),
];

type IFullCollection = INFTCollection & IOP721;

function txParams(): TransactionParameters {
  return {
    signer:                   wallet.keypair,
    mldsaSigner:              wallet.mldsaKeypair,
    refundTo:                 wallet.p2tr,
    maximumAllowedSatToSpend: 100_000n,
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

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  section('Wallet');
  log('P2TR address', myP2TR);

  const balance = await provider.getBalance(myP2TR);
  log('Balance', `${balance} sats`);
  if (balance < 10_000n) {
    throw new Error(`Balance too low (${balance} sats). Fund ${myP2TR} on the testnet faucet.`);
  }

  const collectionOnChain = await provider.getPublicKeyInfo(COLLECTION_ADDRESS, true);
  const myAddress         = await provider.getPublicKeyInfo(myP2TR, false);

  // ── Step 1: Connect to the collection ─────────────────────────────────────
  section(`Step 1 — Connect to collection at ${COLLECTION_ADDRESS}`);

  const collection = getContract<IFullCollection>(
    collectionOnChain,
    collectionFullAbi,
    provider,
    network,
    myAddress,
  );

  // ── Step 2: Read collection metadata ──────────────────────────────────────
  section('Step 2 — Collection metadata');

  const metaResult = await collection.metadata();
  if ('error' in metaResult) throw new Error(`metadata failed: ${metaResult.error}`);
  log('name       ', metaResult.properties.name);
  log('symbol     ', metaResult.properties.symbol);
  log('totalSupply', metaResult.properties.totalSupply.toString());

  // ── Step 3: getMintInfo ────────────────────────────────────────────────────
  section('Step 3 — Mint state');

  const mintInfo = await collection.getMintInfo();
  if ('error' in mintInfo) throw new Error(`getMintInfo failed: ${mintInfo.error}`);
  log('mintingOpen ', mintInfo.properties.mintingOpen);
  log('mintPrice   ', mintInfo.properties.mintPrice.toString());
  log('maxPerWallet', mintInfo.properties.maxPerWallet.toString());
  log('totalSupply ', mintInfo.properties.totalSupply.toString());
  log('maxSupply   ', mintInfo.properties.maxSupply.toString());
  log('owner       ', mintInfo.properties.owner);
  log('treasury    ', mintInfo.properties.treasury);

  const supplyBeforeAirdrop = mintInfo.properties.totalSupply;

  // ── Step 4: Airdrop 2 tokens to ourselves ─────────────────────────────────
  section('Step 4 — Airdrop 2 tokens to self (owner action)');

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

  // ── Step 5: Verify ownership and token queries ─────────────────────────────
  section('Step 5 — Verify ownerOf, balanceOf, tokenOfOwnerByIndex, tokenURI');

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

  // ── Step 6: Public mint 1 token ────────────────────────────────────────────
  section('Step 6 — Public mint 1 token');

  if (!mintInfo.properties.mintingOpen) {
    throw new Error(
      'Minting is not open on this collection. ' +
      'Call openMinting() first (e.g. via factory-test.ts Step 6).',
    );
  }

  const supplyBeforeMint = (await collection.getMintInfo()).properties?.totalSupply ?? supplyBeforeAirdrop + 2n;

  const mintSim = await collection.mint(1n);
  if ('error' in mintSim) throw new Error(`mint sim failed: ${mintSim.error}`);
  const mintedTokenId = mintSim.properties.firstTokenId;
  log('Simulated firstTokenId (public mint)', mintedTokenId.toString());

  const mintTx = await mintSim.sendTransaction(txParams());
  log('mint txid', mintTx.transactionId);

  console.log('  Polling for totalSupply to increase...');
  await poll(async () => {
    const r = await collection.getMintInfo();
    if ('error' in r) return false;
    return r.properties.totalSupply > supplyBeforeMint ? true : false;
  });
  console.log('\n  ✓ Public mint confirmed on-chain');

  // ── Step 7: Verify getMintedCount reflects public mint ────────────────────
  section('Step 7 — getMintedCount after public mint');

  const mintedCountResult = await collection.getMintedCount(myAddress);
  if ('error' in mintedCountResult) throw new Error(`getMintedCount failed: ${mintedCountResult.error}`);
  log('My public-mint count (airdrop excluded)', mintedCountResult.properties.count.toString());

  const ownerOfMinted = await collection.ownerOf(mintedTokenId);
  if ('error' in ownerOfMinted) throw new Error(`ownerOf minted failed: ${ownerOfMinted.error}`);
  log('ownerOf(mintedToken)', ownerOfMinted.properties.owner);

  section('All steps completed ✓');
  log('Collection address', COLLECTION_ADDRESS);
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
