export type NftDetails = {
    tokenId: number;
    tokenName: string;
    contractAddress: string;
    collectionName: string;
    collectionImageUrl: string;
    ownerAddress: string;
    imageUrl: string;
    listingId: string | null;
    listingStatusCode: number | null;
    listingStatusLabel: 'active' | 'cancelled' | 'sold' | null;
    listingPriceSats: string | null;
    listingPrice: string | null;
    listingCurrencyAddress: string | null;
    listingCurrencySymbol: string | null;
};
