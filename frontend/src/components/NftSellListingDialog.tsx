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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateMarketplaceListing } from '@/hooks/useCreateMarketplaceListing';
import { truncateAddress } from '@/lib/truncateAddress';

type NftSellListingDialogProps = {
    collectionAddress: string;
    tokenId: number;
    onListingCreated?: (txId: string) => void;
    isTxPendingConfirmation?: boolean;
};

const PILL_DECIMALS = 8;

function parsePillAmountToBaseUnits(amount: string): bigint {
    const value = amount.trim();

    if (!/^\d+(\.\d+)?$/.test(value)) {
        throw new Error('Enter a valid PILL amount.');
    }

    const [wholePart, fractionalPart = ''] = value.split('.');
    if (fractionalPart.length > PILL_DECIMALS) {
        throw new Error(`Use at most ${PILL_DECIMALS} decimal places.`);
    }

    const whole = BigInt(wholePart);
    const fraction = BigInt(fractionalPart.padEnd(PILL_DECIMALS, '0') || '0');

    return whole * 10n ** BigInt(PILL_DECIMALS) + fraction;
}

export function NftSellListingDialog({
    collectionAddress,
    tokenId,
    onListingCreated,
    isTxPendingConfirmation = false,
}: NftSellListingDialogProps) {
    const {
        createListing,
        isCreatingListing,
        createListingError,
        createListingStatus,
        lastCreateListingTxId,
    } = useCreateMarketplaceListing();
    const [isOpen, setIsOpen] = useState(false);
    const [pricePillInput, setPricePillInput] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const [successTxId, setSuccessTxId] = useState<string | null>(null);
    const [successListingId, setSuccessListingId] = useState<string | null>(null);
    const [successListingEvent, setSuccessListingEvent] = useState<{
        seller: string;
        collection: string;
        tokenId: string;
        price: string;
        currency?: string;
    } | null>(null);

    useEffect(() => {
        if (!isOpen) {
            setFormError(null);
            setSuccessTxId(null);
            setSuccessListingId(null);
            setSuccessListingEvent(null);
        }
    }, [isOpen]);

    async function handleCreateListing() {
        setFormError(null);
        setSuccessTxId(null);
        setSuccessListingId(null);

        try {
            const priceBaseUnits = parsePillAmountToBaseUnits(pricePillInput);
            if (priceBaseUnits <= 0n) {
                setFormError('Price must be greater than zero PILL.');
                return;
            }

            const result = await createListing({
                collectionAddress,
                tokenId: BigInt(tokenId),
                price: priceBaseUnits,
            });

            setSuccessTxId(result.transactionId);
            setSuccessListingId(result.listingId ?? null);
            onListingCreated?.(result.transactionId);
            setSuccessListingEvent(
                result.listingCreated
                    ? {
                          seller: result.listingCreated.seller,
                          collection: result.listingCreated.collection,
                          tokenId: result.listingCreated.tokenId,
                          price: result.listingCreated.price,
                          currency: result.listingCreated.currency,
                      }
                    : null,
            );
            setPricePillInput('');
        } catch (listingError) {
            const message =
                listingError instanceof Error ? listingError.message : 'Failed to create listing.';
            setFormError(message);
        }
    }

    return (
        <>
            <Button
                variant={isTxPendingConfirmation ? 'secondary' : 'default'}
                className="w-full h-10 text-sm font-semibold"
                onClick={() => setIsOpen(true)}
                disabled={isTxPendingConfirmation}
            >
                {isTxPendingConfirmation ? 'Verifying...' : 'Sell'}
            </Button>

            <Dialog open={isOpen} onOpenChange={setIsOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Create Listing</DialogTitle>
                        <DialogDescription>
                            Set a sale price in PILL tokens. This listing uses PILL as the payment
                            currency.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2">
                        <Label htmlFor="listingPricePill">Price (PILL)</Label>
                        <Input
                            id="listingPricePill"
                            type="text"
                            inputMode="decimal"
                            placeholder="1.25"
                            value={pricePillInput}
                            onChange={(event) => setPricePillInput(event.target.value)}
                            disabled={isCreatingListing}
                        />
                        <p className="text-xs text-muted-foreground">Use up to 8 decimals.</p>
                    </div>

                    {formError && <p className="text-sm text-destructive">{formError}</p>}

                    {!formError && createListingError && (
                        <p className="text-sm text-destructive">{createListingError}</p>
                    )}

                    {createListingStatus === 'submitted' && lastCreateListingTxId && (
                        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
                            Tx submitted successfully: {truncateAddress(lastCreateListingTxId)}. Waiting
                            for merge confirmation...
                        </div>
                    )}

                    {successTxId && (
                        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-700">
                            Tx merged successfully: {truncateAddress(successTxId)}
                            {successListingId ? ` | Listing ID: ${successListingId}` : ''}

                            {successListingEvent && (
                                <div className="mt-2 space-y-1 text-xs">
                                    <p>Seller: {truncateAddress(successListingEvent.seller)}</p>
                                    <p>Collection: {truncateAddress(successListingEvent.collection)}</p>
                                    <p>Token ID: {successListingEvent.tokenId}</p>
                                    <p>Price (base units): {successListingEvent.price}</p>
                                    {successListingEvent.currency && (
                                        <p>Currency: {truncateAddress(successListingEvent.currency)}</p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setIsOpen(false)}
                            disabled={isCreatingListing}
                        >
                            Cancel
                        </Button>
                        <Button onClick={handleCreateListing} disabled={isCreatingListing}>
                            {isCreatingListing ? 'Creating listing...' : 'Create Listing'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
