import mockNfts from './MockNft';

export const mockNftCollection = {
    name: 'Celestial Fragments',
    logo: 'https://picsum.photos/seed/nft-logo/200/200',
    banner: 'https://picsum.photos/seed/nft-banner/1400/400',
    owner: '0x4f3a...9c2b',
    ownerAvatar: 'https://picsum.photos/seed/owner/100/100',
    description:
        'A generative collection of 10,000 cosmic artifacts, each unique fragment pulled from the edges of the observable universe.',
    floorPrice: '0.42 ETH',
    totalVolume: '1,840 ETH',
    verified: true,

    nfts: mockNfts(20),
};
