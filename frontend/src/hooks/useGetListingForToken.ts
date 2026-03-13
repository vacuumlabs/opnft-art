import { useEffect, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes, Address } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { MARKETPLACE_CONTRACT } from '@/lib/contracts';

type MarketplaceGetListingContract = BaseContractProperties & {
    getListingForToken(
        collection: Address,
        tokenId: bigint,
    ): Promise<
        CallResult<{
            listingId: bigint;
            seller: string;
            price: bigint;
            currency: string;
        }>
    >;
    getListing(listingId: bigint): Promise<
        CallResult<{
            seller: string;
            collection: string;
            tokenId: bigint;
            price: bigint;
            currency: string;
            status: number | bigint;
        }>
    >;
};

const MARKETPLACE_GET_LISTING_ABI: BitcoinInterfaceAbi = [
    {
        name: 'getListingForToken',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [
            { name: 'collection', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
        ],
        outputs: [
            { name: 'listingId', type: ABIDataTypes.UINT256 },
            { name: 'seller', type: ABIDataTypes.ADDRESS },
            { name: 'price', type: ABIDataTypes.UINT256 },
            { name: 'currency', type: ABIDataTypes.ADDRESS },
        ],
    },
    {
        name: 'getListing',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [{ name: 'listingId', type: ABIDataTypes.UINT256 }],
        outputs: [
            { name: 'seller', type: ABIDataTypes.ADDRESS },
            { name: 'collection', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
            { name: 'price', type: ABIDataTypes.UINT256 },
            { name: 'currency', type: ABIDataTypes.ADDRESS },
            { name: 'status', type: ABIDataTypes.UINT8 },
        ],
    },
];

export type ListingStatus = 0 | 1 | 2;

type ListingForToken = {
    listingId: string;
    seller: string;
    collection: string;
    tokenId: string;
    priceSats: string;
    priceBtc: string;
    currency: string;
    status: number;
    statusLabel: 'active' | 'cancelled' | 'sold';
    isAvailableForSale: boolean;
};

type UseGetListingForTokenResult = {
    listing: ListingForToken | null;
    loading: boolean;
    error: string | null;
};

function toBigInt(value: unknown): bigint | null {
    if (typeof value === 'bigint') {
        return value;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        return BigInt(Math.trunc(value));
    }

    if (typeof value === 'string' && /^\d+$/.test(value)) {
        return BigInt(value);
    }

    return null;
}

function parseTokenId(tokenId?: string | number | bigint): bigint | null {
    if (tokenId === undefined || tokenId === null) {
        return null;
    }

    return toBigInt(tokenId);
}

function statusToNumber(value: unknown): number | null {
    const parsed = toBigInt(value);
    if (parsed === null) {
        return null;
    }

    return Number(parsed);
}

function mapStatusLabel(status: number): 'active' | 'cancelled' | 'sold' | null {
    if (status === 0) {
        return 'active';
    }

    if (status === 1) {
        return 'sold';
    }

    if (status === 2) {
        return 'cancelled';
    }

    return null;
}

function formatSatsToBtc(value: bigint): string {
    const decimals = 8;
    const raw = value.toString();
    const padded = raw.padStart(decimals + 1, '0');
    const whole = padded.slice(0, -decimals);
    const fractional = padded.slice(-decimals).replace(/0+$/, '');

    return fractional.length > 0 ? `${whole}.${fractional}` : whole;
}

async function resolveContractCallAddress(
    value: string | Address,
    provider: NonNullable<ReturnType<typeof useWalletConnect>['provider']>,
    isContractAddress: boolean,
): Promise<Address> {
    if (value instanceof Address) {
        return value;
    }

    try {
        return Address.fromString(value);
    } catch {
        const resolvedAddress = await provider.getPublicKeyInfo(value, isContractAddress);

        if (!resolvedAddress) {
            throw new Error(`Could not resolve address: ${value}`);
        }

        return resolvedAddress;
    }
}

export function useGetListingForToken(
    collectionAddress?: string,
    tokenId?: string | number | bigint,
    refreshKey?: string | null,
): UseGetListingForTokenResult {
    const { provider, network } = useWalletConnect();
    const [listing, setListing] = useState<ListingForToken | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isCancelled = false;

        async function loadListing() {
            const parsedTokenId = parseTokenId(tokenId);
            if (
                !collectionAddress ||
                parsedTokenId === null ||
                !MARKETPLACE_CONTRACT ||
                !provider ||
                !network
            ) {
                setListing(null);
                setLoading(false);
                setError(null);
                return;
            }

            setLoading(true);
            setError(null);

            try {
                const contract = getContract<MarketplaceGetListingContract>(
                    MARKETPLACE_CONTRACT,
                    MARKETPLACE_GET_LISTING_ABI,
                    provider,
                    network,
                );

                const collectionContractAddress = await resolveContractCallAddress(
                    collectionAddress,
                    provider,
                    true,
                );

                const listingForTokenResult = await contract.getListingForToken(
                    collectionContractAddress,
                    parsedTokenId,
                );

                const listingId = toBigInt(listingForTokenResult.properties.listingId);
                const listingCurrencyFromTokenLookup = String(
                    listingForTokenResult.properties.currency ?? '',
                );

                if (listingId === null || listingId === 0n) {
                    if (!isCancelled) {
                        setListing(null);
                    }
                    return;
                }

                const callResult = await contract.getListing(listingId);

                const status = statusToNumber(callResult.properties.status);
                const price = toBigInt(callResult.properties.price);
                const tokenIdFromListing = toBigInt(callResult.properties.tokenId);
                const statusLabel = status === null ? null : mapStatusLabel(status);

                if (
                    status === null ||
                    statusLabel === null ||
                    price === null ||
                    tokenIdFromListing === null
                ) {
                    throw new Error('Invalid listing data from marketplace contract.');
                }

                if (!isCancelled) {
                    const listingCurrency = String(callResult.properties.currency ?? '');
                    setListing({
                        listingId: listingId.toString(),
                        seller: String(callResult.properties.seller ?? ''),
                        collection: String(callResult.properties.collection ?? ''),
                        tokenId: tokenIdFromListing.toString(),
                        priceSats: price.toString(),
                        priceBtc: formatSatsToBtc(price),
                        currency: listingCurrency || listingCurrencyFromTokenLookup,
                        status,
                        statusLabel,
                        isAvailableForSale: status === 0,
                    });
                }
            } catch (listingError) {
                if (!isCancelled) {
                    setListing(null);
                    setError(
                        listingError instanceof Error
                            ? listingError.message
                            : 'Failed to load listing.',
                    );
                }
            } finally {
                if (!isCancelled) {
                    setLoading(false);
                }
            }
        }

        void loadListing();

        return () => {
            isCancelled = true;
        };
    }, [collectionAddress, network, provider, tokenId, refreshKey]);

    return {
        listing,
        loading,
        error,
    };
}
