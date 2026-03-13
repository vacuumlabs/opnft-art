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
import { truncateAddress } from '@/lib/truncateAddress';

type PillTokenApprovalDialogProps = {
    open: boolean;
    onClose: () => void;
    isRefreshing: boolean;
    isSubmitting: boolean;
    pillBalanceDisplay: string;
    allowanceDisplay: string;
    txId: string | null;
    error: string | null;
    onRefresh: () => Promise<void>;
    onSubmitIncrease: (amountInput: string) => Promise<void>;
};

export function PillTokenApprovalDialog({
    open,
    onClose,
    isRefreshing,
    isSubmitting,
    pillBalanceDisplay,
    allowanceDisplay,
    txId,
    error,
    onRefresh,
    onSubmitIncrease,
}: PillTokenApprovalDialogProps) {
    const [increaseAmount, setIncreaseAmount] = useState('');
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            setIncreaseAmount('');
            setFormError(null);
        }
    }, [open]);

    async function handleSubmit() {
        setFormError(null);

        try {
            await onSubmitIncrease(increaseAmount);
            setIncreaseAmount('');
        } catch (submitError) {
            const message =
                submitError instanceof Error
                    ? submitError.message
                    : 'Failed to submit allowance increase.';
            setFormError(message);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Pill Token Approval</DialogTitle>
                    <DialogDescription>
                        Review your Pill token allowance for marketplace purchases and increase it when needed.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                        <p className="text-xs uppercase tracking-wide text-muted-foreground">
                            Pill Balance
                        </p>
                        <p className="mt-1 font-semibold text-foreground">{pillBalanceDisplay} PILL</p>
                    </div>

                    <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                        <p className="text-xs uppercase tracking-wide text-muted-foreground">
                            Current Allowance
                        </p>
                        <p className="mt-1 font-semibold text-foreground">{allowanceDisplay} PILL</p>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="pillIncreaseAllowance">Increase allowance by (PILL)</Label>
                        <Input
                            id="pillIncreaseAllowance"
                            type="text"
                            inputMode="decimal"
                            placeholder="10"
                            value={increaseAmount}
                            onChange={(event) => setIncreaseAmount(event.target.value)}
                            disabled={isSubmitting}
                        />
                        <p className="text-xs text-muted-foreground">
                            Use up to 8 decimals. Example: 1.25
                        </p>
                    </div>

                    {txId && (
                        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-700">
                            Allowance tx submitted: {truncateAddress(txId)}
                        </div>
                    )}

                    {formError && <p className="text-sm text-destructive">{formError}</p>}
                    {!formError && error && <p className="text-sm text-destructive">{error}</p>}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
                        Close
                    </Button>
                    <Button variant="outline" onClick={() => void onRefresh()} disabled={isRefreshing || isSubmitting}>
                        {isRefreshing ? 'Refreshing...' : 'Refresh'}
                    </Button>
                    <Button onClick={() => void handleSubmit()} disabled={isSubmitting || isRefreshing}>
                        {isSubmitting ? 'Submitting...' : 'Submit new allowance'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
