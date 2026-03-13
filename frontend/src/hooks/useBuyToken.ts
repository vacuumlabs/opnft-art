import { useCallback, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes, Address } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
    type OPNetEvent,
} from 'opnet';
import { MARKETPLACE_CONTRACT, PILL_CONTRACT_ADDRESS } from '@/lib/contracts';

type MarketplaceBuyContract = BaseContractProperties & {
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
    buy(listingId: bigint): Promise<CallResult<{ success: boolean }>>;
};

type PillTokenContract = BaseContractProperties & {
    allowance(owner: Address, spender: Address): Promise<
        CallResult<{
            amount?: bigint;
            remaining?: bigint;
            value?: bigint;
        }>
    >;
    increaseAllowance(
        spender: Address,
        amount: bigint,
    ): Promise<CallResult<Record<string, never>>>;
    approve(spender: Address, amount: bigint): Promise<CallResult<Record<string, never>>>;
};

type ListingSoldEventDetails = {
    listingId: string;
    seller: string;
    buyer: string;
    collection: string;
    tokenId: string;
    price: string;
    currency: string;
};

const MARKETPLACE_BUY_ABI: BitcoinInterfaceAbi = [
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
    {
        name: 'buy',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [{ name: 'listingId', type: ABIDataTypes.UINT256 }],
        outputs: [{ name: 'success', type: ABIDataTypes.BOOL }],
    },
    {
        name: 'ListingSold',
        type: BitcoinAbiTypes.Event,
        values: [
            { name: 'listingId', type: ABIDataTypes.UINT256 },
            { name: 'seller', type: ABIDataTypes.ADDRESS },
            { name: 'buyer', type: ABIDataTypes.ADDRESS },
            { name: 'collection', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
            { name: 'price', type: ABIDataTypes.UINT256 },
            { name: 'currency', type: ABIDataTypes.ADDRESS },
        ],
    },
];

const PILL_TOKEN_APPROVAL_ABI: BitcoinInterfaceAbi = [
    {
        name: 'allowance',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [
            { name: 'owner', type: ABIDataTypes.ADDRESS },
            { name: 'spender', type: ABIDataTypes.ADDRESS },
        ],
        outputs: [{ name: 'amount', type: ABIDataTypes.UINT256 }],
    },
    {
        name: 'approve',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [
            { name: 'spender', type: ABIDataTypes.ADDRESS },
            { name: 'amount', type: ABIDataTypes.UINT256 },
        ],
        outputs: [],
    },
    {
        name: 'increaseAllowance',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [
            { name: 'spender', type: ABIDataTypes.ADDRESS },
            { name: 'amount', type: ABIDataTypes.UINT256 },
        ],
        outputs: [],
    },
];

const PILL_TOKEN_BASE_UNITS = 10n ** 8n;

/** Max uint256 — use for marketplace so one approval covers all future PILL purchases. */
const PILL_INFINITE_ALLOWANCE = (2n ** 256n) - 1n;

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

function toAddressString(value: unknown): string | null {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    if (typeof value === 'object' && value !== null && 'toString' in value) {
        const asString = String(value);
        return asString.length > 0 ? asString : null;
    }

    return null;
}

function getAllowanceFromProperties(properties: {
    amount?: unknown;
    remaining?: unknown;
    value?: unknown;
}): bigint | null {
    return (
        toBigInt(properties.amount) ??
        toBigInt(properties.remaining) ??
        toBigInt(properties.value) ??
        null
    );
}

function isMethodNotFoundError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /method\s+not\s+found|unknown\s+method/i.test(message);
}

function normalizeAllowanceToBaseUnits(allowance: bigint, requiredAmount: bigint): bigint {
    if (allowance >= requiredAmount) {
        return allowance;
    }

    const scaledAllowance = allowance * PILL_TOKEN_BASE_UNITS;
    return scaledAllowance >= requiredAmount ? scaledAllowance : allowance;
}

function getListingSoldEventDetails(events: OPNetEvent[]): ListingSoldEventDetails | null {
    const soldEvent = events.find((event) => event.type === 'ListingSold');
    if (!soldEvent) {
        return null;
    }

    const properties = soldEvent.properties as Record<string, unknown>;
    const listingId = toBigInt(properties.listingId)?.toString();
    const seller = toAddressString(properties.seller);
    const buyer = toAddressString(properties.buyer);
    const collection = toAddressString(properties.collection);
    const tokenId = toBigInt(properties.tokenId)?.toString();
    const price = toBigInt(properties.price)?.toString();
    const currency = toAddressString(properties.currency);

    if (!listingId || !seller || !buyer || !collection || !tokenId || !price || !currency) {
        return null;
    }

    return {
        listingId,
        seller,
        buyer,
        collection,
        tokenId,
        price,
        currency,
    };
}

async function resolveContractAddress(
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

function parseTokenId(tokenId?: string | number | bigint): bigint | null {
    if (tokenId === undefined || tokenId === null) {
        return null;
    }

    return toBigInt(tokenId);
}

export function useBuyToken(collectionAddress?: string, tokenId?: string | number | bigint) {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [isBuyingToken, setIsBuyingToken] = useState(false);
    const [buyTokenError, setBuyTokenError] = useState<string | null>(null);
    const [lastBuyTokenTxId, setLastBuyTokenTxId] = useState<string | null>(null);
    const [lastListingSoldEvent, setLastListingSoldEvent] =
        useState<ListingSoldEventDetails | null>(null);
    const [resolvedListingId, setResolvedListingId] = useState<bigint | null>(null);

    const getTokenAllowance = useCallback(
        async (tokenAddress: string, owner: Address, spender: Address): Promise<bigint> => {
            if (!provider || !network || !address) {
                throw new Error('Connect wallet before checking token allowance.');
            }

            const tokenContract = getContract<PillTokenContract>(
                tokenAddress,
                PILL_TOKEN_APPROVAL_ABI,
                provider,
                network,
                address,
            );

            const allowanceCall = await tokenContract.allowance(owner, spender);
            const currentAllowance = getAllowanceFromProperties(allowanceCall.properties);

            if (currentAllowance === null) {
                throw new Error('Could not read token allowance.');
            }

            return currentAllowance;
        },
        [address, network, provider],
    );

    const ensureTokenAllowance = useCallback(
        async ({
            tokenAddress,
            requiredAmount,
            spender,
        }: {
            tokenAddress: string;
            requiredAmount: bigint;
            spender: Address;
        }): Promise<bigint> => {
            if (!provider || !network || !walletAddress || !address) {
                throw new Error('Connect wallet before approving token allowance.');
            }

            const currentAllowance = await getTokenAllowance(tokenAddress, address, spender);
            const normalizedCurrentAllowance = normalizeAllowanceToBaseUnits(
                currentAllowance,
                requiredAmount,
            );

            if (normalizedCurrentAllowance >= requiredAmount) {
                return normalizedCurrentAllowance;
            }

            const allowanceToIncreaseBy = requiredAmount - normalizedCurrentAllowance;
            const tokenContract = getContract<PillTokenContract>(
                tokenAddress,
                PILL_TOKEN_APPROVAL_ABI,
                provider,
                network,
                address,
            );

            try {
                const approveCall = await tokenContract.approve(spender, requiredAmount);
                await approveCall.sendTransaction({
                    signer: signer ?? null,
                    mldsaSigner: null,
                    refundTo: walletAddress,
                    maximumAllowedSatToSpend: 2_000_000n,
                    network,
                    from: address,
                });
            } catch (approveError) {
                try {
                    const increaseAllowanceCall = await tokenContract.increaseAllowance(
                        spender,
                        allowanceToIncreaseBy,
                    );

                    await increaseAllowanceCall.sendTransaction({
                        signer: signer ?? null,
                        mldsaSigner: null,
                        refundTo: walletAddress,
                        maximumAllowedSatToSpend: 2_000_000n,
                        network,
                        from: address,
                    });
                } catch (increaseAllowanceError) {
                    if (!isMethodNotFoundError(approveError) && !isMethodNotFoundError(increaseAllowanceError)) {
                        throw increaseAllowanceError;
                    }

                    throw new Error(
                        `Failed to update token allowance. approve: ${
                            approveError instanceof Error ? approveError.message : String(approveError)
                        } | increaseAllowance: ${
                            increaseAllowanceError instanceof Error
                                ? increaseAllowanceError.message
                                : String(increaseAllowanceError)
                        }`,
                    );
                }
            }

            const updatedRawAllowance = await getTokenAllowance(tokenAddress, address, spender);
            return normalizeAllowanceToBaseUnits(updatedRawAllowance, requiredAmount);
        },
        [address, getTokenAllowance, network, provider, signer, walletAddress],
    );

    const resolveListingIdForToken = useCallback(async (): Promise<bigint> => {
        if (!provider || !network) {
            throw new Error('Connect wallet before resolving listing.');
        }

        if (!MARKETPLACE_CONTRACT) {
            throw new Error('Missing marketplace contract address.');
        }

        const parsedTokenId = parseTokenId(tokenId);
        if (!collectionAddress || parsedTokenId === null) {
            throw new Error('Missing collection or token information for buy operation.');
        }

        const marketplaceContract = getContract<MarketplaceBuyContract>(
            MARKETPLACE_CONTRACT,
            MARKETPLACE_BUY_ABI,
            provider,
            network,
            address,
        );

        const collection = await resolveContractAddress(collectionAddress, provider, true);
        const listingForTokenResult = await marketplaceContract.getListingForToken(
            collection,
            parsedTokenId,
        );

        const listingId = toBigInt(listingForTokenResult.properties.listingId);
        if (listingId === null || listingId === 0n) {
            throw new Error('No listing found for this token.');
        }

        setResolvedListingId(listingId);
        return listingId;
    }, [address, collectionAddress, network, provider, tokenId]);

    const buyToken = useCallback(async (): Promise<boolean> => {
        if (isBuyingToken) {
            throw new Error('Buy transaction already in progress.');
        }

        if (!provider || !network || !walletAddress || !address) {
            throw new Error('Connect wallet before buying.');
        }

        if (!MARKETPLACE_CONTRACT) {
            throw new Error('Missing marketplace contract address.');
        }

        setIsBuyingToken(true);
        setBuyTokenError(null);

        try {
            const listingIdAsBigInt = await resolveListingIdForToken();
            const marketplaceAddress = await resolveContractAddress(
                MARKETPLACE_CONTRACT,
                provider,
                true,
            );

            const marketplaceContract = getContract<MarketplaceBuyContract>(
                MARKETPLACE_CONTRACT,
                MARKETPLACE_BUY_ABI,
                provider,
                network,
                address,
            );

            const listingCallResult = await marketplaceContract.getListing(listingIdAsBigInt);
            const listingPrice = toBigInt(listingCallResult.properties.price);
            const listingStatus = toBigInt(listingCallResult.properties.status);

            if (listingPrice === null || listingPrice <= 0n) {
                throw new Error('Invalid listing price.');
            }

            if (listingStatus === null || listingStatus !== 0n) {
                throw new Error(`Listing is not active. Status=${String(listingCallResult.properties.status)}`);
            }

            if (PILL_CONTRACT_ADDRESS) {
                let isPillListing = false;
                try {
                    const pillAddress = await resolveContractAddress(PILL_CONTRACT_ADDRESS, provider, true);
                    const listingCurrency = await resolveContractAddress(
                        String(listingCallResult.properties.currency),
                        provider,
                        true,
                    );
                    isPillListing =
                        listingCurrency.toHex().toLowerCase() === pillAddress.toHex().toLowerCase();
                } catch {
                    // If currency lookup fails, continue and let buy call enforce contract rules.
                }

                if (isPillListing) {
                    await ensureTokenAllowance({
                        tokenAddress: PILL_CONTRACT_ADDRESS,
                        requiredAmount: PILL_INFINITE_ALLOWANCE,
                        spender: marketplaceAddress,
                    });
                    // No post-approve check: allowance read-back can be stale until next block;
                    // if ensureTokenAllowance didn't throw, the approval was submitted.
                }
            }

            const buyCall = await marketplaceContract.buy(listingIdAsBigInt);
            const buyReceipt = await buyCall.sendTransaction({
                signer: signer ?? null,
                mldsaSigner: null,
                refundTo: walletAddress,
                maximumAllowedSatToSpend: 2_000_000n,
                network,
                from: address,
            });

            setLastBuyTokenTxId(buyReceipt.transactionId);

            try {
                const receipt = await provider.getTransactionReceipt(buyReceipt.transactionId);
                const decodedEvents = marketplaceContract.decodeEvents(
                    (receipt as { events?: unknown[] }).events ?? [],
                );
                const listingSoldEvent = getListingSoldEventDetails(decodedEvents);
                if (listingSoldEvent) {
                    setLastListingSoldEvent(listingSoldEvent);
                }
            } catch {
                // Event receipt may not be indexed immediately.
            }

            return toBoolean(buyCall.properties.success);
        } catch (error) {
            const errorMessage =
                error instanceof Error ? error.message : 'Failed to buy NFT listing.';
            setBuyTokenError(errorMessage);
            throw error;
        } finally {
            setIsBuyingToken(false);
        }
    }, [
        address,
        ensureTokenAllowance,
        isBuyingToken,
        network,
        provider,
        resolveListingIdForToken,
        signer,
        walletAddress,
    ]);

    const resetBuyFlow = useCallback(() => {
        setBuyTokenError(null);
        setLastBuyTokenTxId(null);
        setLastListingSoldEvent(null);
        setResolvedListingId(null);
    }, []);

    return {
        hasTokenContext: Boolean(collectionAddress) && parseTokenId(tokenId) !== null,
        resolvedListingId: resolvedListingId?.toString() ?? null,
        getTokenAllowance,
        ensureTokenAllowance,
        buyToken,
        isBuyingToken,
        buyTokenError,
        lastBuyTokenTxId,
        lastListingSoldEvent,
        resetBuyFlow,
    };
}
