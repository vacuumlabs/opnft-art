import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ImageOff, Globe, Copy, Share2, CheckCheck } from 'lucide-react';
import { NftSellListingDialog } from '@/components/NftSellListingDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { NftBuyFlowDialog } from '@/components/NftBuyFlowDialog';
import { useCancelListing } from '@/hooks/useCancelListing';
import { useNftDetail } from '@/hooks/useNftDetail';
import { truncateAddress } from '@/lib/truncateAddress';

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 120000;

// ─── Main page ────────────────────────────────────────────────────────────────

export default function NftDetailPage() {
    const { contractAddress = '', tokenId = '0' } = useParams<{
        contractAddress: string;
        tokenId: string;
    }>();

    const { provider } = useWalletConnect();
    const convexData = useQuery(api.nfts.getCollectionAndOwnerForToken, {
        contractAddress,
        tokenId,
    });

    const [lastWalletActionTxId, setLastWalletActionTxId] = useState<string | null>(null);

    // When we have a tx id, poll for confirmation then trigger a second refetch so RPC has new state
    useEffect(() => {
        if (!lastWalletActionTxId || lastWalletActionTxId.endsWith('-confirmed') || !provider)
            return;
        const txId = lastWalletActionTxId.replace(/-confirmed$/, '');

        let cancelled = false;
        const deadline = Date.now() + POLL_TIMEOUT_MS;

        const poll = async () => {
            while (!cancelled && Date.now() < deadline) {
                try {
                    const receipt = await provider.getTransactionReceipt(txId);
                    if (receipt && !cancelled) {
                        setLastWalletActionTxId(`${txId}-confirmed`);
                        return;
                    }
                } catch {
                    // Receipt not ready or RPC error
                }
                await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
            }
        };
        void poll();
        return () => {
            cancelled = true;
        };
    }, [lastWalletActionTxId, provider]);

    const {
        nftDetails: baseNft,
        loading: nftLoading,
        isNftOwner,
        error,
    } = useNftDetail(contractAddress, tokenId, lastWalletActionTxId);

    const { cancelListing, isCancelling, cancelError, lastCancelTxId } = useCancelListing(
        baseNft?.listingId ?? null,
    );

    useEffect(() => {
        if (lastCancelTxId) setLastWalletActionTxId(lastCancelTxId);
    }, [lastCancelTxId]);

    const nft = baseNft
        ? {
              ...baseNft,
              collectionName: convexData?.collectionName ?? baseNft.collectionName,
              collectionImageUrl: convexData?.collectionImageUrl ?? baseNft.collectionImageUrl,
              ownerAddress: convexData?.ownerAddress ?? baseNft.ownerAddress,
              imageUrl: convexData?.imageUrl ?? baseNft.imageUrl,
          }
        : null;

    const loading = nftLoading || convexData === undefined;

    const [imageError, setImageError] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        setImageError(false);
    }, [nft?.imageUrl]);

    function copyAddress() {
        navigator.clipboard.writeText(contractAddress);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }

    const shortAddr = contractAddress
        ? `${contractAddress.slice(0, 6)}...${contractAddress.slice(-4)}`
        : '';
    const isListingActive = nft?.listingStatusCode === 0;
    const isTxPendingConfirmation = Boolean(
        lastWalletActionTxId && !lastWalletActionTxId.endsWith('-confirmed'),
    );

    if (loading) return <NftDetailSkeleton />;
    if (!nft)
        return (
            <div className="flex h-screen items-center justify-center text-muted-foreground">
                {error ?? 'NFT not found.'}
            </div>
        );

    return (
        <div className="h-full bg-background    text-foreground">
            <div className="mx-auto max-w-6xl px-4 py-8">
                <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
                    {/* ── Left: Image ───────────────────────────────────────────────── */}
                    <div className="w-full lg:w-[480px] lg:shrink-0">
                        <div className="overflow-hidden rounded-2xl border border-border bg-muted aspect-square w-full">
                            {!nft.imageUrl || imageError ? (
                                <div className="flex h-full w-full flex-col items-center justify-center text-muted-foreground">
                                    <ImageOff className="h-16 w-16" />
                                    <span className="mt-3 text-sm">Image unavailable</span>
                                </div>
                            ) : (
                                <img
                                    src={nft.imageUrl}
                                    alt={nft.tokenName}
                                    onError={() => setImageError(true)}
                                    className="h-full w-full object-cover"
                                />
                            )}
                        </div>

                        {/* Contract info below image */}
                        <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
                            <div>
                                <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                                    Contract
                                </p>
                                <p className="font-mono text-sm text-foreground">{shortAddr}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    onClick={copyAddress}
                                    aria-label="Copy address"
                                >
                                    {copied ? (
                                        <CheckCheck className="h-4 w-4 text-green-500" />
                                    ) : (
                                        <Copy className="h-4 w-4 text-muted-foreground" />
                                    )}
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label="Share"
                                >
                                    <Share2 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                            </div>
                        </div>
                    </div>

                    {/* ── Right: Details ────────────────────────────────────────────── */}
                    <div className="flex flex-1 flex-col gap-6 min-w-0">
                        {/* Header */}
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                {/* Collection row */}
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="h-6 w-6 rounded-full bg-muted border border-border overflow-hidden shrink-0">
                                        {nft.collectionImageUrl ? (
                                            <img
                                                src={nft.collectionImageUrl}
                                                alt=""
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <div className="h-full w-full bg-primary/20" />
                                        )}
                                    </div>
                                    <Link
                                        to={`/collection/${nft.contractAddress}`}
                                        className="text-sm font-semibold text-primary hover:underline cursor-pointer truncate"
                                    >
                                        {nft.collectionName}
                                    </Link>
                                    <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                </div>

                                {/* Token name */}
                                <h2 className="text-3xl font-bold tracking-tight text-foreground">
                                    {nft.tokenName}
                                </h2>

                                {/* Owner */}
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Owned by{' '}
                                    <Link
                                        to={`/profile/${nft.ownerAddress}`}
                                        className="text-primary font-medium cursor-pointer hover:underline"
                                    >
                                        {truncateAddress(nft.ownerAddress)}
                                    </Link>
                                </p>
                            </div>
                        </div>

                        {/* Badges */}
                        <div className="flex flex-wrap gap-2">
                            <Badge variant="outline" className="text-xs font-mono">
                                {nft.tokenName ?? `TOKEN #${tokenId}`}
                            </Badge>
                        </div>

                        <Separator />

                        {/* Buy panel */}
                        <Card className="border-border bg-card">
                            <CardContent className="p-5 space-y-4">
                                {nft.listingStatusLabel && (
                                    <div className="flex items-center justify-between">
                                        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                                            Listing status
                                        </p>
                                        <Badge variant={isListingActive ? 'default' : 'outline'}>
                                            {nft.listingStatusLabel}
                                        </Badge>
                                    </div>
                                )}

                                {nft.listingPrice && (
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
                                            Price
                                        </p>
                                        <div className="flex items-baseline gap-3 flex-wrap">
                                            <span className="text-4xl font-bold tracking-tight text-foreground">
                                                {nft.listingPrice} PILL
                                            </span>
                                        </div>

                                        {nft.listingCurrencyAddress && (
                                            <p className="mt-1 text-xs text-muted-foreground break-all">
                                                Currency:{' '}
                                                {truncateAddress(nft.listingCurrencyAddress)} (PILL)
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* If there's a listing that exist*/}
                                {isNftOwner && nft.listingPrice && isListingActive && (
                                    <div className="space-y-2">
                                        <Button
                                            variant={
                                                isTxPendingConfirmation ? 'secondary' : 'destructive'
                                            }
                                            className="w-full"
                                            onClick={async () => {
                                                try {
                                                    await cancelListing();
                                                } catch {
                                                    // Error state is handled in hook (cancelError).
                                                }
                                            }}
                                            disabled={
                                                isCancelling ||
                                                isTxPendingConfirmation ||
                                                !nft.listingId
                                            }
                                        >
                                            {isTxPendingConfirmation
                                                ? 'Verifying...'
                                                : isCancelling
                                                  ? 'Cancelling...'
                                                  : 'Cancel Listing'}
                                        </Button>
                                        {cancelError && (
                                            <p className="text-sm text-destructive">
                                                {cancelError}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {isNftOwner ? (
                                    <NftSellListingDialog
                                        collectionAddress={nft.contractAddress}
                                        tokenId={nft.tokenId}
                                        onListingCreated={setLastWalletActionTxId}
                                        isTxPendingConfirmation={isTxPendingConfirmation}
                                    />
                                ) : (
                                    <div className="space-y-2">
                                        <NftBuyFlowDialog
                                            collectionAddress={nft.contractAddress}
                                            tokenId={nft.tokenId.toString()}
                                            listingPricePill={nft.listingPrice}
                                            isListingActive={isListingActive}
                                            onBuyComplete={setLastWalletActionTxId}
                                            isTxPendingConfirmation={isTxPendingConfirmation}
                                        />
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function NftDetailSkeleton() {
    return (
        <div className="h-full bg-background    p-8">
            <div className="mx-auto max-w-6xl flex flex-col gap-10 lg:flex-row">
                <Skeleton className="w-full lg:w-[480px] aspect-square rounded-2xl" />
                <div className="flex flex-1 flex-col gap-4">
                    <Skeleton className="h-6 w-40" />
                    <Skeleton className="h-10 w-56" />
                    <Skeleton className="h-4 w-32" />
                    <div className="grid grid-cols-4 gap-2 mt-2">
                        {[...Array(4)].map((_, i) => (
                            <Skeleton key={i} className="h-16 rounded-lg" />
                        ))}
                    </div>
                    <Skeleton className="h-40 rounded-xl mt-2" />
                    <Skeleton className="h-48 rounded-xl" />
                </div>
            </div>
        </div>
    );
}
