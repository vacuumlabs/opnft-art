import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes } from '@btc-vision/transaction';
import { toast } from 'sonner';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { readCollectionMintInfo } from '@/lib/mintInfo';

function toOptionalNonEmptyAddress(value: string | null | undefined): string | undefined {
    if (!value) {
        return undefined;
    }

    const trimmedValue = value.trim();
    return trimmedValue.length > 0 ? trimmedValue : undefined;
}

function toAddressString(value: unknown): string | null {
    if (!value) {
        return null;
    }

    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    if (typeof value === 'object' && 'toString' in value) {
        const asString = String(value).trim();
        return asString.length > 0 ? asString : null;
    }

    return null;
}

type CollectionMintControlContract = BaseContractProperties & {
    openMinting(): Promise<CallResult<{ success: boolean }>>;
    closeMinting(): Promise<CallResult<{ success: boolean }>>;
};

const MINT_TOGGLE_ABI: BitcoinInterfaceAbi = [
    {
        name: 'openMinting',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [],
        outputs: [{ name: 'success', type: ABIDataTypes.BOOL }],
    },
    {
        name: 'closeMinting',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [],
        outputs: [{ name: 'success', type: ABIDataTypes.BOOL }],
    },
];

function isFailureStatus(status: unknown): boolean {
    if (typeof status === 'bigint') {
        return status === 0n;
    }

    if (typeof status === 'number') {
        return status === 0;
    }

    if (typeof status === 'string') {
        const normalized = status.trim().toLowerCase();
        return normalized === '0' || normalized === 'failed' || normalized === 'false';
    }

    return false;
}

export function useToggleMintingForCollection(collectionAddress?: string) {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [isTogglingMint, setIsTogglingMint] = useState(false);
    const [isResolvingOwner, setIsResolvingOwner] = useState(false);
    const [toggleMintError, setToggleMintError] = useState<string | null>(null);
    const [lastToggleTransactionId, setLastToggleTransactionId] = useState<string | null>(null);
    const [collectionOwner, setCollectionOwner] = useState<string | null>(null);

    const connectedAddress = useMemo(() => {
        const rawAddress = walletAddress ?? address;
        return rawAddress ? String(rawAddress).trim().toLowerCase() : '';
    }, [address, walletAddress]);

    const isWalletConnected = Boolean(connectedAddress);

    const isCollectionOwner = useMemo(() => {
        if (!collectionOwner || !connectedAddress) {
            return false;
        }

        return collectionOwner.toLowerCase() === connectedAddress;
    }, [collectionOwner, connectedAddress]);

    useEffect(() => {
        let isCancelled = false;

        async function resolveCollectionOwner() {
            const sanitizedCollectionAddress = toOptionalNonEmptyAddress(collectionAddress);

            if (!sanitizedCollectionAddress || !provider || !network) {
                setCollectionOwner(null);
                return;
            }

            setIsResolvingOwner(true);

            try {
                const mintInfo = await readCollectionMintInfo({
                    collectionAddress: sanitizedCollectionAddress,
                    provider,
                    network,
                    ...(address ? { from: address } : {}),
                });

                if (!isCancelled) {
                    setCollectionOwner(toAddressString(mintInfo.owner));
                }
            } catch {
                if (!isCancelled) {
                    setCollectionOwner(null);
                }
            } finally {
                if (!isCancelled) {
                    setIsResolvingOwner(false);
                }
            }
        }

        resolveCollectionOwner();

        return () => {
            isCancelled = true;
        };
    }, [address, collectionAddress, network, provider]);

    const waitForMintingState = useCallback(
        async (
            targetCollectionAddress: string,
            txid: string,
            expectedOpenState: boolean,
        ): Promise<boolean> => {
            if (!provider || !network) {
                throw new Error('Provider not connected.');
            }

            for (let i = 0; i < 100; i += 1) {
                try {
                    const receipt = await provider.getTransactionReceipt(txid);
                    const maybeStatus = (receipt as { status?: unknown }).status;

                    if (maybeStatus !== undefined && isFailureStatus(maybeStatus)) {
                        return false;
                    }

                    const mintInfo = await readCollectionMintInfo({
                        collectionAddress: targetCollectionAddress,
                        provider,
                        network,
                        ...(address ? { from: address } : {}),
                    });

                    if (mintInfo.mintingOpen === expectedOpenState) {
                        return true;
                    }
                } catch {
                    // Receipt or state read can fail while transaction is still being indexed.
                }

                await new Promise((resolve) => setTimeout(resolve, 2000));
            }

            return false;
        },
        [address, network, provider],
    );

    const toggleMint = useCallback(
        async (targetCollectionAddress: string, shouldOpen: boolean): Promise<string> => {
            if (isTogglingMint) {
                throw new Error('Mint toggle already in progress.');
            }

            if (!provider || !network || !walletAddress || !address) {
                throw new Error('Connect wallet before changing mint status.');
            }

            if (!targetCollectionAddress) {
                throw new Error('Missing collection contract address.');
            }

            const operation = shouldOpen ? 'Open minting' : 'Close minting';

            setIsTogglingMint(true);
            setToggleMintError(null);

            try {
                const contract = getContract<CollectionMintControlContract>(
                    targetCollectionAddress,
                    MINT_TOGGLE_ABI,
                    provider,
                    network,
                    address,
                );

                let callResult: CallResult<{ success: boolean }>;
                try {
                    callResult = shouldOpen ? await contract.openMinting() : await contract.closeMinting();

                    toast.success(`${operation} simulation succeeded.`, {
                        description: 'Transaction submitted: No (submitting now).',
                    });
                } catch (error) {
                    const message =
                        error instanceof Error ? error.message : `${operation} simulation failed.`;

                    toast.error(`${operation} simulation failed.`, {
                        description: `Transaction submitted: No. ${message}`,
                    });

                    throw error;
                }

                let txReceipt: { transactionId: string };
                try {
                    txReceipt = await callResult.sendTransaction({
                        signer: signer ?? null,
                        mldsaSigner: null,
                        refundTo: walletAddress,
                        maximumAllowedSatToSpend: 2_000_000n,
                        network,
                        from: address,
                    });
                } catch (error) {
                    const message =
                        error instanceof Error ? error.message : 'Unable to submit transaction.';

                    toast.error(`${operation} transaction submission failed.`, {
                        description: `Transaction submitted: No. ${message}`,
                    });

                    throw error;
                }

                setLastToggleTransactionId(txReceipt.transactionId);

                toast.success(`${operation} transaction submitted.`, {
                    description: `Transaction submitted: Yes. TxID: ${txReceipt.transactionId}`,
                });

                const applied = await waitForMintingState(
                    targetCollectionAddress,
                    txReceipt.transactionId,
                    shouldOpen,
                );

                if (applied) {
                    toast.success(`Minting ${shouldOpen ? 'opened' : 'closed'} successfully.`, {
                        description: `Transaction confirmed. TxID: ${txReceipt.transactionId}`,
                    });
                    setToggleMintError(null);
                } else {
                    const failureMessage = `Minting ${shouldOpen ? 'open' : 'close'} transaction did not finalize successfully.`;
                    setToggleMintError(failureMessage);
                    toast.error(`Minting ${shouldOpen ? 'open' : 'close'} failed.`, {
                        description: `Transaction submitted: Yes. TxID: ${txReceipt.transactionId}`,
                    });
                }

                return txReceipt.transactionId;
            } catch (error) {
                const message = error instanceof Error ? error.message : `${operation} failed.`;
                setToggleMintError(message);
                throw error;
            } finally {
                setIsTogglingMint(false);
            }
        },
        [
            address,
            isCollectionOwner,
            isTogglingMint,
            network,
            provider,
            signer,
            waitForMintingState,
            walletAddress,
        ],
    );

    const openMint = useCallback(
        async (targetCollectionAddress: string): Promise<string> => {
            return toggleMint(targetCollectionAddress, true);
        },
        [toggleMint],
    );

    const closeMint = useCallback(
        async (targetCollectionAddress: string): Promise<string> => {
            return toggleMint(targetCollectionAddress, false);
        },
        [toggleMint],
    );

    return {
        openMint,
        closeMint,
        isTogglingMint,
        toggleMintError,
        lastToggleTransactionId,
        collectionOwner,
        isCollectionOwner,
        isWalletConnected,
        isResolvingOwner,
    };
}
