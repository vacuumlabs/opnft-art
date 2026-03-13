import {
  getContract,
  JSONRpcProvider,
  type IOP721Contract,
} from "opnet";
import type { Network } from "@btc-vision/bitcoin";
import * as fs from "fs";
import * as path from "path";

// Resolve ABI from project root so it works when run from src/ or build/src/
// Opnet getContract() expects an iterable ABI array and type: 'function' | 'event' (lowercase)
const rawNftAbi = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), "abis", "NFTCollection.abi.json"),
    "utf8"
  )
);
const normalizeAbiType = (entry: { type?: string } & Record<string, unknown>) => {
  const t = entry.type;
  const normalized =
    t === "Event" ? "event" : t === "Function" || t === "View" ? "function" : t;
  return { ...entry, type: normalized };
};
const NFTCollectionABI = [
  ...((rawNftAbi.functions ?? []).map(normalizeAbiType)),
  ...((rawNftAbi.events ?? []).map(normalizeAbiType)),
];

export interface MyNftMetadata {
  name?: string;
  symbol?: string;
  baseURI?: string;
  maxSupply?: string;
  totalSupply?: string;
  icon?: string;
  banner?: string;
  description?: string;
  website?: string;
}

/**
 * Fetch MyNFT metadata from chain via view calls (name, symbol, maxSupply, totalSupply, metadata).
 * Returns partial metadata on success; returns null if contract is not callable or errors.
 */
export async function fetchMyNftMetadata(
  contractAddress: string,
  rpcUrl: string,
  network: Network,
): Promise<MyNftMetadata | null> {
  try {
    const provider = new JSONRpcProvider({ url: rpcUrl, network });
    const nft = getContract<IOP721Contract & {
      maxSupply(): Promise<{ properties: { maxSupply: bigint | string } }>;
      metadata(): Promise<{ properties: {
        name: string;
        symbol: string;
        icon: string;
        banner: string;
        description: string;
        website: string;
        totalSupply: bigint | string;
        domainSeparator: string;
      } }>;
    }>(
      contractAddress,
      NFTCollectionABI,
      provider,
      network,
      undefined as any,
    );

    const [metadataRes, maxSupplyRes] = await Promise.allSettled([
      nft.metadata(),
      nft.maxSupply(),
    ]);

    const out: MyNftMetadata = {};

    if (metadataRes.status === "fulfilled" && metadataRes.value?.properties) {
      const m = metadataRes.value.properties;
      if (m.name != null) out.name = String(m.name);
      if (m.symbol != null) out.symbol = String(m.symbol);
      if (m.totalSupply != null) out.totalSupply = String(m.totalSupply);
      if (m.icon != null) out.icon = String(m.icon);
      if (m.banner != null) out.banner = String(m.banner);
      if (m.description != null) out.description = String(m.description);
      if (m.website != null) out.website = String(m.website);
    }
    if (maxSupplyRes.status === "fulfilled" && maxSupplyRes.value?.properties?.maxSupply != null)
      out.maxSupply = String(maxSupplyRes.value.properties.maxSupply);

    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/**
 * Fetch tokenURI for a given token from a MyNFT contract via view call.
 * Returns the URI string or "" if the call fails or contract is not callable.
 */
export async function fetchTokenUri(
  contractAddress: string,
  tokenId: string,
  rpcUrl: string,
  network: Network,
): Promise<string> {
  try {
    const provider = new JSONRpcProvider({ url: rpcUrl, network });
    const nft = getContract<
      IOP721Contract & {
        tokenURI(tokenId: bigint): Promise<{ properties: { uri: string } }>;
      }
    >(contractAddress, NFTCollectionABI, provider, network, undefined as any);
    const result = await nft.tokenURI(BigInt(tokenId));
    const uri = result?.properties?.uri;
    return typeof uri === "string" ? uri : "";
  } catch {
    return "";
  }
}

/** Metadata JSON shape returned when fetching token metadata URI (e.g. Supabase storage). */
export interface TokenMetadataJson {
  tokenId?: number;
  imageUrl?: string;
}

/**
 * Fetch token metadata JSON from the given metadata URI and return imageUrl if present.
 * Returns "" if the request fails, response is not JSON, or imageUrl is missing.
 */
export async function fetchTokenMetadataImageUrl(metadataUri: string): Promise<string> {
  if (!metadataUri || !metadataUri.startsWith("http")) {
    return "";
  }
  try {
    const res = await fetch(metadataUri);
    if (!res.ok) return "";
    const data = (await res.json()) as TokenMetadataJson;
    return typeof data?.imageUrl === "string" ? data.imageUrl : "";
  } catch {
    return "";
  }
}
