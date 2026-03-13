import { useEffect, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { readCollectionMintInfo, type CollectionMintInfo } from '@/lib/mintInfo';

type OP721CollectionMetadata = {
    name: string;
    symbol: string;
    icon: string;
    banner: string;
    description: string;
    website: string;
    totalSupply: bigint;
    domainSeparator: string;
};

type OP721CollectionContract = BaseContractProperties & {
    metadata(): Promise<CallResult<OP721CollectionMetadata>>;
};

const OP721_COLLECTION_METADATA_ABI: BitcoinInterfaceAbi = [
    {
        name: 'metadata',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [],
        outputs: [
            { name: 'name', type: ABIDataTypes.STRING },
            { name: 'symbol', type: ABIDataTypes.STRING },
            { name: 'icon', type: ABIDataTypes.STRING },
            { name: 'banner', type: ABIDataTypes.STRING },
            { name: 'description', type: ABIDataTypes.STRING },
            { name: 'website', type: ABIDataTypes.STRING },
            { name: 'totalSupply', type: ABIDataTypes.UINT256 },
            { name: 'domainSeparator', type: ABIDataTypes.STRING },
        ],
    },
];

function toOptionalString(value: unknown): string | undefined {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : undefined;
    }

    if (typeof value === 'object' && value !== null && 'toString' in value) {
        const asString = String(value).trim();
        return asString.length > 0 ? asString : undefined;
    }

    return undefined;
}

function toBigIntValue(value: unknown): bigint {
    if (typeof value === 'bigint') {
        return value;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        return BigInt(Math.trunc(value));
    }

    if (typeof value === 'string' && /^\d+$/.test(value)) {
        return BigInt(value);
    }

    return 0n;
}

export type CollectionDetails = {
    contractAddress: string;
    name: string;
    symbol: string | undefined;
    icon: string | undefined;
    banner: string | undefined;
    description: string | undefined;
    website: string | undefined;
    domainSeparator: string | undefined;
    totalSupply: bigint;
    ownerAddress: string;
    treasuryAddress: string;
    mintInfo: CollectionMintInfo | null;
};

export function useCollectionDetails(collectionAddress?: string, refreshKey?: string | null) {
    const { provider, network, address } = useWalletConnect();
    const [collectionDetails, setCollectionDetails] = useState<CollectionDetails | null>(null);
    const [isLoadingCollectionDetails, setIsLoadingCollectionDetails] = useState(false);
    const [collectionDetailsError, setCollectionDetailsError] = useState<string | null>(null);

    useEffect(() => {
        let isCancelled = false;

        async function loadCollectionDetails() {
            if (!collectionAddress || !provider || !network) {
                setCollectionDetails(null);
                setCollectionDetailsError(null);
                setIsLoadingCollectionDetails(false);
                return;
            }

            setIsLoadingCollectionDetails(true);
            setCollectionDetailsError(null);

            try {
                const contract = getContract<OP721CollectionContract>(
                    collectionAddress,
                    OP721_COLLECTION_METADATA_ABI,
                    provider,
                    network,
                );

                const [metadataResult, mintInfo] = await Promise.all([
                    contract.metadata(),
                    readCollectionMintInfo({
                        collectionAddress,
                        provider,
                        network,
                        ...(address ? { from: address } : {}),
                    }),
                ]);

                const metadata = metadataResult.properties;
                const name = toOptionalString(metadata.name) ?? 'Unknown collection';
                const icon = toOptionalString(metadata.icon);
                const banner = toOptionalString(metadata.banner);
                const description = toOptionalString(metadata.description);
                const website = toOptionalString(metadata.website);
                const symbol = toOptionalString(metadata.symbol);
                const domainSeparator = toOptionalString(metadata.domainSeparator);
                const metadataTotalSupply = toBigIntValue(metadata.totalSupply);

                if (!isCancelled) {
                    setCollectionDetails({
                        contractAddress: collectionAddress,
                        name,
                        symbol,
                        icon,
                        banner,
                        description,
                        website,
                        domainSeparator,
                        totalSupply:
                            mintInfo.totalSupply > 0n ? mintInfo.totalSupply : metadataTotalSupply,
                        ownerAddress: mintInfo.owner,
                        treasuryAddress: mintInfo.treasury,
                        mintInfo,
                    });
                }
            } catch (error) {
                if (!isCancelled) {
                    const message =
                        error instanceof Error
                            ? error.message
                            : 'Failed to load collection details.';
                    setCollectionDetails(null);
                    setCollectionDetailsError(message);
                }
            } finally {
                if (!isCancelled) {
                    setIsLoadingCollectionDetails(false);
                }
            }
        }

        void loadCollectionDetails();

        return () => {
            isCancelled = true;
        };
    }, [address, collectionAddress, network, provider, refreshKey]);

    return {
        collectionDetails,
        isLoadingCollectionDetails,
        collectionDetailsError,
    };
}
