'use client';

import { SupportedWallets } from '@btc-vision/walletconnect';
import { useCallback } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const WALLETS: { type: SupportedWallets; label: string }[] = [
    { type: SupportedWallets.OP_WALLET, label: 'OP Wallet' },
    { type: SupportedWallets.UNISAT, label: 'Unisat' },
];

interface WalletConnectDialogProps {
    open: boolean;
    onClose: () => void;
    onSelectWallet: (walletType: SupportedWallets) => Promise<void>;
}

export function WalletConnectDialog({ open, onClose, onSelectWallet }: WalletConnectDialogProps) {
    const handleSelect = useCallback(
        async (walletType: SupportedWallets) => {
            try {
                await onSelectWallet(walletType);
                onClose();
            } catch (err) {
                console.error('Wallet connect error:', err);
                // Keep dialog open so user can retry or pick another wallet
            }
        },
        [onSelectWallet, onClose],
    );

    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="sm:max-w-md border-primary/20 bg-background/95 backdrop-blur-xl shadow-[0_0_30px_rgba(231,32,118,0.15)]">
                <DialogHeader>
                    <DialogTitle className="font-display text-2xl tracking-wider text-primary">
                        Connect Wallet
                    </DialogTitle>
                    <DialogDescription className="font-sans text-muted-foreground">
                        Choose a wallet to connect to the OPNet network.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-3 py-4">
                    {WALLETS.map(({ type, label }) => (
                        <Button
                            key={type}
                            variant="outline"
                            className="w-full h-14 justify-start text-lg font-display tracking-wide border-border hover:border-primary hover:bg-primary/10 transition-all duration-300"
                            onClick={() => handleSelect(type)}
                        >
                            <div className="w-2 h-2 rounded-full bg-primary mr-4 animate-pulse" />
                            {label}
                        </Button>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}
