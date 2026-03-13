import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { truncateAddress } from '@/lib/truncateAddress';
import { Link } from 'react-router-dom';

export type CollectionCardProps = {
    address: string;
    name?: string;
    symbol?: string;
    icon?: string;
    description?: string;
};

export default function CollectionCard({
    address,
    name,
    symbol,
    icon,
    description,
}: CollectionCardProps) {
    const [hasImageError, setHasImageError] = useState(false);
    const shouldShowFallback = !icon || hasImageError;
    const shortAddress = truncateAddress(address);

    const fallbackLabel = (() => {
        if (!shouldShowFallback) return '';
        const fromSymbol = (symbol ?? '').trim().toUpperCase();
        if (fromSymbol) {
            return fromSymbol.length > 5 ? fromSymbol.slice(0, 5) : fromSymbol;
        }
        const fromName = (name ?? '?').trim().toUpperCase();
        return fromName ? fromName[0] ?? '?' : '?';
    })();

    return (
        <Card className="group overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:shadow-md hover:shadow-black/20 hover:-translate-y-0.5 p-0">
            <Link to={`/collection/${address}`}>
                <div className="relative w-full h-48 overflow-hidden bg-primary/10">
                    {shouldShowFallback ? (
                        <div
                            className="flex h-full w-full items-center justify-center select-none font-mono font-bold text-muted-foreground"
                            aria-label="Collection symbol"
                        >
                            <span
                                className={
                                    fallbackLabel.length <= 2
                                        ? 'text-6xl'
                                        : fallbackLabel.length <= 4
                                          ? 'text-5xl'
                                          : 'text-4xl'
                                }
                            >
                                {fallbackLabel}
                            </span>
                        </div>
                    ) : (
                        <img
                            src={icon}
                            alt={name ?? 'Collection Icon'}
                            onError={() => setHasImageError(true)}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                    )}
                </div>
            </Link>
            <CardContent className="p-4">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                        <h3 className="truncate text-base font-bold text-foreground">
                            {name || 'Unknown Collection'}
                        </h3>
                        {symbol && (
                            <span className="text-xs font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                                {symbol}
                            </span>
                        )}
                    </div>
                    <p className="text-sm font-mono text-muted-foreground mt-1 hover:underline">
                        <Link to={`/collection/${address}`}>{shortAddress}</Link>
                    </p>
                    {description && (
                        <p className="text-sm text-muted-foreground mt-2 line-clamp-2">
                            {description}
                        </p>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
