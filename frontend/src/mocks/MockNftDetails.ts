import type { NftDetails } from '@/types/NftDetails';

export async function mockNftDetails(
    contractAddress: string,
    tokenId: number,
): Promise<NftDetails> {
    await new Promise((resolve) => setTimeout(resolve, 600));

    return {
        tokenId,
        tokenName: `#${tokenId}`,
        contractAddress,
        collectionName: '',
        collectionImageUrl: '',
        ownerAddress: '',
        imageUrl: `https://picsum.photos/seed/${contractAddress}-${tokenId}/600/600`,
        listingId: null,
        listingStatusCode: null,
        listingStatusLabel: null,
        listingPriceSats: null,
        listingPrice: null,
        listingCurrencyAddress: null,
        listingCurrencySymbol: null,
    };
}
