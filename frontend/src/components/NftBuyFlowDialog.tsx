import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useBuyToken } from '@/hooks/useBuyToken';
import { truncateAddress } from '@/lib/truncateAddress';

type NftBuyFlowDialogProps = {
    collectionAddress: string;
    tokenId: string;
    listingPricePill: string | null;
    isListingActive: boolean;
    onBuyComplete?: (txId: string) => void;
    isTxPendingConfirmation?: boolean;
};

type EventDetailItemProps = {
    label: string;
    value: string;
    truncate?: boolean;
};

function EventDetailItem({ label, value, truncate = false }: EventDetailItemProps) {
    return (
        <div className="flex items-center justify-between gap-4 text-xs">
            <span className="font-medium uppercase tracking-wide text-muted-foreground">
                {label}
            </span>
            <span className="font-mono text-foreground">
                {truncate ? truncateAddress(value) : value}
            </span>
        </div>
    );
}

export function NftBuyFlowDialog({
    collectionAddress,
    tokenId,
    listingPricePill,
    isListingActive,
    onBuyComplete,
    isTxPendingConfirmation = false,
}: NftBuyFlowDialogProps) {
    const [open, setOpen] = useState(false);
    const {
        hasTokenContext,
        resolvedListingId,
        buyToken,
        isBuyingToken,
        buyTokenError,
        lastBuyTokenTxId,
        lastListingSoldEvent,
    } = useBuyToken(collectionAddress, tokenId);

    useEffect(() => {
        if (lastBuyTokenTxId && onBuyComplete) onBuyComplete(lastBuyTokenTxId);
    }, [lastBuyTokenTxId, onBuyComplete]);

    async function handleBuy() {
        try {
            await buyToken();
        } catch {
            // Error state is handled in hook.
        }
    }

    return (
        <>
            <Button
                variant={isTxPendingConfirmation ? 'secondary' : 'default'}
                className="flex-1 h-11 text-sm w-full"
                onClick={() => setOpen(true)}
                disabled={
                    isTxPendingConfirmation || !hasTokenContext || !isListingActive
                }
            >
                {isTxPendingConfirmation ? 'Verifying...' : 'Buy now'}
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Buy NFT</DialogTitle>
                        <DialogDescription>Confirm and submit the buy transaction.</DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
                            <p className="text-xs uppercase tracking-wide text-muted-foreground">
                                Listing Price
                            </p>
                            {listingPricePill && (
                                <p className="text-xs text-muted-foreground">
                                    {listingPricePill} PILL
                                </p>
                            )}
                            {resolvedListingId && (
                                <p className="text-xs text-muted-foreground">
                                    Listing ID: {resolvedListingId}
                                </p>
                            )}
                        </div>

                        {lastBuyTokenTxId && (
                            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-700">
                                Buy tx submitted: {truncateAddress(lastBuyTokenTxId)}
                            </div>
                        )}

                        {lastListingSoldEvent && (
                            <div className="space-y-2 rounded-md border border-sky-500/30 bg-sky-500/5 p-3">
                                <p className="text-sm font-semibold text-sky-700">
                                    ListingSold event received
                                </p>
                                <EventDetailItem
                                    label="Listing"
                                    value={lastListingSoldEvent.listingId}
                                />
                                <EventDetailItem
                                    label="Seller"
                                    value={lastListingSoldEvent.seller}
                                    truncate
                                />
                                <EventDetailItem
                                    label="Buyer"
                                    value={lastListingSoldEvent.buyer}
                                    truncate
                                />
                                <EventDetailItem
                                    label="Collection"
                                    value={lastListingSoldEvent.collection}
                                    truncate
                                />
                                <EventDetailItem
                                    label="Token ID"
                                    value={lastListingSoldEvent.tokenId}
                                />
                                <EventDetailItem
                                    label="Price"
                                    value={`${lastListingSoldEvent.price} base units`}
                                />
                                <EventDetailItem
                                    label="Currency"
                                    value={lastListingSoldEvent.currency}
                                    truncate
                                />
                            </div>
                        )}

                        {buyTokenError && (
                            <p className="text-sm text-destructive">{buyTokenError}</p>
                        )}

                        {!hasTokenContext && (
                            <p className="text-xs text-muted-foreground">
                                Missing collection or token details for this NFT.
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setOpen(false)}
                            disabled={isBuyingToken}
                        >
                            Close
                        </Button>

                        <Button
                            onClick={handleBuy}
                            disabled={isBuyingToken || !hasTokenContext || !isListingActive}
                        >
                            {isBuyingToken ? 'Buying...' : 'Buy now'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
