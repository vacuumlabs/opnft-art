/**
 * Transfer integration test for NFTCollection on OPNet testnet.
 *
 * Run:
 *   npx tsx __test__/integration/transfer-test.ts
 *
 * Required env vars:
 *   WIF, MLDSA_PRIVATE_KEY, COLLECTION_ADDRESS
 *
 * COLLECTION_ADDRESS is printed by factory-test.ts after a successful collection deployment.
 * Set it in your .env file to run this test independently.
 *
 * Prerequisites:
 *   - The collection must have at least 1 token owned by the current wallet.
 *     Run mint-test.ts first if your balance is 0.
 *
 * Steps covered:
 *   1.  Connect to the collection at COLLECTION_ADDRESS
 *   2.  Check current balance and pick first owned token
 *   3.  Transfer that token to the template address
 *   4.  Verify ownership changed and balance decreased by 1
 *   5.  setApprovalForAll → isApprovedForAll → revoke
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

const TEMPLATE_ADDRESS = 'opt1sqrsz2nucxycghfss8nerygxlx54lpxmrj5lu9umq';
const RPC_URL          = 'https://testnet.opnet.org';
const network          = networks.opnetTestnet;

const WIF                = process.env.WIF                ?? '';
const MLDSA_PRIVATE_KEY  = process.env.MLDSA_PRIVATE_KEY  ?? '';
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
  const templateOnChain   = await provider.getPublicKeyInfo(TEMPLATE_ADDRESS, true);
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

  // ── Step 2: Check balance and pick first owned token ──────────────────────
  section('Step 2 — Current balance and first owned token');

  const balanceResult = await collection.balanceOf(myAddress);
  if ('error' in balanceResult) throw new Error(`balanceOf failed: ${balanceResult.error}`);
  const currentBalance = balanceResult.properties.balance;
  log('My balance', currentBalance.toString());

  if (currentBalance === 0n) {
    throw new Error(
      'No tokens owned on this collection. ' +
      'Run mint-test.ts first to airdrop or mint tokens.',
    );
  }

  const tokenByIndexResult = await collection.tokenOfOwnerByIndex(myAddress, 0n);
  if ('error' in tokenByIndexResult) throw new Error(`tokenOfOwnerByIndex failed: ${tokenByIndexResult.error}`);
  const tokenId = tokenByIndexResult.properties.tokenId;
  log('Token to transfer (index 0)', tokenId.toString());

  // ── Step 3: Transfer token to template address ─────────────────────────────
  section('Step 3 — Transfer token to template address');

  const transferSim = await collection.transfer(templateOnChain, tokenId);
  if ('error' in transferSim) throw new Error(`transfer sim failed: ${transferSim.error}`);

  const transferTx = await transferSim.sendTransaction(txParams());
  log('transfer txid', transferTx.transactionId);

  console.log('  Polling for ownership to change...');
  await poll(async () => {
    const r = await collection.ownerOf(tokenId);
    if ('error' in r) return false;
    return r.properties.owner.toBigInt() !== myAddress.toBigInt() ? true : false;
  });
  console.log('\n  ✓ Token transferred');

  // ── Step 4: Verify ownership and balance ──────────────────────────────────
  section('Step 4 — Verify post-transfer state');

  const ownerAfter = await collection.ownerOf(tokenId);
  if ('error' in ownerAfter) throw new Error(`ownerOf failed: ${ownerAfter.error}`);
  log('New owner (should be template)', ownerAfter.properties.owner);

  const balanceAfter = await collection.balanceOf(myAddress);
  if ('error' in balanceAfter) throw new Error(`balanceOf failed: ${balanceAfter.error}`);
  log('My balance before', currentBalance.toString());
  log('My balance after ', balanceAfter.properties.balance.toString());

  if (balanceAfter.properties.balance !== currentBalance - 1n) {
    throw new Error(
      `Expected balance ${currentBalance - 1n}, got ${balanceAfter.properties.balance}`,
    );
  }
  console.log('  ✓ Balance decreased by 1 as expected');

  // ── Step 5: setApprovalForAll → isApprovedForAll → revoke ─────────────────
  section('Step 5 — setApprovalForAll / isApprovedForAll');

  const approveAllSim = await collection.setApprovalForAll(templateOnChain, true);
  if ('error' in approveAllSim) throw new Error(`setApprovalForAll sim failed: ${approveAllSim.error}`);

  const approveAllTx = await approveAllSim.sendTransaction(txParams());
  log('setApprovalForAll(template, true) txid', approveAllTx.transactionId);

  console.log('  Polling for approval to be set...');
  await poll(async () => {
    const r = await collection.isApprovedForAll(myAddress, templateOnChain);
    if ('error' in r) return false;
    return r.properties.approved ? true : false;
  });
  console.log('\n  ✓ Approval for all confirmed');

  const revokeAllSim = await collection.setApprovalForAll(templateOnChain, false);
  if ('error' in revokeAllSim) throw new Error(`setApprovalForAll(revoke) sim failed: ${revokeAllSim.error}`);

  const revokeAllTx = await revokeAllSim.sendTransaction(txParams());
  log('setApprovalForAll(template, false) txid', revokeAllTx.transactionId);

  console.log('  Polling for approval to be revoked...');
  await poll(async () => {
    const r = await collection.isApprovedForAll(myAddress, templateOnChain);
    if ('error' in r) return false;
    return r.properties.approved === false ? true : false;
  });
  console.log('\n  ✓ Approval revoked');

  section('All steps completed ✓');
  log('Collection address', COLLECTION_ADDRESS);
}

await main().catch((err: unknown) => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  process.exit(1);
});
