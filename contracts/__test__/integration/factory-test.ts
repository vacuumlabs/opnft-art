/**
 * Integration test for NFTCollectionFactory deployed on OPNet testnet.
 *
 * Run:
 *   npx tsx __test__/integration/factory-test.ts
 *
 * Steps covered:
 *   1. Read factory state (getTemplateAddress, getCollectionCount)
 *   2. setTemplateAddress   — if template not yet set
 *   3. createCollection     — free mint, no BTC payment required
 *   4. Verify registry      — getCollectionCount, getCollectionByIndex, getCollectionCreator
 *   5. getMintInfo          — before openMinting
 *   6. openMinting          — enable public minting on the new collection
 *   7. getMintInfo          — verify minting is now open
 *   8. airdrop              — mint 1 token to ourselves on the new collection
 */

import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, TransactionParameters } from 'opnet';
import { Wallet } from '@btc-vision/transaction';
import type { INFTCollectionFactory } from '../../abis/NFTCollectionFactory';
import type { INFTCollection } from '../../abis/NFTCollection';
import NFTCollectionFactoryABI from '../../abis/NFTCollectionFactory.abi';
import NFTCollectionABI from '../../abis/NFTCollection.abi';
import 'dotenv/config';


// ── Config ─────────────────────────────────────────────────────────────────────

const FACTORY_ADDRESS  = 'opt1sqq33k538y6czp5hxl4ur6htmawzeufn7j5p9alfz';
const TEMPLATE_ADDRESS = 'opt1sqp66mkh9r57d2nt9hgz4e49sjs8ljnykssu2uqut';
const RPC_URL          = 'https://testnet.opnet.org';
const network          = networks.opnetTestnet;

const WIF               = process.env.WIF               ?? '';
const MLDSA_PRIVATE_KEY = process.env.MLDSA_PRIVATE_KEY ?? '';

if (!WIF || !MLDSA_PRIVATE_KEY) {
  console.error('Missing required env vars: WIF, MLDSA_PRIVATE_KEY. Copy .env.example → .env.');
  process.exit(1);
}

const wallet   = Wallet.fromWif(WIF, MLDSA_PRIVATE_KEY, network);
const provider = new JSONRpcProvider({ url: RPC_URL, network });

// ── Helpers ───────────────────────────────────────────────────────────────────

const myP2TR = wallet.address.p2tr(network);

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

/**
 * Poll `check()` every `intervalMs` until it returns a truthy value, or throw
 * after `timeoutMs` milliseconds.
 */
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
  log('Public key  ', wallet.keypair.publicKey.toString('hex'));

  const balance = await provider.getBalance(myP2TR);
  log('Balance     ', `${balance} sats`);
  if (balance < 10_000n) {
    throw new Error(`Balance too low (${balance} sats). Fund ${myP2TR} on the testnet faucet.`);
  }

  // Resolve on-chain Address objects for each participant.
  const factoryAddress  = await provider.getPublicKeyInfo(FACTORY_ADDRESS, true);
  const templateAddress = await provider.getPublicKeyInfo(TEMPLATE_ADDRESS, true);
  const myAddress       = await provider.getPublicKeyInfo(myP2TR, false);

  const factory = getContract<INFTCollectionFactory>(
    factoryAddress,
    NFTCollectionFactoryABI,
    provider,
    network,
    myAddress,
  );

  // ── Step 1: Read current factory state ─────────────────────────────────────
  section('Step 1 — Read factory state');

  const templateResult = await factory.getTemplateAddress();
  if ('error' in templateResult) throw new Error(`getTemplateAddress failed: ${templateResult.error}`);
  const currentTemplate = templateResult.properties.templateAddress;
  log('Current template address', currentTemplate);

  const countResult = await factory.getCollectionCount();
  if ('error' in countResult) throw new Error(`getCollectionCount failed: ${countResult.error}`);
  const collectionCountBefore = countResult.properties.count;
  log('Collections deployed so far', collectionCountBefore.toString());

  // ── Step 2: setTemplateAddress (only if not yet set) ───────────────────────
  section('Step 2 — setTemplateAddress');

  if (currentTemplate.toBigInt() === 0n) {
    console.log('  Template not set — setting now...');

    const setTemplateSim = await factory.setTemplateAddress(templateAddress);
    if ('error' in setTemplateSim) throw new Error(`setTemplateAddress sim failed: ${setTemplateSim.error}`);

    const setTemplateTx = await setTemplateSim.sendTransaction(txParams());
    log('setTemplateAddress txid', setTemplateTx.transactionId);

    console.log('  Polling for confirmation...');
    await poll(async () => {
      const r = await factory.getTemplateAddress();
      if ('error' in r) return false;
      return r.properties.templateAddress.toBigInt() !== 0n ? true : false;
    });
    console.log('\n  ✓ Template address confirmed on-chain');
  } else {
    console.log('  Template already set, skipping.');
    log('Template', currentTemplate);
  }

  // ── Step 3: createCollection ───────────────────────────────────────────────
  section('Step 3 — createCollection');

  const collectionName   = 'Test NFT Collection';
  const collectionSymbol = 'TNFT';
  const baseURI          = 'https://metadata.example.com/tnft/';
  const maxSupply        = 1000n;
  const mintPrice        = 0n;   // free mint — no BTC output required
  const maxPerWallet     = 10n;
  const treasury         = myP2TR; // payment recipient (irrelevant when mintPrice = 0)

  log('Creating collection', { name: collectionName, symbol: collectionSymbol, maxSupply });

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
  log('Simulated collectionAddress', createSim.properties.collectionAddress);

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

  // ── Step 4: Verify registry ─────────────────────────────────────────────────
  section('Step 4 — Verify registry');
  log('Collections after create', collectionCountAfter.toString());

  const newIndex = collectionCountAfter - 1n;
  const byIndexResult = await factory.getCollectionByIndex(newIndex);
  if ('error' in byIndexResult) throw new Error(`getCollectionByIndex failed: ${byIndexResult.error}`);
  const newCollectionAddress = byIndexResult.properties.collectionAddress;
  log('New collection address', newCollectionAddress);

  const creatorResult = await factory.getCollectionCreator(newCollectionAddress);
  if ('error' in creatorResult) throw new Error(`getCollectionCreator failed: ${creatorResult.error}`);
  log('Collection creator', creatorResult.properties.creator);

  // ── Step 5: getMintInfo (before openMinting) ───────────────────────────────
  section('Step 5 — getMintInfo (before openMinting)');

  const collection = getContract<INFTCollection>(
    newCollectionAddress,
    NFTCollectionABI,
    provider,
    network,
    myAddress,
  );

  const mintInfoBefore = await collection.getMintInfo();
  if ('error' in mintInfoBefore) throw new Error(`getMintInfo failed: ${mintInfoBefore.error}`);
  log('mintingOpen ', mintInfoBefore.properties.mintingOpen);
  log('mintPrice   ', mintInfoBefore.properties.mintPrice.toString());
  log('maxPerWallet', mintInfoBefore.properties.maxPerWallet.toString());
  log('totalSupply ', mintInfoBefore.properties.totalSupply.toString());
  log('maxSupply   ', mintInfoBefore.properties.maxSupply.toString());
  log('owner       ', mintInfoBefore.properties.owner);
  log('treasury    ', mintInfoBefore.properties.treasury);

  // ── Step 6: openMinting ────────────────────────────────────────────────────
  section('Step 6 — openMinting');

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

  // ── Step 7: getMintInfo (after openMinting) ────────────────────────────────
  section('Step 7 — getMintInfo (after openMinting)');

  const mintInfoAfter = await collection.getMintInfo();
  if ('error' in mintInfoAfter) throw new Error(`getMintInfo failed: ${mintInfoAfter.error}`);
  log('mintingOpen (after)', mintInfoAfter.properties.mintingOpen);

  // ── Step 8: airdrop 1 token to ourselves ──────────────────────────────────
  section('Step 8 — airdrop 1 token to ourselves');

  const airdropSim = await collection.airdrop(myAddress, 1n);
  if ('error' in airdropSim) throw new Error(`airdrop sim failed: ${airdropSim.error}`);
  log('Simulated firstTokenId', airdropSim.properties.firstTokenId.toString());

  const airdropTx = await airdropSim.sendTransaction(txParams());
  log('airdrop txid', airdropTx.transactionId);

  console.log('  Polling for confirmation...');
  const finalSupply = await poll(async () => {
    const r = await collection.getMintInfo();
    if ('error' in r) return false;
    return r.properties.totalSupply > 0n ? r.properties.totalSupply : false;
  });
  console.log(`\n  ✓ totalSupply is now ${finalSupply}`);

  const mintInfoFinal = await collection.getMintInfo();
  if ('error' in mintInfoFinal) throw new Error(`getMintInfo failed: ${mintInfoFinal.error}`);
  log('totalSupply (after airdrop)', mintInfoFinal.properties.totalSupply.toString());

  const mintedCount = await collection.getMintedCount(myAddress);
  if ('error' in mintedCount) throw new Error(`getMintedCount failed: ${mintedCount.error}`);
  log('My public-mint count', mintedCount.properties.count.toString());

  section('All steps completed ✓');
  log('New collection address', newCollectionAddress);
  console.log('\n  Add this to your .env to run mint-test.ts and transfer-test.ts independently:');
  console.log(`  COLLECTION_ADDRESS=${newCollectionAddress}`);
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
