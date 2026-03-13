import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useCollectionDetails } from '@/hooks/useCollectionDetails';
import { truncateAddress } from '@/lib/truncateAddress';

type CollectionCreatedDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    collectionAddress: string | null;
};

export function CollectionCreatedDialog({
    open,
    onOpenChange,
    collectionAddress,
}: CollectionCreatedDialogProps) {
    const { collectionDetails, isLoadingCollectionDetails } = useCollectionDetails(
        collectionAddress ?? undefined,
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="border-primary/20 bg-background sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="font-display tracking-wide uppercase">
                        Collection Created
                    </DialogTitle>
                    <DialogDescription>
                        Your collection was deployed successfully. Review metadata from the contract
                        before opening the collection page.
                    </DialogDescription>
                </DialogHeader>

                <div className="rounded-lg border border-primary/20 bg-primary/[0.04] p-4">
                    <div className="flex items-center gap-3">
                        <div className="size-12 overflow-hidden rounded-md border border-primary/20 bg-muted">
                            {collectionDetails?.icon ? (
                                <img
                                    src={collectionDetails.icon}
                                    alt={`${collectionDetails.name} avatar`}
                                    className="h-full w-full object-cover"
                                />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                                    NFT
                                </div>
                            )}
                        </div>

                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">
                                {collectionDetails?.name ?? 'Loading collection name...'}
                            </p>
                            <p className="text-xs uppercase tracking-widest text-muted-foreground">
                                {collectionDetails?.symbol ?? 'Loading symbol...'}
                            </p>
                        </div>
                    </div>

                    <div className="mt-3 space-y-1">
                        <p className="text-[11px] uppercase tracking-widest text-primary/70 font-display">
                            Contract Address
                        </p>
                        <p className="break-all font-mono text-xs text-foreground">
                            {truncateAddress(collectionAddress ?? '')}
                        </p>
                    </div>

                    {isLoadingCollectionDetails && (
                        <p className="mt-2 text-xs text-muted-foreground">
                            Fetching metadata from NFTCollection.metadata()...
                        </p>
                    )}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                    <Button type="button" asChild disabled={!collectionAddress}>
                        <Link to={`/collection/${collectionAddress}`}>View Collection</Link>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
