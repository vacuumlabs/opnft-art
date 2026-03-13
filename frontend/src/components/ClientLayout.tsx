'use client';

import { WalletConnectProvider } from '@btc-vision/walletconnect';
import { Toaster } from '@/components/ui/sonner';
import { Header } from './Header';

export function ClientLayout({ children }: { children: React.ReactNode }) {
    return (
        <WalletConnectProvider>
            <Header />
            {children}
            <Toaster richColors position="top-right" />
        </WalletConnectProvider>
    );
}
