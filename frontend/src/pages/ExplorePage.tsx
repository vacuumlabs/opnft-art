import NftCard from '@/components/NftCard';
import CollectionCard from '@/components/CollectionCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

/** Format listing price from sats string (8 decimals) to display string. */
function formatListingPrice(sats: string): string {
    if (!/^\d+$/.test(sats)) return '0';
    const value = sats.replace(/^0+/, '') || '0';
    const decimals = 8;
    const paddedValue = value.padStart(decimals + 1, '0');
    const wholePart = paddedValue.slice(0, -decimals);
    const fractionalPart = paddedValue.slice(-decimals).replace(/0+$/, '');
    return fractionalPart.length > 0 ? `${wholePart}.${fractionalPart}` : wholePart;
}

export default function ExplorePage() {
    // Fetch all NFTs
    const nfts = useQuery(api.nfts.listAllNfts, { limit: 100 });

    // Fetch active marketplace listings (for "on sale" and price)
    const activeListings = useQuery(api.marketplaceListings.getActiveListings);

    // Map: `${collection}-${tokenId}` -> { priceDisplay }
    const listingByNft = useMemo(() => {
        if (!activeListings) return {};
        const map: Record<string, { priceDisplay: string }> = {};
        for (const listing of activeListings) {
            const key = `${listing.collection}-${listing.tokenId}`;
            map[key] = { priceDisplay: formatListingPrice(listing.price) };
        }
        return map;
    }, [activeListings]);

    // Fetch all collections
    const collections = useQuery(api.myNftContracts.listMyNftContracts);

    // NFTs for sale: from loaded NFTs, only those with an active listing (frontend-only, no backend change)
    const nftsForSale = useMemo(() => {
        if (!nfts || !activeListings) return [];
        return nfts.filter((item) => {
            const key = `${item.contractAddress}-${item.tokenId}`;
            return key in listingByNft;
        });
    }, [nfts, activeListings, listingByNft]);

    return (
        <div className="h-full bg-background text-foreground">
            <Tabs defaultValue="nfts" className="w-full">
                {/* Toolbar */}
                <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur-sm px-4 py-3 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <TabsList>
                            <TabsTrigger value="nfts" className="flex items-center gap-2">
                                Items
                                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                                    {nfts ? nfts.length.toLocaleString() : 0}
                                </Badge>
                            </TabsTrigger>
                            <TabsTrigger value="collections" className="flex items-center gap-2">
                                Collections
                                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                                    {collections ? collections.length.toLocaleString() : 0}
                                </Badge>
                            </TabsTrigger>
                            <TabsTrigger value="forSale" className="flex items-center gap-2">
                                For Sale
                                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                                    {nftsForSale.length.toLocaleString()}
                                </Badge>
                            </TabsTrigger>
                        </TabsList>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                        <Link to="/create">Create collection</Link>
                    </Button>
                </div>

                <div className="p-4">
                    {/* Items Grid */}
                    <TabsContent value="nfts" className="mt-0">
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
                                nfts.map((item) => {
                                    const nftKey = `${item.contractAddress}-${item.tokenId}`;
                                    const listing = listingByNft[nftKey];
                                    return (
                                        <NftCard
                                            key={nftKey}
                                            contractAddress={item.contractAddress}
                                            ownerAddress={item.to}
                                            tokenId={item.tokenId}
                                            collectionName={item.collectionName}
                                            imageUrl={item.imageUrl ?? ''}
                                            price={listing?.priceDisplay ?? null}
                                            isOnSale={!!listing}
                                        />
                                    );
                                })
                            )}
                        </div>
                    </TabsContent>

                    {/* Collections Grid */}
                    <TabsContent value="collections" className="mt-0">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                            {collections === undefined ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    Loading...
                                </div>
                            ) : collections.length === 0 ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    No collections found
                                </div>
                            ) : (
                                collections.map((collection) => (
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

                    {/* For Sale Grid */}
                    <TabsContent value="forSale" className="mt-0">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                            {nfts === undefined || activeListings === undefined ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    Loading...
                                </div>
                            ) : nftsForSale.length === 0 ? (
                                <div className="col-span-full py-10 text-center text-muted-foreground">
                                    No NFTs for sale
                                </div>
                            ) : (
                                nftsForSale.map((item) => {
                                    const nftKey = `${item.contractAddress}-${item.tokenId}`;
                                    const listing = listingByNft[nftKey];
                                    return (
                                        <NftCard
                                            key={nftKey}
                                            contractAddress={item.contractAddress}
                                            ownerAddress={item.to}
                                            tokenId={item.tokenId}
                                            collectionName={item.collectionName}
                                            imageUrl={item.imageUrl ?? ''}
                                            price={listing?.priceDisplay ?? null}
                                            isOnSale={true}
                                        />
                                    );
                                })
                            )}
                        </div>
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}
