import { useCallback, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes } from '@btc-vision/transaction';
import { toSatoshi, type PsbtOutputExtended } from '@btc-vision/bitcoin';
import { toast } from 'sonner';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
    type OPNetEvent,
} from 'opnet';
import { readCollectionMintInfo } from '@/lib/mintInfo';

type OP721Contract = BaseContractProperties & {
    mint(quantity: bigint): Promise<CallResult<{ firstTokenId: bigint }>>;
};

const OP721_MINT_ABI: BitcoinInterfaceAbi = [
    {
        name: 'mint',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [{ name: 'quantity', type: ABIDataTypes.UINT256 }],
        outputs: [{ name: 'firstTokenId', type: ABIDataTypes.UINT256 }],
    },
    {
        name: 'Transfer',
        type: BitcoinAbiTypes.Event,
        values: [
            { name: 'from', type: ABIDataTypes.ADDRESS },
            { name: 'to', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
        ],
    },
    {
        name: 'Transferred',
        type: BitcoinAbiTypes.Event,
        values: [
            { name: 'from', type: ABIDataTypes.ADDRESS },
            { name: 'to', type: ABIDataTypes.ADDRESS },
            { name: 'tokenId', type: ABIDataTypes.UINT256 },
        ],
    },
];

type MintResult = {
    transactionId: string;
    firstTokenId?: string;
};

type MatchedMintEvent = {
    eventName: 'Transfer' | 'Transferred';
    fromAddress: string;
    toAddress: string;
    tokenId: string;
};

export type MintTransferEvent = MatchedMintEvent;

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

function toAddressString(value: unknown): string | undefined {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    if (typeof value === 'object' && value && 'toString' in value) {
        const asString = String(value);
        return asString.length > 0 ? asString : undefined;
    }

    return undefined;
}

function normalizeAddress(value: string): string {
    return value.trim().toLowerCase();
}

function isDeadOrZeroAddress(value: string): boolean {
    const normalized = normalizeAddress(value);
    if (
        normalized === '0x0' ||
        normalized === '0x0000000000000000000000000000000000000000' ||
        normalized === '0x000000000000000000000000000000000000dead'
    ) {
        return true;
    }

    return /^0x0+$/.test(normalized);
}

function getMatchedMintEvent(
    events: OPNetEvent[],
    recipientAddress: string,
): MatchedMintEvent | undefined {
    const recipient = normalizeAddress(recipientAddress);

    for (const event of events) {
        if (event.type !== 'Transfer' && event.type !== 'Transferred') {
            continue;
        }

        const properties = event.properties as Record<string, unknown>;
        const from = toAddressString(properties.from);
        const to = toAddressString(properties.to);

        if (!from || !to) {
            continue;
        }

        if (!isDeadOrZeroAddress(from) || normalizeAddress(to) !== recipient) {
            continue;
        }

        const tokenId = toBigIntString(properties.tokenId);
        if (!tokenId) {
            continue;
        }

        return {
            eventName: event.type,
            fromAddress: from,
            toAddress: to,
            tokenId,
        };
    }

    return undefined;
}

function getEventTokenId(event: OPNetEvent): string | undefined {
    const eventProperties = event.properties as Record<string, unknown>;
    return toBigIntString(eventProperties.tokenId);
}

export function useMintNftFromCollection() {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [isMinting, setIsMinting] = useState(false);
    const [mintError, setMintError] = useState<string | null>(null);
    const [lastMintTransactionId, setLastMintTransactionId] = useState<string | null>(null);
    const [lastMintFirstTokenId, setLastMintFirstTokenId] = useState<string | null>(null);
    const [lastMintTransferEvent, setLastMintTransferEvent] = useState<MintTransferEvent | null>(
        null,
    );

    const waitForMintTransferToWalletEvent = useCallback(
        async (collectionAddress: string, txid: string): Promise<MintTransferEvent | undefined> => {
            if (!provider || !network) {
                throw new Error('Provider not connected.');
            }

            if (!address) {
                throw new Error('Wallet address not available.');
            }

            const resolvedAddress = toAddressString(address);
            if (!resolvedAddress) {
                throw new Error('Wallet address not available.');
            }

            const contract = getContract<OP721Contract>(
                collectionAddress,
                OP721_MINT_ABI,
                provider,
                network,
                address,
            );

            for (let i = 0; i < 100; i += 1) {
                try {
                    const receipt = await provider.getTransactionReceipt(txid);
                    const decodedEvents = contract.decodeEvents(receipt.events);
                    const matchedMintEvent = getMatchedMintEvent(decodedEvents, resolvedAddress);

                    if (matchedMintEvent?.tokenId) {
                        return matchedMintEvent;
                    }

                    // Fallback for contracts that omit from/to fields in decoded logs.
                    const transferEvent = decodedEvents.find(
                        (event) => event.type === 'Transfer' || event.type === 'Transferred',
                    );
                    if (transferEvent) {
                        const fallbackTokenId = getEventTokenId(transferEvent);
                        if (fallbackTokenId) {
                            return {
                                eventName: transferEvent.type,
                                fromAddress: '',
                                toAddress: resolvedAddress,
                                tokenId: fallbackTokenId,
                            };
                        }
                    }
                } catch {
                    // Receipt/event decoding may fail while transaction is still pending.
                }

                await new Promise((resolve) => setTimeout(resolve, 2000));
            }

            return undefined;
        },
        [address, network, provider],
    );

    const mintFromCollection = useCallback(
        async (
            collectionAddress: string,
            quantityInput: bigint | number | string,
        ): Promise<MintResult> => {
            if (isMinting) {
                throw new Error('Mint already in progress.');
            }

            if (!provider || !network || !walletAddress || !address) {
                throw new Error('Connect wallet before minting.');
            }

            if (!collectionAddress) {
                throw new Error('Missing collection contract address.');
            }

            const quantity = BigInt(quantityInput);
            if (quantity <= 0n) {
                throw new Error('Mint quantity must be greater than zero.');
            }

            setIsMinting(true);
            setMintError(null);

            try {
                const mintInfo = await readCollectionMintInfo({
                    collectionAddress,
                    provider,
                    network,
                    from: address,
                });

                if (!mintInfo.mintingOpen) {
                    throw new Error('Mint is closed for this collection.');
                }

                const contract = getContract<OP721Contract>(
                    collectionAddress,
                    OP721_MINT_ABI,
                    provider,
                    network,
                    address,
                );

                const totalMintPriceSats = mintInfo.mintPrice * quantity;
                if (totalMintPriceSats > 0n && !mintInfo.treasury) {
                    throw new Error('Mint treasury address is missing on contract mint info.');
                }

                const extraOutputs: PsbtOutputExtended[] | undefined =
                    totalMintPriceSats > 0n
                        ? [
                              {
                                  address: mintInfo.treasury,
                                  value: toSatoshi(totalMintPriceSats),
                              },
                          ]
                        : undefined;

                const submissionToastId = toast.loading('Submitting mint transaction...', {
                    description:
                        totalMintPriceSats > 0n
                            ? `Treasury payment: ${totalMintPriceSats.toString()} sats`
                            : 'No treasury payment required for this mint.',
                });

                const callResult = await contract.mint(quantity);
                const txParams = {
                    signer: signer ?? null,
                    mldsaSigner: null,
                    refundTo: walletAddress,
                    maximumAllowedSatToSpend: 2_000_000n,
                    network,
                    from: address,
                    ...(extraOutputs ? { extraOutputs } : {}),
                };
                const txReceipt = await callResult.sendTransaction(txParams);

                toast.success('Mint transaction submitted.', {
                    id: submissionToastId,
                    description: `Tx: ${txReceipt.transactionId}`,
                });

                const returnTokenId = toBigIntString(callResult.properties.firstTokenId);
                const mintTransferEvent = await waitForMintTransferToWalletEvent(
                    collectionAddress,
                    txReceipt.transactionId,
                );
                const eventTokenId = mintTransferEvent?.tokenId;
                const firstTokenId = eventTokenId ?? returnTokenId;

                toast.success('Mint successful.', {
                    description: firstTokenId
                        ? `First token ID: ${firstTokenId}`
                        : `Tx: ${txReceipt.transactionId}`,
                });

                setLastMintTransactionId(txReceipt.transactionId);
                setLastMintFirstTokenId(firstTokenId ?? null);
                setLastMintTransferEvent(mintTransferEvent ?? null);

                return firstTokenId
                    ? {
                          transactionId: txReceipt.transactionId,
                          firstTokenId,
                      }
                    : {
                          transactionId: txReceipt.transactionId,
                      };
            } catch (error) {
                console.error(error);
                const message = error instanceof Error ? error.message : 'Mint failed.';
                setMintError(message);
                toast.error('Mint failed.', {
                    description: message,
                });
                throw error;
            } finally {
                setIsMinting(false);
            }
        },
        [
            address,
            isMinting,
            network,
            provider,
            signer,
            waitForMintTransferToWalletEvent,
            walletAddress,
        ],
    );

    return {
        isMinting,
        mintFromCollection,
        mintError,
        lastMintTransactionId,
        lastMintFirstTokenId,
        lastMintTransferEvent,
    };
}
