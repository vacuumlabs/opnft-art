import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { ABIDataTypes, Address } from '@btc-vision/transaction';
import {
    BitcoinAbiTypes,
    getContract,
    type BaseContractProperties,
    type BitcoinInterfaceAbi,
    type CallResult,
} from 'opnet';
import { toast } from 'sonner';
import { MARKETPLACE_CONTRACT } from '@/lib/contracts';
import { truncateAddress } from '@/lib/truncateAddress';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

type OP721ApprovalContract = BaseContractProperties & {
    isApprovedForAll(owner: Address, operator: Address): Promise<CallResult<{ approved: boolean }>>;
    setApprovalForAll(
        operator: Address,
        approved: boolean,
    ): Promise<CallResult<Record<string, never>>>;
};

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
        outputs: [],
    },
];

type ApprovalState = 'idle' | 'checking' | 'approved' | 'not-approved';

type MarketplaceApprovalButtonProps = {
    collectionAddress?: string;
};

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

export function MarketplaceApprovalButton({ collectionAddress }: MarketplaceApprovalButtonProps) {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [approvalState, setApprovalState] = useState<ApprovalState>('idle');
    const [isApproving, setIsApproving] = useState(false);
    const [approvalError, setApprovalError] = useState<string | null>(null);
    const [lastApprovalTxId, setLastApprovalTxId] = useState<string | null>(null);

    const canQuery = Boolean(
        provider && network && address && collectionAddress && MARKETPLACE_CONTRACT,
    );

    const readApproval = useCallback(async () => {
        if (!provider || !network || !address || !collectionAddress) {
            setApprovalState('idle');
            return;
        }

        if (!MARKETPLACE_CONTRACT) {
            setApprovalError('Missing marketplace contract address.');
            setApprovalState('idle');
            return;
        }

        setApprovalError(null);
        setApprovalState('checking');

        try {
            const marketplaceAddress = await resolveContractCallAddress(
                MARKETPLACE_CONTRACT,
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

            const approvalCall = await nftContract.isApprovedForAll(address, marketplaceAddress);
            const approved = toBoolean(approvalCall.properties.approved);
            setApprovalState(approved ? 'approved' : 'not-approved');
        } catch (error) {
            const message =
                error instanceof Error ? error.message : 'Failed to check marketplace approval.';
            setApprovalError(message);
            setApprovalState('idle');
        }
    }, [address, collectionAddress, network, provider]);

    useEffect(() => {
        void readApproval();
    }, [readApproval]);

    async function handleApproveMarketplace() {
        if (!provider || !network || !address || !walletAddress || !collectionAddress) {
            setApprovalError('Connect wallet before approving marketplace access.');
            return;
        }

        if (!MARKETPLACE_CONTRACT) {
            setApprovalError('Missing marketplace contract address.');
            return;
        }

        setApprovalError(null);
        setLastApprovalTxId(null);
        setIsApproving(true);
        const submissionToastId = toast.loading('Submitting marketplace approval transaction...');

        try {
            const marketplaceAddress = await resolveContractCallAddress(
                MARKETPLACE_CONTRACT,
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

            const approvalCall = await nftContract.setApprovalForAll(marketplaceAddress, true);
            const txReceipt = await approvalCall.sendTransaction({
                signer: signer ?? null,
                mldsaSigner: null,
                refundTo: walletAddress,
                maximumAllowedSatToSpend: 2_000_000n,
                network,
                from: address,
            });

            setLastApprovalTxId(txReceipt.transactionId);
            setApprovalState('approved');

            toast.success('Marketplace approved for this collection.', {
                id: submissionToastId,
                description: `Tx: ${txReceipt.transactionId}`,
            });
        } catch (error) {
            const message =
                error instanceof Error ? error.message : 'Failed to approve marketplace access.';
            setApprovalError(message);
            toast.error('Marketplace approval failed.', {
                id: submissionToastId,
                description: message,
            });
        } finally {
            setIsApproving(false);
            await readApproval();
        }
    }

    const statusText = useMemo(() => {
        if (approvalState === 'checking') {
            return 'Checking approval...';
        }

        if (approvalState === 'approved') {
            return 'Marketplace approved';
        }

        if (approvalState === 'not-approved') {
            return 'Marketplace not approved';
        }

        return 'Approval status unavailable';
    }, [approvalState]);

    return (
        <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className="text-[11px] text-muted-foreground font-normal">
                {statusText}
            </Badge>

            <Button
                type="button"
                size="sm"
                variant={approvalState === 'approved' ? 'secondary' : 'default'}
                onClick={handleApproveMarketplace}
                disabled={
                    !canQuery ||
                    isApproving ||
                    approvalState === 'checking' ||
                    approvalState === 'approved'
                }
            >
                {approvalState === 'approved'
                    ? 'Approved'
                    : isApproving
                      ? 'Approving...'
                      : 'Approve Marketplace'}
            </Button>

            {MARKETPLACE_CONTRACT && (
                <Badge
                    variant="secondary"
                    className="text-[11px] text-muted-foreground font-normal"
                >
                    {truncateAddress(MARKETPLACE_CONTRACT)}
                </Badge>
            )}

            {(approvalError || lastApprovalTxId) && (
                <div className="basis-full text-xs mt-1">
                    {approvalError && <p className="text-destructive">{approvalError}</p>}
                </div>
            )}
        </div>
    );
}
