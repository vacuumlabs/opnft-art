import type { AbstractRpcProvider } from 'opnet';

function normalizeAddress(value: string): string {
    return value.trim().toLowerCase();
}

function isHexAddress(value: string): boolean {
    return /^0x[0-9a-f]+$/i.test(value);
}

/**
 * Converts a bech32/OPNet address to hex using provider public key lookup.
 * Returns normalized hex when conversion succeeds.
 */
export async function convertBech32AddressToHex(
    provider: AbstractRpcProvider | null | undefined,
    address: string | null | undefined,
    isContract = false,
): Promise<string | undefined> {
    if (!address) {
        return undefined;
    }

    const normalizedInput = normalizeAddress(address);
    if (!normalizedInput) {
        return undefined;
    }

    if (isHexAddress(normalizedInput)) {
        return normalizedInput;
    }

    if (!provider) {
        return undefined;
    }

    try {
        const addressInfo = await provider.getPublicKeyInfo(normalizedInput, isContract);
        const hexAddress = addressInfo?.toHex();

        return hexAddress ? normalizeAddress(hexAddress) : undefined;
    } catch {
        return undefined;
    }
}
