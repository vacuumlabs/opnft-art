import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { truncateAddress } from '@/lib/truncateAddress';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

type NftMintedDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    contractAddress: string;
    collectionName?: string;
    tokenId: string;
    mintedFromAddress?: string | null;
    mintedToAddress?: string | null;
};

export function NftMintedDialog({
    open,
    onOpenChange,
    contractAddress,
    collectionName,
    tokenId,
    mintedFromAddress,
    mintedToAddress,
}: NftMintedDialogProps) {
    const nftPath = `/nfts/${contractAddress}/${tokenId}`;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="border-primary/20 bg-background sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="font-display tracking-wide uppercase">
                        NFT Minted
                    </DialogTitle>
                    <DialogDescription>
                        That NFT was minted successfully. You can open its detail page now.
                    </DialogDescription>
                </DialogHeader>

                <div className="rounded-lg border border-primary/20 bg-primary/[0.04] p-4">
                    <p className="text-sm text-foreground">
                        Collection:{' '}
                        <span className="font-mono text-primary">
                            {collectionName ?? 'Unknown collection'}
                        </span>
                    </p>
                    <p className="text-sm text-foreground">
                        Token ID:{' '}
                        <span className="font-mono text-primary">#{tokenId}</span>
                    </p>
                    <p className="mt-2 text-sm text-foreground">
                        Collection Address:{' '}
                        <span className="font-mono text-muted-foreground">{contractAddress}</span>
                    </p>
                    {mintedFromAddress && (
                        <p className="mt-2 text-sm text-foreground">
                            Transfer From:{' '}
                            <span className="font-mono text-muted-foreground">
                                {truncateAddress(mintedFromAddress)}
                            </span>
                        </p>
                    )}
                    {mintedToAddress && (
                        <p className="mt-1 text-sm text-foreground">
                            Transfer To:{' '}
                            <span className="font-mono text-muted-foreground">
                                {truncateAddress(mintedToAddress)}
                            </span>
                        </p>
                    )}
                    <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
                        {nftPath}
                    </p>
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                    <Button type="button" asChild>
                        <Link to={nftPath}>View NFT</Link>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
