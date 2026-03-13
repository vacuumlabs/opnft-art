import NftCard from '@/components/NftCard';
import { NftMintedDialog } from '@/components/NftMintedDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMintNftFromCollection } from '@/hooks/useMintNftFromCollection';
import { useToggleMintingForCollection } from '@/hooks/useToggleMintingForCollection';
import { useCollectionDetails } from '@/hooks/useCollectionDetails';
import { MarketplaceApprovalButton } from '@/components/MarketplaceApprovalButton';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { truncateAddress } from '@/lib/truncateAddress';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';

export default function CollectionPage() {
    const { contractAddress } = useParams<{ contractAddress: string }>();
    const {
        isMinting,
        mintFromCollection,
        mintError,
        lastMintTransactionId,
        lastMintFirstTokenId,
        lastMintTransferEvent,
    } = useMintNftFromCollection();
    const { openMint, closeMint, isTogglingMint, toggleMintError, lastToggleTransactionId } =
        useToggleMintingForCollection(contractAddress);
    const { collectionDetails, isLoadingCollectionDetails, collectionDetailsError } =
        useCollectionDetails(contractAddress, lastToggleTransactionId);
    const [mintQuantity, setMintQuantity] = useState('1');

    const nfts = useQuery(
        api.nfts.listNftsByCollection,
        contractAddress ? { contractAddress } : 'skip',
    );

    const mintInfo = collectionDetails?.mintInfo ?? null;
    const isLoadingMintInfo = isLoadingCollectionDetails;
    const mintInfoError = collectionDetailsError;
    const [mintedTokenId, setMintedTokenId] = useState<string | null>(null);
    const [isMintedDialogOpen, setIsMintedDialogOpen] = useState(false);
    const announcedMintTxRef = useRef<string | null>(null);

    useEffect(() => {
        if (!lastMintTransactionId || !lastMintFirstTokenId) {
            return;
        }

        if (announcedMintTxRef.current === lastMintTransactionId) {
            return;
        }

        announcedMintTxRef.current = lastMintTransactionId;
        setMintedTokenId(lastMintFirstTokenId);
        setIsMintedDialogOpen(true);
    }, [lastMintFirstTokenId, lastMintTransactionId]);

    const canMint =
        !!contractAddress &&
        Number(mintQuantity) > 0 &&
        !isLoadingMintInfo &&
        Boolean(mintInfo?.mintingOpen);

    const mintPriceSats = mintInfo?.mintPrice.toString() ?? '0';
    const collectionName = collectionDetails?.name ?? 'Collection';
    const collectionIcon =
        collectionDetails?.icon && collectionDetails.icon.trim() !== ''
            ? collectionDetails.icon.trim()
            : undefined;
    const collectionOwner = collectionDetails?.ownerAddress
        ? truncateAddress(collectionDetails.ownerAddress)
        : 'Unknown owner';
    const collectionItemsCount = Number(
        mintInfo?.totalSupply ?? collectionDetails?.totalSupply ?? BigInt(nfts ? nfts.length : 0),
    );

    async function handleMint() {
        if (!contractAddress) {
            return;
        }

        try {
            await mintFromCollection(contractAddress, mintQuantity);
        } catch (error) {
            console.error('Mint failed:', error);
        }
    }

    async function handleOpenMinting() {
        if (!contractAddress) {
            return;
        }

        try {
            await openMint(contractAddress);
        } catch (error) {
            console.error('Open minting failed:', error);
        }
    }

    async function handleCloseMinting() {
        if (!contractAddress) {
            return;
        }

        try {
            await closeMint(contractAddress);
        } catch (error) {
            console.error('Close minting failed:', error);
        }
    }

    return (
        <div className="h-full bg-background    text-foreground">
            {contractAddress && mintedTokenId && (
                <NftMintedDialog
                    open={isMintedDialogOpen}
                    onOpenChange={setIsMintedDialogOpen}
                    contractAddress={contractAddress}
                    collectionName={collectionName}
                    tokenId={mintedTokenId}
                    mintedFromAddress={lastMintTransferEvent?.fromAddress ?? null}
                    mintedToAddress={lastMintTransferEvent?.toAddress ?? null}
                />
            )}
            <div className="mb-4 pt-4 px-4">
                {collectionIcon ? (
                    <div className="flex items-end gap-4">
                        <img
                            src={collectionIcon}
                            alt={collectionName}
                            className="w-16 h-16 rounded-lg object-cover shrink-0 bg-primary/10"
                        />
                        <div className="space-y-1 min-w-0">
                            <h1 className="text-xl sm:text-2xl font-bold leading-tight">
                                {collectionName}
                            </h1>
                            <p className="text-sm text-muted-foreground">
                                by{' '}
                                <span className="text-foreground font-medium">{collectionOwner}</span>
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-1">
                        <h1 className="text-xl sm:text-2xl font-bold leading-tight">
                            {collectionName}
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            by{' '}
                            <span className="text-foreground font-medium">{collectionOwner}</span>
                        </p>
                    </div>
                )}
            </div>
            <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur-sm px-4 py-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <Badge
                        variant="secondary"
                        className="text-xs text-muted-foreground font-normal hidden sm:flex"
                    >
                        {collectionItemsCount.toLocaleString()} items
                    </Badge>
                    <div className="flex items-center gap-2">
                        <Input
                            type="number"
                            min={1}
                            step={1}
                            value={mintQuantity}
                            onChange={(e) => setMintQuantity(e.target.value)}
                            className="h-9 w-20"
                            aria-label="Mint quantity"
                        />
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleMint}
                            disabled={isMinting || !canMint}
                        >
                            {isMinting ? 'Minting...' : 'Mint'}
                        </Button>
                        {
                            <>
                                <MarketplaceApprovalButton
                                    collectionAddress={contractAddress ?? ''}
                                />
                                {!mintInfo?.mintingOpen && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        onClick={handleOpenMinting}
                                        disabled={isTogglingMint || !contractAddress}
                                    >
                                        {isTogglingMint ? 'Updating...' : 'Open Minting'}
                                    </Button>
                                )}
                                {mintInfo?.mintingOpen && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={handleCloseMinting}
                                        disabled={isTogglingMint || !contractAddress}
                                    >
                                        {isTogglingMint ? 'Updating...' : 'Close Minting'}
                                    </Button>
                                )}
                            </>
                        }
                    </div>
                </div>
                {(mintError ||
                    lastMintTransactionId ||
                    mintInfoError ||
                    toggleMintError ||
                    lastToggleTransactionId) && (
                    <div className="mt-2 text-xs">
                        {mintError && <p className="text-destructive">Mint failed: {mintError}</p>}
                        {mintInfoError && (
                            <p className="text-destructive">Mint info failed: {mintInfoError}</p>
                        )}
                        {lastMintTransactionId && (
                            <p className="text-muted-foreground break-all">
                                Minted successfully. Tx:{' '}
                                <Link to={`/nfts/${contractAddress}/${lastMintFirstTokenId}`}>
                                    {lastMintFirstTokenId && `#${lastMintFirstTokenId}`}
                                </Link>
                                {lastMintTransferEvent?.toAddress && (
                                    <> to {truncateAddress(lastMintTransferEvent.toAddress)}</>
                                )}
                                {lastMintTransactionId}
                            </p>
                        )}
                        {toggleMintError && (
                            <p className="text-destructive mt-1">{toggleMintError}</p>
                        )}
                    </div>
                )}
            </div>

            {/* Grid */}
            <div className="p-4">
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
                                collectionName={item.collectionName}
                                imageUrl={item.imageUrl}
                                price={null}
                            />
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
