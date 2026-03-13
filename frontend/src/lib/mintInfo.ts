import { ABIDataTypes, type Address } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';

export type CollectionMintInfo = {
    mintingOpen: boolean;
    mintPrice: bigint;
    maxPerWallet: bigint;
    totalSupply: bigint;
    maxSupply: bigint;
    owner: string;
    treasury: string;
};

type MintInfoReaderContract = BaseContractProperties & {
    getMintInfo(): Promise<CallResult<any>>;
};

const FULL_MINT_INFO_OUTPUTS_ADDRESS_OWNER = [
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'owner', type: ABIDataTypes.ADDRESS },
    { name: 'treasury', type: ABIDataTypes.STRING },
] as const;

const FULL_MINT_INFO_OUTPUTS_STRING_OWNER = [
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'owner', type: ABIDataTypes.STRING },
    { name: 'treasury', type: ABIDataTypes.STRING },
] as const;

const LEGACY_MINT_INFO_OUTPUTS_ADDRESS_OWNER = [
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'owner', type: ABIDataTypes.ADDRESS },
] as const;

const LEGACY_MINT_INFO_OUTPUTS_STRING_OWNER = [
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'owner', type: ABIDataTypes.STRING },
] as const;

const MINIMAL_MINT_INFO_OUTPUTS = [
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
] as const;

function mintInfoAbi(
    outputs: readonly {
        name: string;
        type: ABIDataTypes;
    }[],
): BitcoinInterfaceAbi {
    return [
        {
            name: 'getMintInfo',
            type: BitcoinAbiTypes.Function,
            constant: true,
            payable: false,
            inputs: [],
            outputs: [...outputs],
        },
    ];
}

const MINT_INFO_ABI_VARIANTS: BitcoinInterfaceAbi[] = [
    mintInfoAbi(FULL_MINT_INFO_OUTPUTS_ADDRESS_OWNER),
    mintInfoAbi(FULL_MINT_INFO_OUTPUTS_STRING_OWNER),
    mintInfoAbi(LEGACY_MINT_INFO_OUTPUTS_ADDRESS_OWNER),
    mintInfoAbi(LEGACY_MINT_INFO_OUTPUTS_STRING_OWNER),
    mintInfoAbi(MINIMAL_MINT_INFO_OUTPUTS),
];

function toBigIntValue(value: unknown, fallback = 0n): bigint {
    if (typeof value === 'bigint') {
        return value;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        return BigInt(Math.trunc(value));
    }

    if (typeof value === 'string' && /^\d+$/.test(value)) {
        return BigInt(value);
    }

    return fallback;
}

function toBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') {
        return value;
    }

    if (typeof value === 'bigint') {
        return value !== 0n;
    }

    if (typeof value === 'number') {
        return value !== 0;
    }

    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return normalized === 'true' || normalized === '1';
    }

    return false;
}

function toAddressString(value: unknown): string {
    if (typeof value === 'string') {
        return value.trim();
    }

    if (typeof value === 'object' && value !== null && 'toString' in value) {
        return String(value).trim();
    }

    return '';
}

function normalizeMintInfo(properties: Record<string, unknown>): CollectionMintInfo {
    const owner = toAddressString(properties.owner);
    const treasury = toAddressString(properties.treasury);

    return {
        mintingOpen: toBoolean(properties.mintingOpen),
        mintPrice: toBigIntValue(properties.mintPrice),
        maxPerWallet: toBigIntValue(properties.maxPerWallet),
        totalSupply: toBigIntValue(properties.totalSupply),
        maxSupply: toBigIntValue(properties.maxSupply),
        owner,
        treasury: treasury || owner,
    };
}

export async function readCollectionMintInfo({
    collectionAddress,
    provider,
    network,
    from,
}: {
    collectionAddress: string;
    provider: any;
    network: any;
    from?: Address;
}): Promise<CollectionMintInfo> {
    let lastError: unknown = null;

    for (const abi of MINT_INFO_ABI_VARIANTS) {
        try {
            const contract = getContract<MintInfoReaderContract>(
                collectionAddress,
                abi,
                provider,
                network,
                from ?? undefined,
            );
            const callResult = await contract.getMintInfo();
            return normalizeMintInfo(callResult.properties);
        } catch (error) {
            lastError = error;
        }
    }

    throw lastError instanceof Error
        ? lastError
        : new Error('Failed to read collection mint info.');
}