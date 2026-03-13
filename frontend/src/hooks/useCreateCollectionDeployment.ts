import { useCallback, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes, type Address } from '@btc-vision/transaction';
import { toast } from 'sonner';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
    type OPNetEvent,
} from 'opnet';

type CollectionFactoryContract = BaseContractProperties & {
    createCollection(
        name: string,
        symbol: string,
        baseURI: string,
        maxSupply: bigint,
        mintPrice: bigint,
        maxPerWallet: bigint,
        treasury: string,
    ): Promise<CallResult<{ collectionAddress: Address }>>;
};

const COLLECTION_FACTORY_ABI: BitcoinInterfaceAbi = [
    {
        name: 'createCollection',
        type: BitcoinAbiTypes.Function,
        constant: false,
        payable: false,
        inputs: [
            { name: 'name', type: ABIDataTypes.STRING },
            { name: 'symbol', type: ABIDataTypes.STRING },
            { name: 'baseURI', type: ABIDataTypes.STRING },
            { name: 'maxSupply', type: ABIDataTypes.UINT256 },
            { name: 'mintPrice', type: ABIDataTypes.UINT256 },
            { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
            { name: 'treasury', type: ABIDataTypes.STRING },
        ],
        outputs: [{ name: 'collectionAddress', type: ABIDataTypes.ADDRESS }],
    },
    {
        name: 'CollectionCreated',
        type: BitcoinAbiTypes.Event,
        values: [
            { name: 'creator', type: ABIDataTypes.ADDRESS },
            { name: 'collection', type: ABIDataTypes.ADDRESS },
        ],
    },
];

type DeployCollectionInput = {
    name: string;
    symbol: string;
    baseURI: string;
    maxSupply: string;
    mintPrice: string;
    maxPerWallet: string;
    treasury: string;
};

type DeployCollectionResult = {
    transactionId: string;
    collectionAddress?: string;
};

function toAddressString(value: unknown): string | undefined {
    if (!value) {
        return undefined;
    }

    if (typeof value === 'string') {
        return value;
    }

    if (typeof value === 'object' && 'toString' in value) {
        const asString = String(value);
        return asString.length > 0 ? asString : undefined;
    }

    return undefined;
}

function getEventCollectionAddress(event: OPNetEvent): string | undefined {
    const eventProperties = event.properties as Record<string, unknown>;
    return toAddressString(eventProperties.collection);
}

export function useCreateCollectionDeployment(factoryAddress: string) {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [isDeploying, setIsDeploying] = useState(false);
    const [lastDeployedCollectionAddress, setLastDeployedCollectionAddress] = useState<
        string | null
    >(null);

    const waitForCollectionCreated = useCallback(
        async (txid: string, fallbackAddress?: string): Promise<string | undefined> => {
            if (!provider || !network) {
                throw new Error('Provider not connected.');
            }

            const contract = getContract<CollectionFactoryContract>(
                factoryAddress,
                COLLECTION_FACTORY_ABI,
                provider,
                network,
                address ?? undefined,
            );

            for (let i = 0; i < 100; i += 1) {
                try {
                    const receipt = await provider.getTransactionReceipt(txid);
                    const decodedEvents = contract.decodeEvents(receipt.events);
                    const deploymentEvent = decodedEvents.find(
                        (event) => event.type === 'CollectionCreated',
                    );

                    if (deploymentEvent) {
                        return getEventCollectionAddress(deploymentEvent);
                    }

                    // If receipt exists but event shape differs from ABI, use simulation return value.
                    if (fallbackAddress) {
                        return fallbackAddress;
                    }
                } catch {
                    // The receipt may not be available yet; keep polling.
                }

                await new Promise((resolve) => setTimeout(resolve, 2000));
            }

            throw new Error('Timed out waiting for CollectionCreated event.');
        },
        [address, factoryAddress, network, provider],
    );

    const deployCollection = useCallback(
        async (input: DeployCollectionInput): Promise<DeployCollectionResult> => {
            if (isDeploying) {
                throw new Error('Deployment already in progress.');
            }

            if (!provider || !network || !walletAddress || !address) {
                throw new Error('Connect wallet before deploying.');
            }

            if (!factoryAddress) {
                throw new Error('Missing collection factory address.');
            }

            setIsDeploying(true);

            try {
                const contract = getContract<CollectionFactoryContract>(
                    factoryAddress,
                    COLLECTION_FACTORY_ABI,
                    provider,
                    network,
                    address,
                );

                let callResult: CallResult<{ collectionAddress: Address }>;
                try {
                    callResult = await contract.createCollection(
                        input.name,
                        input.symbol,
                        input.baseURI,
                        BigInt(input.maxSupply || '0'),
                        BigInt(input.mintPrice || '0'),
                        BigInt(input.maxPerWallet || '0'),
                        input.treasury,
                    );

                    toast.success('Create collection simulation succeeded.', {
                        description: 'Transaction submitted: No (submitting now).',
                    });
                } catch (error) {
                    const message =
                        error instanceof Error ? error.message : 'Simulation failed unexpectedly.';

                    toast.error('Create collection simulation failed.', {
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

                    toast.error('Create collection transaction submission failed.', {
                        description: `Transaction submitted: No. ${message}`,
                    });

                    throw error;
                }

                toast.success('Create collection transaction submitted.', {
                    description: `Transaction submitted: Yes. TxID: ${txReceipt.transactionId}`,
                });

                const returnAddress = toAddressString(callResult.properties.collectionAddress);
                const eventAddress = await waitForCollectionCreated(
                    txReceipt.transactionId,
                    returnAddress,
                );
                const deployedAddress = eventAddress ?? returnAddress;

                setLastDeployedCollectionAddress(deployedAddress ?? null);

                return deployedAddress
                    ? {
                          transactionId: txReceipt.transactionId,
                          collectionAddress: deployedAddress,
                      }
                    : {
                          transactionId: txReceipt.transactionId,
                      };
            } finally {
                setIsDeploying(false);
            }
        },
        [
            address,
            factoryAddress,
            isDeploying,
            network,
            provider,
            signer,
            waitForCollectionCreated,
            walletAddress,
        ],
    );

    return {
        isDeploying,
        deployCollection,
        lastDeployedCollectionAddress,
    };
}
