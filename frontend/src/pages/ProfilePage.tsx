import { useEffect, useState } from 'react';
import NftCard from '@/components/NftCard';
import CollectionCard from '@/components/CollectionCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { convertBech32AddressToHex } from '@/lib/address';
import { truncateAddress } from '@/lib/truncateAddress';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';

import { Link, useParams } from 'react-router-dom';

function isHexAddress(value: string): boolean {
    return /^0x[0-9a-f]+$/i.test(value.trim());
}

// Simple deterministic fallback avatar
function getAvatarUrl(address: string) {
    return `https://picsum.photos/seed/${address}/600/600`;
}

export default function ProfilePage() {
    const { walletAddress = '' } = useParams();
    const { provider, walletAddress: authenticatedUserAddress } = useWalletConnect();

    // Resolve profile address from URL to hex for Convex (indexer stores hex). Keep walletAddress for display/URL.
    const [queryAddress, setQueryAddress] = useState<string | null>(null);
    const [authenticatedUserHex, setAuthenticatedUserHex] = useState<string | null>(null);

    useEffect(() => {
        if (!walletAddress) {
            setQueryAddress(null);
            return;
        }
        const trimmed = walletAddress.trim();
        if (isHexAddress(trimmed)) {
            setQueryAddress(trimmed.toLowerCase());
            return;
        }
        if (!provider) {
            setQueryAddress(null);
            return;
        }
        let cancelled = false;
        convertBech32AddressToHex(provider, walletAddress).then((hex) => {
            if (!cancelled && hex) setQueryAddress(hex);
            else if (!cancelled) setQueryAddress(null);
        });
        return () => {
            cancelled = true;
        };
    }, [walletAddress, provider]);

    useEffect(() => {
        if (!authenticatedUserAddress) {
            setAuthenticatedUserHex(null);
            return;
        }
        if (isHexAddress(authenticatedUserAddress)) {
            setAuthenticatedUserHex(authenticatedUserAddress.trim().toLowerCase());
            return;
        }
        if (!provider) {
            setAuthenticatedUserHex(null);
            return;
        }
        let cancelled = false;
        convertBech32AddressToHex(provider, authenticatedUserAddress).then((hex) => {
            if (!cancelled) setAuthenticatedUserHex(hex ?? null);
        });
        return () => {
            cancelled = true;
        };
    }, [authenticatedUserAddress, provider]);

    const isAccountHolder = !!(queryAddress && authenticatedUserHex && queryAddress === authenticatedUserHex);

    const nfts = useQuery(
        api.nfts.listNftsOwnedByUser,
        queryAddress ? { userAddress: queryAddress } : "skip"
    );

    const createdCollections = useQuery(
        api.nftTransfers.listCollectionsCreatedByUser,
        queryAddress ? { userAddress: queryAddress } : "skip"
    );

    return (
        <div className="h-full bg-background    text-foreground">
            <div className="flex items-end gap-4 mb-4 pt-4 px-4">
                <div className="w-16 h-16 rounded-2xl overflow-hidden border-4 border-background shadow-lg shrink-0 bg-muted">
                    <img
                        src={getAvatarUrl(walletAddress)}
                        alt={`${walletAddress} logo`}
                        className="w-full h-full object-cover"
                    />
                </div>
                <div className="pb-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-xl sm:text-2xl font-bold leading-tight">
                            {truncateAddress(walletAddress)}
                        </h1>
                    </div>
                    {/* Owner */}
                </div>
            </div>
            <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur-sm px-4 py-3 flex justify-between items-center">
                <div className="flex items-center gap-3">
                    <h1 className="text-lg sm:text-xl font-bold leading-tight">Profile</h1>
                </div>

                {isAccountHolder && (
                    <Button asChild>
                        <Link to="/create">+ Create a Collection</Link>
                    </Button>
                )}
            </div>

            <div className="p-4">
                <Tabs defaultValue="owned" className="w-full">
                    <TabsList className="mb-6">
                        <TabsTrigger value="owned" className="flex items-center gap-2">
                            Owned Items
                            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                                {nfts ? nfts.length : 0}
                            </Badge>
                        </TabsTrigger>
                        <TabsTrigger value="created" className="flex items-center gap-2">
                            Created collections
                            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                                {createdCollections ? createdCollections.length : 0}
                            </Badge>
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="owned" className="mt-0">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                            {nfts === undefined ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    Loading...
                                </div>
                            ) : nfts.length === 0 ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    No NFTs found
                                </div>
                            ) : (
                                nfts.map((item) => (
                                    <NftCard 
                                        key={`${item.contractAddress}-${item.tokenId}`}
                                        contractAddress={item.contractAddress}
                                        ownerAddress={item.to}
                                        tokenId={item.tokenId}
                                        collectionName={item.collectionName ?? item.contractAddress}
                                        imageUrl={item.imageUrl ?? item.collectionImageUrl ?? ""}
                                        price={null}
                                    />
                                ))
                            )}
                        </div>
                    </TabsContent>

                    <TabsContent value="created" className="mt-0">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                            {createdCollections === undefined ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    Loading...
                                </div>
                            ) : createdCollections.length === 0 ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    No collections found
                                </div>
                            ) : (
                                createdCollections.map((collection) => (
                                    <CollectionCard 
                                        key={collection._id}
                                        address={collection.address}
                                        name={collection.name ?? ""}
                                        symbol={collection.symbol ?? ""}
                                        icon={collection.icon ?? ""}
                                        description={collection.description ?? ""}
                                    />
                                ))
                            )}
                        </div>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
