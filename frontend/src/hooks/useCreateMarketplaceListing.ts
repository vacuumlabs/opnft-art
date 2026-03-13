import { useCallback, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes, Address } from '@btc-vision/transaction';
import { toast } from 'sonner';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { MARKETPLACE_CONTRACT, PILL_CONTRACT_ADDRESS } from '@/lib/contracts';

type MarketplaceContract = BaseContractProperties & {
    createListing(
        collection: Address,
        tokenId: bigint,
        price: bigint,
        currency: Address,
    ): Promise<CallResult<{ listingId: bigint }>>;
};

type OP721ApprovalContract = BaseContractProperties & {
    isApprovedForAll(owner: Address, operator: Address): Promise<CallResult<{ approved: boolean }>>;
    setApprovalForAll(operator: Address, approved: boolean): Promise<CallResult<Record<string, never>>>;
};

const MARKETPLACE_ABI: BitcoinInterfaceAbi = [
    {
        name: 'createListing',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [
            { name: 'collection', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
            { name: 'price', type: ABIDataTypes.UINT256 },
            { name: 'currency', type: ABIDataTypes.ADDRESS },
        ],
        outputs: [{ name: 'listingId', type: ABIDataTypes.UINT256 }],
    },
];

const OP721_APPROVAL_ABI: BitcoinInterfaceAbi = [
    {
        name: 'isApprovedForAll',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [
            { name: 'owner', type: ABIDataTypes.ADDRESS },
            { name: 'operator', type: ABIDataTypes.ADDRESS },
        ],
        outputs: [{ name: 'approved', type: ABIDataTypes.BOOL }],
    },
    {
        name: 'setApprovalForAll',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [
            { name: 'operator', type: ABIDataTypes.ADDRESS },
            { name: 'approved', type: ABIDataTypes.BOOL },
        ],
        // OP721 implementations may not return a value for this state-changing call.
        outputs: [],
    },
];

type CreateListingArgs = {
    collectionAddress: string;
    tokenId: bigint | number | string;
    price: bigint | number | string;
};

type ListingCreatedEventDetails = {
    listingId: string;
    seller: string;
    collection: string;
    tokenId: string;
    price: string;
    currency?: string;
};

type CreateListingResult = {
    transactionId: string;
    listingId?: string;
    listingCreated?: ListingCreatedEventDetails;
};

type CreateListingStatus = 'idle' | 'submitting' | 'submitted' | 'merged';

function toBigIntString(value: unknown): string | undefined {
    if (typeof value === 'bigint') {
        return value.toString();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        return BigInt(value).toString();
    }

    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    return undefined;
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

function toPositiveBigInt(value: bigint | number | string, field: string): bigint {
    if (typeof value === 'bigint') {
        if (value <= 0n) {
            throw new Error(`${field} must be greater than zero.`);
        }

        return value;
    }

    if (typeof value === 'number') {
        if (!Number.isFinite(value) || !Number.isInteger(value)) {
            throw new Error(`${field} must be a whole number.`);
        }

        return toPositiveBigInt(BigInt(value), field);
    }

    const normalized = value.trim();
    if (!/^\d+$/.test(normalized)) {
        throw new Error(`${field} must be a whole number.`);
    }

    return toPositiveBigInt(BigInt(normalized), field);
}

function toNonNegativeBigInt(value: bigint | number | string, field: string): bigint {
    if (typeof value === 'bigint') {
        if (value < 0n) {
            throw new Error(`${field} must be zero or greater.`);
        }

        return value;
    }

    if (typeof value === 'number') {
        if (!Number.isFinite(value) || !Number.isInteger(value)) {
            throw new Error(`${field} must be a whole number.`);
        }

        return toNonNegativeBigInt(BigInt(value), field);
    }

    const normalized = value.trim();
    if (!/^\d+$/.test(normalized)) {
        throw new Error(`${field} must be a whole number.`);
    }

    return toNonNegativeBigInt(BigInt(normalized), field);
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

export function useCreateMarketplaceListing() {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [isCreatingListing, setIsCreatingListing] = useState(false);
    const [createListingError, setCreateListingError] = useState<string | null>(null);
    const [lastCreateListingTxId, setLastCreateListingTxId] = useState<string | null>(null);
    const [lastCreatedListingId, setLastCreatedListingId] = useState<string | null>(null);
    const [lastListingCreatedEvent, setLastListingCreatedEvent] =
        useState<ListingCreatedEventDetails | null>(null);
    const [createListingStatus, setCreateListingStatus] = useState<CreateListingStatus>('idle');

    const createListing = useCallback(
        async ({
            collectionAddress,
            tokenId,
            price,
        }: CreateListingArgs): Promise<CreateListingResult> => {
            if (isCreatingListing) {
                throw new Error('Listing creation already in progress.');
            }

            if (!provider || !network || !walletAddress || !address) {
                throw new Error('Connect wallet before creating a listing.');
            }

            if (!MARKETPLACE_CONTRACT) {
                throw new Error('Missing marketplace contract address.');
            }

            if (!collectionAddress) {
                throw new Error('Missing collection address.');
            }

            if (!PILL_CONTRACT_ADDRESS) {
                throw new Error('Missing PILL token contract address.');
            }

            const normalizedTokenId = toNonNegativeBigInt(tokenId, 'Token ID');
            const normalizedPrice = toPositiveBigInt(price, 'Listing price');

            setIsCreatingListing(true);
            setCreateListingError(null);
            setCreateListingStatus('submitting');
            setLastCreateListingTxId(null);
            setLastCreatedListingId(null);
            setLastListingCreatedEvent(null);

            const submissionToastId = toast.loading('Submitting listing transaction...');

            try {
                const marketplaceAddress = await resolveContractCallAddress(
                    MARKETPLACE_CONTRACT,
                    provider,
                    true,
                );
                const collectionContractAddress = await resolveContractCallAddress(
                    collectionAddress,
                    provider,
                    true,
                );
                const pillCurrencyAddress = await resolveContractCallAddress(
                    PILL_CONTRACT_ADDRESS,
                    provider,
                    true,
                );

                const nftContract = getContract<OP721ApprovalContract>(
                    collectionAddress,
                    OP721_APPROVAL_ABI,
                    provider,
                    network,
                    address,
                );

                const approvalCall = await nftContract.isApprovedForAll(
                    address,
                    marketplaceAddress,
                );

                const isMarketplaceApproved = toBoolean(approvalCall.properties.approved);

                if (!isMarketplaceApproved) {
                    const setApprovalCall = await nftContract.setApprovalForAll(
                        marketplaceAddress,
                        true,
                    );

                    await setApprovalCall.sendTransaction({
                        signer: signer ?? null,
                        mldsaSigner: null,
                        refundTo: walletAddress,
                        maximumAllowedSatToSpend: 2_000_000n,
                        network,
                        from: address,
                    });
                }

                const contract = getContract<MarketplaceContract>(
                    MARKETPLACE_CONTRACT,
                    MARKETPLACE_ABI,
                    provider,
                    network,
                    address,
                );

                const callResult = await contract.createListing(
                    collectionContractAddress,
                    normalizedTokenId,
                    normalizedPrice,
                    pillCurrencyAddress,
                );

                const txReceipt = await callResult.sendTransaction({
                    signer: signer ?? null,
                    mldsaSigner: null,
                    refundTo: walletAddress,
                    maximumAllowedSatToSpend: 2_000_000n,
                    network,
                    from: address,
                });

                toast.success('Listing transaction submitted.', {
                    id: submissionToastId,
                    description: `Tx: ${txReceipt.transactionId}`,
                });

                const listingId = toBigIntString(callResult.properties.listingId);

                setLastCreateListingTxId(txReceipt.transactionId);
                setLastCreatedListingId(listingId ?? null);
                setCreateListingStatus('submitted');

                setCreateListingStatus('merged');

                toast.success('Listing transaction merged.', {
                    description: listingId ? `Listing ID: ${listingId}` : `Tx: ${txReceipt.transactionId}`,
                });

                if (listingId) {
                    return {
                        transactionId: txReceipt.transactionId,
                        listingId,
                    };
                }

                return {
                    transactionId: txReceipt.transactionId,
                };
            } catch (error) {
                console.error(error);
                const baseMessage =
                    error instanceof Error ? error.message : 'Failed to create listing.';
                const message = `${baseMessage} (tokenId=${String(tokenId)}, price=${String(price)} PILL base units)`;
                setCreateListingError(message);
                setCreateListingStatus('idle');
                toast.error('Listing failed.', {
                    id: submissionToastId,
                    description: message,
                });
                throw error;
            } finally {
                setIsCreatingListing(false);
            }
        },
        [
            address,
            isCreatingListing,
            network,
            provider,
            signer,
            walletAddress,
        ],
    );

    return {
        createListing,
        isCreatingListing,
        createListingError,
        createListingStatus,
        lastCreateListingTxId,
        lastCreatedListingId,
        lastListingCreatedEvent,
    };
}
