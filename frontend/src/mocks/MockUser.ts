import mockNfts from './MockNft';

export const mockUser = (userAddress: string) => {
    return {
        address: userAddress,
        imageUrl: `https://picsum.photos/seed/${userAddress}/600/600`,
        nfts: mockNfts(10, userAddress),
    };
};
