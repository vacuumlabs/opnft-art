import { useCallback, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { MARKETPLACE_CONTRACT } from '@/lib/contracts';

type MarketplaceCancelContract = BaseContractProperties & {
    cancelListing(listingId: bigint): Promise<CallResult<{ success: boolean }>>;
};

const MARKETPLACE_CANCEL_ABI: BitcoinInterfaceAbi = [
    {
        name: 'cancelListing',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [{ name: 'listingId', type: ABIDataTypes.UINT256 }],
        outputs: [{ name: 'success', type: ABIDataTypes.BOOL }],
    },
];

function toBigInt(value: string | null): bigint | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }

    const trimmed = String(value).trim();
    if (!/^\d+$/.test(trimmed)) {
        return null;
    }

    return BigInt(trimmed);
}

export function useCancelListing(listingId: string | null) {
    const { provider, network, walletAddress, address } = useWalletConnect();
    const [isCancelling, setIsCancelling] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [lastCancelTxId, setLastCancelTxId] = useState<string | null>(null);

    const cancelListing = useCallback(async (): Promise<boolean> => {
        if (!listingId) {
            setCancelError('No listing to cancel.');
            throw new Error('No listing to cancel.');
        }

        const listingIdBigInt = toBigInt(listingId);
        if (listingIdBigInt === null || listingIdBigInt < 0n) {
            setCancelError('Invalid listing ID.');
            throw new Error('Invalid listing ID.');
        }

        if (!provider || !network || !walletAddress || !address) {
            const message = 'Connect wallet before cancelling a listing.';
            setCancelError(message);
            throw new Error(message);
        }

        if (!MARKETPLACE_CONTRACT) {
            const message = 'Missing marketplace contract address.';
            setCancelError(message);
            throw new Error(message);
        }

        setIsCancelling(true);
        setCancelError(null);

        try {
            const contract = getContract<MarketplaceCancelContract>(
                MARKETPLACE_CONTRACT,
                MARKETPLACE_CANCEL_ABI,
                provider,
                network,
                address,
            );

            const callResult = await contract.cancelListing(listingIdBigInt);
            const receipt = await callResult.sendTransaction({
                signer: null,
                mldsaSigner: null,
                refundTo: walletAddress,
                maximumAllowedSatToSpend: 2_000_000n,
                network,
                from: address,
            });

            setLastCancelTxId(receipt.transactionId);
            return Boolean(callResult.properties.success);
        } catch (error) {
            const message =
                error instanceof Error ? error.message : 'Failed to cancel listing.';
            setCancelError(message);
            throw error;
        } finally {
            setIsCancelling(false);
        }
    }, [listingId, address, network, provider, walletAddress]);

    return {
        cancelListing,
        isCancelling,
        cancelError,
        lastCancelTxId,
    };
}
