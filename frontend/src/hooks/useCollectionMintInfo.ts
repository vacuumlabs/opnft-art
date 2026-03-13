import { useEffect, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { readCollectionMintInfo, type CollectionMintInfo } from '@/lib/mintInfo';

export function useCollectionMintInfo(collectionAddress?: string, refreshKey?: string | null) {
    const { provider, network, address } = useWalletConnect();
    const [mintInfo, setMintInfo] = useState<CollectionMintInfo | null>(null);
    const [isLoadingMintInfo, setIsLoadingMintInfo] = useState(false);
    const [mintInfoError, setMintInfoError] = useState<string | null>(null);

    useEffect(() => {
        let isCancelled = false;

        async function loadMintInfo() {
            if (!collectionAddress || !provider || !network) {
                setMintInfo(null);
                setMintInfoError(null);
                setIsLoadingMintInfo(false);
                return;
            }

            setIsLoadingMintInfo(true);
            setMintInfoError(null);

            try {
                const nextMintInfo = await readCollectionMintInfo({
                    collectionAddress,
                    provider,
                    network,
                    ...(address ? { from: address } : {}),
                });

                if (!isCancelled) {
                    setMintInfo(nextMintInfo);
                }
            } catch (error) {
                if (!isCancelled) {
                    const message = error instanceof Error ? error.message : 'Failed to load mint info.';
                    setMintInfo(null);
                    setMintInfoError(message);
                }
            } finally {
                if (!isCancelled) {
                    setIsLoadingMintInfo(false);
                }
            }
        }

        void loadMintInfo();

        return () => {
            isCancelled = true;
        };
    }, [address, collectionAddress, network, provider, refreshKey]);

    return {
        mintInfo,
        isLoadingMintInfo,
        mintInfoError,
    };
}