import { useWalletConnect } from '@btc-vision/walletconnect';
import { User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { WalletConnectDialog } from './WalletConnectDialog';
import { PillTokenApprovalDialog } from './PillTokenApprovalDialog';
import { Button } from '@/components/ui/button';
import { usePillTokenApproval } from '@/hooks/usePillTokenApproval';

export function Header() {
    const { walletAddress, connectToWallet, disconnect } = useWalletConnect();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [pillDialogOpen, setPillDialogOpen] = useState(false);
    const {
        pillBalanceDisplay,
        currentAllowanceDisplay,
        isRefreshing,
        isIncreasingAllowance,
        error,
        lastAllowanceTxId,
        refreshAllowanceAndBalance,
        increaseAllowance,
    } = usePillTokenApproval();

    const isConnected = walletAddress != null;

    return (
        <>
            <header className="sticky top-0 z-100 border-b border-border bg-background/80 backdrop-blur-md">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
                    <Link
                        to="/"
                        className="font-display text-2xl font-bold tracking-widest text-primary transition-opacity hover:opacity-80"
                    >
                        opnft.art
                    </Link>
                    <div className="flex items-center gap-6">
                        {isConnected ? (
                            <div className="flex items-center gap-4">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPillDialogOpen(true)}
                                    className="border-primary/40 text-primary hover:bg-primary/10"
                                >
                                    PILL: {pillBalanceDisplay}
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    asChild
                                    className="border-primary/40 text-primary hover:bg-primary/10"
                                >
                                    <Link
                                        to={`/profile/${walletAddress}`}
                                        aria-label="Go to profile"
                                        title={walletAddress ?? undefined}
                                    >
                                        <User className="size-4" />
                                        Profile
                                    </Link>
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => disconnect()}
                                    className="border-primary text-primary hover:bg-primary hover:text-primary-foreground font-display tracking-wide"
                                >
                                    DISCONNECT
                                </Button>
                            </div>
                        ) : (
                            <Button
                                size="sm"
                                onClick={() => setDialogOpen(true)}
                                className="bg-primary text-primary-foreground hover:bg-primary/90 font-display tracking-wide uppercase shadow-[0_0_15px_rgba(231,32,118,0.5)]"
                            >
                                Connect Wallet
                            </Button>
                        )}
                    </div>
                </div>
            </header>
            <WalletConnectDialog
                open={dialogOpen}
                onClose={() => setDialogOpen(false)}
                onSelectWallet={async (walletType) => {
                    await connectToWallet(walletType);
                }}
            />
            <PillTokenApprovalDialog
                open={pillDialogOpen}
                onClose={() => setPillDialogOpen(false)}
                isRefreshing={isRefreshing}
                isSubmitting={isIncreasingAllowance}
                pillBalanceDisplay={pillBalanceDisplay}
                allowanceDisplay={currentAllowanceDisplay}
                txId={lastAllowanceTxId}
                error={error}
                onRefresh={refreshAllowanceAndBalance}
                onSubmitIncrease={increaseAllowance}
            />
        </>
    );
}
