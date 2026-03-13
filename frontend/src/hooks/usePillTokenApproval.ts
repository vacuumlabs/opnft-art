import { useCallback, useEffect, useMemo, useState } from 'react';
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

type PillTokenContract = BaseContractProperties & {
    balanceOf(owner: Address): Promise<CallResult<{ amount?: bigint; balance?: bigint; value?: bigint }>>;
    allowance(owner: Address, spender: Address): Promise<
        CallResult<{
            amount?: bigint;
            remaining?: bigint;
            value?: bigint;
        }>
    >;
    increaseAllowance(spender: Address, amount: bigint): Promise<CallResult<Record<string, never>>>;
    approve(spender: Address, amount: bigint): Promise<CallResult<Record<string, never>>>;
};

const PILL_TOKEN_ABI: BitcoinInterfaceAbi = [
    {
        name: 'balanceOf',
        type: BitcoinAbiTypes.Function,
        constant: true,
        payable: false,
        inputs: [{ name: 'owner', type: ABIDataTypes.ADDRESS }],
        outputs: [{ name: 'amount', type: ABIDataTypes.UINT256 }],
    },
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

const PILL_DECIMALS = 8;
const PILL_BASE_UNITS = 10n ** BigInt(PILL_DECIMALS);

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

function getAmountFromProperties(properties: {
    amount?: unknown;
    remaining?: unknown;
    balance?: unknown;
    value?: unknown;
}): bigint | null {
    return (
        toBigInt(properties.amount) ??
        toBigInt(properties.remaining) ??
        toBigInt(properties.balance) ??
        toBigInt(properties.value) ??
        null
    );
}

function isMethodNotFoundError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /method\s+not\s+found|unknown\s+method/i.test(message);
}

function getTransactionIdFromResult(result: unknown): string {
    if (typeof result === 'string' && result.length > 0) {
        return result;
    }

    if (
        typeof result === 'object' &&
        result !== null &&
        'transactionId' in result
    ) {
        const txId = (result as { transactionId?: unknown }).transactionId;
        if (typeof txId === 'string' && txId.length > 0) {
            return txId;
        }
    }

    throw new Error('Transaction submitted but transaction id could not be parsed.');
}

function formatBaseUnits(value: bigint | null, decimals = PILL_DECIMALS): string {
    if (value === null) {
        return '--';
    }

    const sign = value < 0n ? '-' : '';
    const absolute = value < 0n ? -value : value;
    const base = 10n ** BigInt(decimals);
    const whole = absolute / base;
    const fraction = absolute % base;

    if (fraction === 0n) {
        return `${sign}${whole.toString()}`;
    }

    const fractionString = fraction
        .toString()
        .padStart(decimals, '0')
        .replace(/0+$/, '');

    return `${sign}${whole.toString()}.${fractionString}`;
}

function parseBaseUnits(input: string, decimals = PILL_DECIMALS): bigint {
    const normalized = input.trim();

    if (!/^\d+(\.\d+)?$/.test(normalized)) {
        throw new Error('Enter a valid numeric token amount.');
    }

    const [wholePart, fractionPart = ''] = normalized.split('.');

    if (fractionPart.length > decimals) {
        throw new Error(`Use at most ${decimals} decimal places.`);
    }

    const whole = BigInt(wholePart);
    const paddedFraction = fractionPart.padEnd(decimals, '0');
    const fraction = paddedFraction.length > 0 ? BigInt(paddedFraction) : 0n;

    return whole * 10n ** BigInt(decimals) + fraction;
}

async function resolveAddress(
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
        const resolved = await provider.getPublicKeyInfo(value, isContractAddress);

        if (!resolved) {
            throw new Error(`Could not resolve address: ${value}`);
        }

        return resolved;
    }
}

export function usePillTokenApproval() {
    const { provider, network, signer, walletAddress, address } = useWalletConnect();
    const [pillBalance, setPillBalance] = useState<bigint | null>(null);
    const [currentAllowance, setCurrentAllowance] = useState<bigint | null>(null);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isIncreasingAllowance, setIsIncreasingAllowance] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastAllowanceTxId, setLastAllowanceTxId] = useState<string | null>(null);

    const isConnected = provider != null && network != null && address != null;

    const getTokenContract = useCallback((): PillTokenContract => {
        if (!provider || !network || !address) {
            throw new Error('Connect wallet before reading Pill token info.');
        }

        if (!PILL_CONTRACT_ADDRESS) {
            throw new Error('Missing Pill token contract address.');
        }

        return getContract<PillTokenContract>(
            PILL_CONTRACT_ADDRESS,
            PILL_TOKEN_ABI,
            provider,
            network,
            address,
        );
    }, [address, network, provider]);

    const getMarketplaceAddress = useCallback(async (): Promise<Address> => {
        if (!provider) {
            throw new Error('Provider is not available.');
        }

        if (!MARKETPLACE_CONTRACT) {
            throw new Error('Missing marketplace contract address.');
        }

        return resolveAddress(MARKETPLACE_CONTRACT, provider, true);
    }, [provider]);

    const refreshAllowanceAndBalance = useCallback(async () => {
        if (!isConnected) {
            setPillBalance(null);
            setCurrentAllowance(null);
            setError(null);
            return;
        }

        setIsRefreshing(true);
        setError(null);

        try {
            const tokenContract = getTokenContract();
            const marketplaceAddress = await getMarketplaceAddress();

            const [balanceCall, allowanceCall] = await Promise.all([
                tokenContract.balanceOf(address),
                tokenContract.allowance(address, marketplaceAddress),
            ]);

            const nextBalance = getAmountFromProperties(balanceCall.properties);
            const nextAllowance = getAmountFromProperties(allowanceCall.properties);

            if (nextBalance === null) {
                throw new Error('Could not read Pill token balance.');
            }

            if (nextAllowance === null) {
                throw new Error('Could not read Pill token allowance.');
            }

            setPillBalance(nextBalance);
            setCurrentAllowance(nextAllowance);
        } catch (refreshError) {
            const message =
                refreshError instanceof Error
                    ? refreshError.message
                    : 'Failed to read Pill token details.';
            setError(message);
        } finally {
            setIsRefreshing(false);
        }
    }, [address, getMarketplaceAddress, getTokenContract, isConnected]);

    const increaseAllowance = useCallback(
        async (amountInput: string) => {
            if (!provider || !network || !address || !walletAddress) {
                throw new Error('Connect wallet before increasing allowance.');
            }

            const increaseBy = parseBaseUnits(amountInput);
            if (increaseBy <= 0n) {
                throw new Error('Increase amount must be greater than zero.');
            }

            setError(null);
            setIsIncreasingAllowance(true);
            setLastAllowanceTxId(null);

            try {
                const tokenContract = getTokenContract();
                const marketplaceAddress = await getMarketplaceAddress();

                let txId: string;
                try {
                    const increaseCall = await tokenContract.increaseAllowance(
                        marketplaceAddress,
                        increaseBy,
                    );

                    const increaseResult = await increaseCall.sendTransaction({
                        signer: signer ?? null,
                        mldsaSigner: null,
                        refundTo: walletAddress,
                        maximumAllowedSatToSpend: 2_000_000n,
                        network,
                        from: address,
                    });
                    txId = getTransactionIdFromResult(increaseResult);
                } catch (increaseError) {
                    if (!isMethodNotFoundError(increaseError)) {
                        throw increaseError;
                    }

                    const current = currentAllowance ?? 0n;
                    const approveTo = current + increaseBy;
                    const approveCall = await tokenContract.approve(marketplaceAddress, approveTo);

                    const approveResult = await approveCall.sendTransaction({
                        signer: signer ?? null,
                        mldsaSigner: null,
                        refundTo: walletAddress,
                        maximumAllowedSatToSpend: 2_000_000n,
                        network,
                        from: address,
                    });
                    txId = getTransactionIdFromResult(approveResult);
                }

                setLastAllowanceTxId(txId);
                toast.success('Allowance transaction submitted.', {
                    description: txId,
                });
                await refreshAllowanceAndBalance();
                return txId;
            } catch (updateError) {
                const message =
                    updateError instanceof Error
                        ? updateError.message
                        : 'Failed to increase allowance.';
                setError(message);
                toast.error('Failed to increase allowance.', {
                    description: message,
                });
                throw updateError;
            } finally {
                setIsIncreasingAllowance(false);
            }
        },
        [
            address,
            currentAllowance,
            getMarketplaceAddress,
            getTokenContract,
            network,
            refreshAllowanceAndBalance,
            signer,
            walletAddress,
        ],
    );

    useEffect(() => {
        if (!isConnected) {
            return;
        }

        void refreshAllowanceAndBalance();
    }, [isConnected, refreshAllowanceAndBalance]);

    return useMemo(
        () => ({
            pillBalance,
            currentAllowance,
            pillBalanceDisplay: formatBaseUnits(pillBalance),
            currentAllowanceDisplay: formatBaseUnits(currentAllowance),
            isRefreshing,
            isIncreasingAllowance,
            error,
            lastAllowanceTxId,
            increaseAllowance,
            refreshAllowanceAndBalance,
            parsePillAmountToBaseUnits: parseBaseUnits,
            formatPillAmountFromBaseUnits: formatBaseUnits,
            decimals: PILL_DECIMALS,
            baseUnits: PILL_BASE_UNITS,
        }),
        [
            currentAllowance,
            error,
            increaseAllowance,
            isIncreasingAllowance,
            isRefreshing,
            lastAllowanceTxId,
            pillBalance,
            refreshAllowanceAndBalance,
        ],
    );
}
