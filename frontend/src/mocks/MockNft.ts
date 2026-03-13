import type { NftCardProps } from '@/components/NftCard';

const COLLECTIONS = [
    { collectionName: 'Vibe Genesis', contractAddress: '0xABCD1234' },
    { collectionName: 'Neon Fragments', contractAddress: '0xDEADBEEF' },
    { collectionName: 'Pixel Relics', contractAddress: '0xCAFEBABE' },
    { collectionName: 'Astral Beings', contractAddress: '0xF00DCAFE' },
];

const OWNERS = ['bc1palpha12345', 'bc1pbeta23456', 'bc1pgamma34567', 'bc1pdelta45678'];

export const mockNfts = (length: number, ownerAddress?: string): NftCardProps[] =>
    Array.from({ length }, (_, index) => {
        const id = index + 1;
        const collection = COLLECTIONS[index % COLLECTIONS.length] ?? {
            collectionName: 'Vibe Genesis',
            contractAddress: '0xABCD1234',
        };
        const nftOwner = ownerAddress ?? OWNERS[index % OWNERS.length] ?? 'bc1powner00000';
        const hasPrice = Math.random() > 0.3; // ~70% chance of having a price

        return {
            tokenId: id,
            imageUrl: `https://picsum.photos/seed/${collection.contractAddress}-${id}/600/600`,
            collectionName: collection.collectionName,
            contractAddress: collection.contractAddress,
            ownerAddress: nftOwner,
            price: hasPrice ? BigInt(Math.floor(Math.random() * 10000)) : null,
        };
    });

export default mockNfts;
