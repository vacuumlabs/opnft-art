import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { truncateAddress } from '@/lib/truncateAddress';
import { Link } from 'react-router-dom';

export type NftCardProps = {
    contractAddress: string;
    ownerAddress: string;
    tokenId: string | number;
    collectionName: string;
    imageUrl: string;
    price: string | bigint | null;
    isOnSale?: boolean;
};

export default function NftCard({
    contractAddress,
    ownerAddress,
    tokenId,
    collectionName,
    imageUrl,
    price,
    isOnSale = false,
}: NftCardProps) {
    const [hasImageError, setHasImageError] = useState(false);

    useEffect(() => {
        setHasImageError(false);
    }, [imageUrl]);

    const shouldShowFallback = !imageUrl || hasImageError;
    const shortContractAddress = truncateAddress(contractAddress);
    const shortOwnerAddress = truncateAddress(ownerAddress);

    return (
        <Card className="group overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:shadow-md hover:shadow-black/20 hover:-translate-y-0.5 p-0">
            {/* Fixed-size image container */}

            <Link to={`/nfts/${contractAddress}/${tokenId}`}>
                <div className="relative w-full h-48 overflow-hidden bg-muted">
                    {isOnSale && (
                        <Badge
                            variant="default"
                            className="absolute right-2 top-2 z-10 text-[10px] px-2 py-0.5 font-semibold"
                        >
                            For sale
                        </Badge>
                    )}
                    {shouldShowFallback ? (
                        <div className="flex h-full w-full flex-col items-center justify-center text-muted-foreground">
                            <ImageOff className="h-10 w-10" />
                            <span className="mt-2 text-xs">Image unavailable</span>
                        </div>
                    ) : (
                        <img
                            src={imageUrl}
                            alt={`${collectionName} #${tokenId}`}
                            onError={() => setHasImageError(true)}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                    )}
                </div>
            </Link>
            {/* Card content */}
            <CardContent className="p-3 space-y-2">
                {/* Collection name + token */}
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-muted-foreground">
                            {collectionName}
                        </p>
                        <h3 className="truncate text-sm font-semibold text-foreground">
                            #{tokenId}
                        </h3>
                    </div>
                    <Badge
                        variant="secondary"
                        className="shrink-0 text-[10px] px-1.5 py-0 font-mono"
                    >
                        <Link to={`/collection/${contractAddress}`}>{shortContractAddress}</Link>
                    </Badge>
                </div>

                {/* Divider */}
                <div className="h-px bg-border" />

                {/* Price row + Buy button */}
                <div className="flex items-end justify-between gap-2">
                    <div>
                        <p className="text-[10px] text-muted-foreground">Price</p>
                        <p className="text-sm font-bold text-foreground">
                            {price != null ? `${price} PILL` : '-'}
                        </p>
                    </div>
                    <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">Owner</p>
                        <Link
                            to={`/profile/${ownerAddress}`}
                            className="text-[11px] font-mono text-foreground hover:underline"
                        >
                            {shortOwnerAddress}
                        </Link>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
