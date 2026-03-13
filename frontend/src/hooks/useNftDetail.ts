import { useEffect, useMemo, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { convertBech32AddressToHex } from '@/lib/address';
import { PILL_CONTRACT_ADDRESS } from '@/lib/contracts';
import { mockNftDetails } from '@/mocks/MockNftDetails';
import type { NftDetails } from '@/types/NftDetails';
import { useGetListingForToken } from './useGetListingForToken';

type OP721NftDetailContract = BaseContractProperties & {
    ownerOf(tokenId: bigint): Promise<CallResult<{ owner: string }>>;
    metadata(): Promise<
        CallResult<{
            name: string;
            symbol: string;
            icon: string;
            banner: string;
            description: string;
            website: string;
            totalSupply: bigint;
            domainSeparator: string;
        }>
    >;
    tokenURI(tokenId: bigint): Promise<CallResult<{ uri: string }>>;
};

const OP721_NFT_DETAIL_ABI: BitcoinInterfaceAbi = [
    {
        name: 'ownerOf',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [{ name: 'tokenId', type: ABIDataTypes.UINT256 }],
        outputs: [{ name: 'owner', type: ABIDataTypes.ADDRESS }],
    },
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
    {
        name: 'tokenURI',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [{ name: 'tokenId', type: ABIDataTypes.UINT256 }],
        outputs: [{ name: 'uri', type: ABIDataTypes.STRING }],
    },
];

function toOptionalString(value: unknown): string | undefined {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    if (typeof value === 'object' && value !== null && 'toString' in value) {
        const asString = String(value);
        return asString.length > 0 ? asString : undefined;
    }

    return undefined;
}

function parseTokenId(tokenId: string | number): bigint | undefined {
    if (typeof tokenId === 'number') {
        if (!Number.isFinite(tokenId) || tokenId < 0) {
            return undefined;
        }

        return BigInt(Math.trunc(tokenId));
    }

    if (!tokenId || !/^\d+$/.test(tokenId)) {
        return undefined;
    }

    return BigInt(tokenId);
}

function isSupportedContractAddress(address: string): boolean {
    const normalized = address.trim().toLowerCase();
    const isHexAddress = /^0x[0-9a-f]+$/.test(normalized);
    const isP2opBech32 = /^(bcrt1p|tb1p|bc1p)[a-z0-9]+$/.test(normalized);
    const isOpnetAddress = /^opt1[a-z0-9]+$/.test(normalized);

    return isHexAddress || isP2opBech32 || isOpnetAddress;
}

function normalizeAddress(value: unknown): string {
    return String(value ?? '')
        .trim()
        .toLowerCase();
}

function getListingCurrencySymbol(currencyAddress: string | null | undefined): string | null {
    if (!currencyAddress) {
        return null;
    }

    if (normalizeAddress(currencyAddress) === normalizeAddress(PILL_CONTRACT_ADDRESS)) {
        return 'PILL';
    }

    return 'TOKEN';
}

function formatTokenUnits(amount: string, decimals: number): string | null {
    if (!/^\d+$/.test(amount)) {
        return null;
    }

    const value = amount.replace(/^0+/, '') || '0';
    if (decimals <= 0) {
        return value;
    }

    const paddedValue = value.padStart(decimals + 1, '0');
    const wholePart = paddedValue.slice(0, -decimals);
    const fractionalPart = paddedValue.slice(-decimals).replace(/0+$/, '');

    return fractionalPart.length > 0 ? `${wholePart}.${fractionalPart}` : wholePart;
}

export function useNftDetail(
    contractAddress?: string,
    tokenId?: string | number,
    refreshKey?: string | null,
) {
    const { provider, network, address, walletAddress } = useWalletConnect();
    const [nftDetails, setNftDetails] = useState<NftDetails | null>(null);
    const { listing } = useGetListingForToken(contractAddress, tokenId, refreshKey);
    const [connectedAddressHex, setConnectedAddressHex] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const nftDetailsWithListingTopOffer = useMemo(() => {
        if (!nftDetails) {
            return nftDetails;
        }

        const listingPrice = listing ? formatTokenUnits(listing.priceSats, 8) : null;
        const listingCurrencyAddress = listing?.currency ?? null;
        const listingCurrencySymbol = getListingCurrencySymbol(listingCurrencyAddress);

        return {
            ...nftDetails,
            listingId: listing?.listingId ?? null,
            listingStatusCode: listing?.status ?? null,
            listingStatusLabel: listing?.statusLabel ?? null,
            listingPriceSats: listing?.priceSats ?? null,
            listingPrice: listingPrice ?? null,
            listingCurrencyAddress,
            listingCurrencySymbol,
        };
    }, [listing, nftDetails]);

    const connectedAddress = useMemo(() => {
        return normalizeAddress(walletAddress ?? address);
    }, [address, walletAddress]);

    useEffect(() => {
        let isCancelled = false;

        async function resolveConnectedAddressHex() {
            const resolvedAddressHex = await convertBech32AddressToHex(provider, connectedAddress);

            if (!isCancelled) {
                setConnectedAddressHex(resolvedAddressHex ?? connectedAddress);
            }
        }

        void resolveConnectedAddressHex();

        return () => {
            isCancelled = true;
        };
    }, [connectedAddress, provider]);

    useEffect(() => {
        let isCancelled = false;

        async function loadNftDetails() {
            if (!contractAddress || tokenId === undefined) {
                setNftDetails(null);
                setError('Missing NFT route params.');
                setLoading(false);
                return;
            }

            const parsedTokenId = parseTokenId(tokenId);
            if (parsedTokenId === undefined) {
                setNftDetails(null);
                setError('Invalid token ID.');
                setLoading(false);
                return;
            }

            setLoading(true);
            setError(null);

            try {
                console.debug('[useNftDetail] Start load', {
                    contractAddress,
                    tokenId,
                    parsedTokenId: parsedTokenId.toString(),
                    hasProvider: Boolean(provider),
                    network,
                });

                const mockDetails = await mockNftDetails(contractAddress, Number(parsedTokenId));
                console.debug('[useNftDetail] Mock details loaded', mockDetails);

                let mergedDetails = mockDetails;

                if (provider && network && isSupportedContractAddress(contractAddress)) {
                    try {
                        // Read-only calls do not require a connected caller address.
                        const contract = getContract<OP721NftDetailContract>(
                            contractAddress,
                            OP721_NFT_DETAIL_ABI,
                            provider,
                            network,
                        );
                        console.debug('[useNftDetail] Contract instance created', {
                            contractAddress,
                            network,
                        });

                        const [ownerCallResult, metadataCallResult, tokenURIResult] =
                            await Promise.all([
                                contract.ownerOf(parsedTokenId),
                                contract.metadata(),
                                contract.tokenURI(parsedTokenId),
                            ]);
                        console.debug('[useNftDetail] Contract calls succeeded', {
                            ownerProperties: ownerCallResult.properties,
                            metadataProperties: metadataCallResult.properties,
                            tokenUriProperties: tokenURIResult.properties,
                        });

                        const ownerAddress = toOptionalString(ownerCallResult.properties.owner);
                        const collectionName = toOptionalString(metadataCallResult.properties.name);
                        const collectionSymbol = toOptionalString(
                            metadataCallResult.properties.symbol,
                        );
                        const iconUrl = toOptionalString(metadataCallResult.properties.icon);
                        const tokenURI = toOptionalString(tokenURIResult.properties.uri);

                        let tokenImageUrl: string | undefined;
                        if (tokenURI) {
                            try {
                                const tokenMetadataResponse = await fetch(tokenURI);
                                if (tokenMetadataResponse.ok) {
                                    const tokenMetadata = (await tokenMetadataResponse.json()) as {
                                        imageUrl?: string;
                                    };
                                    tokenImageUrl = tokenMetadata.imageUrl;
                                }
                            } catch (fetchError) {
                                console.warn(
                                    '[useNftDetail] Failed to fetch tokenURI metadata:',
                                    fetchError,
                                );
                            }
                        }

                        console.debug('[useNftDetail] Parsed on-chain values', {
                            ownerAddress,
                            collectionName,
                            collectionSymbol,
                            iconUrl,
                            tokenURI,
                            tokenImageUrl,
                        });

                        mergedDetails = {
                            ...mockDetails,
                            ownerAddress: ownerAddress ?? mockDetails.ownerAddress,
                            collectionName: collectionName ?? mockDetails.collectionName,
                            collectionImageUrl: iconUrl ?? mockDetails.collectionImageUrl,
                            tokenName: collectionSymbol
                                ? `${collectionSymbol} #${parsedTokenId.toString()}`
                                : mockDetails.tokenName,
                            imageUrl: tokenImageUrl ?? mockDetails.imageUrl,
                        };
                    } catch (contractReadError) {
                        const errorMessage =
                            contractReadError instanceof Error
                                ? contractReadError.message
                                : String(contractReadError);

                        if (errorMessage.includes('not a valid P2OP or P2PK address')) {
                            console.debug(
                                '[useNftDetail] Skipping on-chain read for unsupported address format',
                                {
                                    contractAddress,
                                    errorMessage,
                                },
                            );
                        } else {
                            console.warn('Failed to read on-chain NFT details:', contractReadError);
                        }
                    }
                } else if (provider && network) {
                    console.debug(
                        '[useNftDetail] Skipping on-chain read due to unsupported address',
                        {
                            contractAddress,
                        },
                    );
                }

                if (!isCancelled) {
                    console.debug('[useNftDetail] Final merged details', mergedDetails);
                    setNftDetails(mergedDetails);
                }
            } catch (loadError) {
                console.error('[useNftDetail] Failed to load NFT details', loadError);
                if (!isCancelled) {
                    setNftDetails(null);
                    setError('Failed to load NFT details.');
                }
            } finally {
                if (!isCancelled) {
                    setLoading(false);
                }
            }
        }

        loadNftDetails();

        return () => {
            isCancelled = true;
        };
    }, [contractAddress, network, provider, tokenId, refreshKey]);

    const isNftOwner = useMemo(() => {
        if (!nftDetails?.ownerAddress || !connectedAddressHex) {
            return false;
        }

        return normalizeAddress(nftDetails.ownerAddress) === connectedAddressHex;
    }, [connectedAddressHex, nftDetails?.ownerAddress]);

    return {
        nftDetails: nftDetailsWithListingTopOffer,
        isNftOwner,
        loading,
        error,
    };
}
