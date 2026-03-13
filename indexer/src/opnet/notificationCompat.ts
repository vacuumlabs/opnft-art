/**
 * Runtime compatibility for OPNet WebSocket notifications.
 * Server schema uses NewBlockNotification / NewEpochNotification; the opnet
 * client looks up BlockNotification / EpochNotification. This patch tries
 * both type names and normalizes payloads so the indexer keeps working.
 *
 * TODO: Remove when opnet ships a release aligned to NewBlockNotification naming.
 */

import type { WebSocketRpcProvider } from "opnet";
import { SubscriptionType } from "opnet";

/** Runtime shape we need to patch; avoids intersecting with class private members. */
interface PatchableProvider {
  getType(name: string): {
    decode(payload: Uint8Array): unknown;
    toObject(
      decoded: unknown,
      opts: { longs: typeof String; defaults: boolean },
    ): Record<string, unknown>;
  };
  subscriptions: Map<number, (data: unknown) => void>;
  emit(event: string, data: unknown): void;
  handleBlockNotification(payload: Uint8Array): void;
  handleEpochNotification(payload: Uint8Array): void;
}

const BLOCK_TYPE_NAMES = ["BlockNotification", "NewBlockNotification"] as const;
const EPOCH_TYPE_NAMES = ["EpochNotification", "NewEpochNotification"] as const;
const EVENT_BLOCK = "block";
const EVENT_EPOCH = "epoch";

function getTypeWithFallback(
  provider: PatchableProvider,
  names: readonly string[],
) {
  for (const name of names) {
    try {
      return provider.getType(name);
    } catch {
      continue;
    }
  }
  throw new Error(`None of the notification types found: ${names.join(", ")}`);
}

function applyBlockNotificationPatch(provider: PatchableProvider): void {
  provider.handleBlockNotification = function (payload: Uint8Array) {
    const handler = provider.subscriptions.get(SubscriptionType.BLOCKS);
    if (!handler) return;
    try {
      const type = getTypeWithFallback(provider, BLOCK_TYPE_NAMES);
      const decoded = type.decode(payload);
      const block = type.toObject(decoded as object, {
        longs: String,
        defaults: true,
      }) as Record<string, unknown>;
      const notification = {
        blockNumber: BigInt(
          (block.block_number ?? block.blockNumber ?? "0") as string | number,
        ),
        blockHash: String(block.block_hash ?? block.blockHash ?? ""),
        previousBlockHash: String(
          block.previous_block_hash ?? block.previousBlockHash ?? "",
        ),
        timestamp: BigInt((block.timestamp ?? "0") as string | number),
      };
      handler(notification);
      provider.emit(EVENT_BLOCK, notification);
    } catch (e) {
      console.error("Failed to parse block notification:", e);
    }
  };
}

function applyEpochNotificationPatch(provider: PatchableProvider): void {
  provider.handleEpochNotification = function (payload: Uint8Array) {
    const handler = provider.subscriptions.get(SubscriptionType.EPOCHS);
    if (!handler) return;
    try {
      const type = getTypeWithFallback(provider, EPOCH_TYPE_NAMES);
      const decoded = type.decode(payload);
      const epoch = type.toObject(decoded as object, {
        longs: String,
        defaults: true,
      }) as Record<string, unknown>;
      const notification = {
        epochNumber: BigInt(
          (epoch.epoch_number ?? epoch.epochNumber ?? "0") as string | number,
        ),
        epochHash: String(epoch.epoch_hash ?? epoch.epochHash ?? ""),
        timestamp: BigInt((epoch.timestamp ?? "0") as string | number),
      };
      handler(notification);
      provider.emit(EVENT_EPOCH, notification);
    } catch (e) {
      console.error("Failed to parse epoch notification:", e);
    }
  };
}

/**
 * Patches a WebSocketRpcProvider so block and epoch notifications work with
 * both legacy (BlockNotification) and current server (NewBlockNotification) schema names.
 */
export function applyNotificationCompat(provider: WebSocketRpcProvider): void {
  const p = provider as unknown as PatchableProvider;
  applyBlockNotificationPatch(p);
  applyEpochNotificationPatch(p);
}
