import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ImageIcon, ChevronRight, Hash, Package, Layers, FileJson } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CollectionLogoDropzone } from '@/components/CollectionLogoDropzone';
import { CollectionFilesDropzone } from '@/components/CollectionFilesDropzone';
import { CollectionCreatedDialog } from '@/components/CollectionCreatedDialog';
import { useCreateCollectionDeployment } from '@/hooks/useCreateCollectionDeployment';
import { useGetBaseURI } from '@/hooks/useGetBaseURI';
import { COLLECTION_FACTORY_ADDRESS } from '@/lib/contracts';

function SectionLabel({ icon, label }: { icon: React.ReactNode; label: string }) {
    return (
        <div className="mb-5 flex items-center gap-3">
            <span className="text-primary/60">{icon}</span>
            <p className="text-xs tracking-widest uppercase text-primary/70 font-display">
                {label}
            </p>
            <div className="h-px flex-1 bg-primary/10" />
        </div>
    );
}

function FieldGroup({
    id,
    label,
    icon,
    children,
}: {
    id: string;
    label: string;
    icon: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div>
            <Label
                htmlFor={id}
                className="mb-2.5 flex items-center gap-2 text-xs tracking-widest uppercase text-muted-foreground/50 font-display"
            >
                <span className="text-primary/40">{icon}</span>
                {label}
            </Label>
            {children}
        </div>
    );
}

export default function CreateCollectionPage() {
    const { isDeploying, deployCollection } = useCreateCollectionDeployment(
        COLLECTION_FACTORY_ADDRESS,
    );
    const { isUploading, getBaseURI } = useGetBaseURI();

    const [collectionName, setCollectionName] = useState('');
    const [symbol, setSymbol] = useState('');
    const [maxSupply, setMaxSupply] = useState('');
    const [mintPrice, setMintPrice] = useState('0');
    const [maxPerWallet, setMaxPerWallet] = useState('');
    const [treasuryWallet, setTreasuryWallet] = useState('');
    const [createdCollectionAddress, setCreatedCollectionAddress] = useState<string | null>(null);
    const [isCreatedDialogOpen, setIsCreatedDialogOpen] = useState(false);
    const [imageFiles, setImageFiles] = useState<File[]>([]);
    const [metadataFile, setMetadataFile] = useState<File[]>([]);

    async function handleDeploy() {
        try {
            const baseURI = await getBaseURI({
                images: imageFiles,
                metadata: metadataFile,
            });

            const deployment = await deployCollection({
                name: collectionName,
                symbol,
                baseURI,
                maxSupply,
                mintPrice,
                maxPerWallet,
                treasury: treasuryWallet,
            });

            if (deployment.collectionAddress) {
                setCreatedCollectionAddress(deployment.collectionAddress);
                setIsCreatedDialogOpen(true);
                console.log('DEPLOYED_COLLECTION_ADDRESS', deployment.collectionAddress);
            }
        } catch (error) {
            console.error('Collection deployment failed:', error);
        }
    }

    return (
        <div className="relative h-full bg-background    font-sans">
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none [background-image:linear-gradient(rgba(231,32,118,0.8)_1px,transparent_1px),linear-gradient(90deg,rgba(231,32,118,0.8)_1px,transparent_1px)] [background-size:80px_80px]" />

            <div className="relative mx-auto max-w-6xl px-6 py-16">
                {/* Header */}
                <div className="mb-10">
                    <p className="mb-1 text-xs tracking-widest uppercase text-primary/60 font-display">
                        OPNet Studio
                    </p>
                    <h1 className="font-display text-3xl font-bold tracking-tight uppercase text-foreground">
                        New Collection
                    </h1>
                </div>

                <div className="space-y-8">
                    <div className="flex gap-8 xl:items-start">
                        <div className="xl:w-[320px] xl:shrink-0">
                            <SectionLabel
                                icon={<ImageIcon className="size-3" />}
                                label="Collection Logo"
                            />
                            <CollectionLogoDropzone />
                        </div>

                        {/* Identity */}
                        <div className="flex-1 min-w-60">
                            <div className="space-y-5">
                                <FieldGroup
                                    id="name"
                                    label="Collection Name"
                                    icon={<Layers className="size-3" />}
                                >
                                    <Input
                                        id="name"
                                        value={collectionName}
                                        onChange={(e) => setCollectionName(e.target.value)}
                                        placeholder="e.g. Celestial Fragments"
                                        className="h-10 rounded-lg border-primary/20 bg-primary/[0.04] text-foreground placeholder:text-muted-foreground/25 focus-visible:border-primary/50 focus-visible:ring-0 focus-visible:ring-offset-0 transition-colors"
                                    />
                                </FieldGroup>

                                <div className="grid grid-cols-2 gap-4">
                                    <FieldGroup
                                        id="symbol"
                                        label="Symbol"
                                        icon={<Hash className="size-3" />}
                                    >
                                        <div className="relative">
                                            <Input
                                                id="symbol"
                                                value={symbol}
                                                onChange={(e) =>
                                                    setSymbol(e.target.value.toUpperCase())
                                                }
                                                placeholder="CELFT"
                                                maxLength={8}
                                                className="h-10 rounded-lg border-primary/20 bg-primary/[0.04] text-foreground placeholder:text-muted-foreground/25 focus-visible:border-primary/50 focus-visible:ring-0 focus-visible:ring-offset-0 transition-colors font-display tracking-widest uppercase"
                                            />
                                        </div>
                                    </FieldGroup>

                                    <FieldGroup
                                        id="supply"
                                        label="Max Supply"
                                        icon={<Package className="size-3" />}
                                    >
                                        <Input
                                            id="supply"
                                            type="number"
                                            value={maxSupply}
                                            onChange={(e) => setMaxSupply(e.target.value)}
                                            placeholder="10000"
                                            min={1}
                                            className="h-10 rounded-lg border-primary/20 bg-primary/[0.04] text-foreground placeholder:text-muted-foreground/25 focus-visible:border-primary/50 focus-visible:ring-0 focus-visible:ring-offset-0 transition-colors"
                                        />
                                    </FieldGroup>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <FieldGroup
                                        id="max-per-wallet"
                                        label="Max Per Wallet"
                                        icon={<Package className="size-3" />}
                                    >
                                        <Input
                                            id="max-per-wallet"
                                            type="number"
                                            value={maxPerWallet}
                                            onChange={(e) => setMaxPerWallet(e.target.value)}
                                            placeholder="5"
                                            min={1}
                                            className="h-10 rounded-lg border-primary/20 bg-primary/[0.04] text-foreground placeholder:text-muted-foreground/25 focus-visible:border-primary/50 focus-visible:ring-0 focus-visible:ring-offset-0 transition-colors"
                                        />
                                    </FieldGroup>
                                </div>

                                <div className="grid grid-cols-2 gap-4"></div>
                            </div>
                        </div>
                    </div>

                    <Separator className="bg-primary/10" />

                    {/* Artwork */}
                    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
                        <div>
                            <SectionLabel
                                icon={<ImageIcon className="size-3" />}
                                label="Add Images"
                            />
                            <CollectionFilesDropzone
                                accept={{ 'image/*': [] }}
                                icon={<ImageIcon className="size-5" />}
                                dragActiveLabel="Release to import images"
                                idleLabel="Drop image files"
                                helperLabel="Multiple files · up to 24 · PNG · JPG · GIF · WEBP"
                                itemLabel="image items"
                                maxFiles={24}
                                fileFilter={(file) => file.type.startsWith('image/')}
                                onFilesChange={setImageFiles}
                            />
                        </div>

                        <div>
                            <SectionLabel
                                icon={<ImageIcon className="size-3" />}
                                label="Metadata Files"
                            />
                            <CollectionFilesDropzone
                                accept={{ 'text/csv': ['.csv'] }}
                                icon={<FileJson className="size-5" />}
                                dragActiveLabel="Release to upload metadata"
                                idleLabel="Drop metadata file (.csv)"
                                helperLabel="Single file · CSV format · requires tokenId and imageName columns"
                                itemLabel="metadata file"
                                maxFiles={1}
                                fileFilter={(file) => {
                                    const fileName = file.name.toLowerCase();
                                    return file.type === 'text/csv' || fileName.endsWith('.csv');
                                }}
                                onValidate={async (files: File[]) => {
                                    if (files.length === 0) return;

                                    const file = files[0]!;
                                    const text = await file.text();
                                    const lines = text.trim().split('\n');

                                    if (lines.length < 1) {
                                        throw new Error('CSV file is empty');
                                    }

                                    const headerLine = lines[0]!;
                                    const headers = headerLine
                                        .split(',')
                                        .map((h: string) => h.trim().toLowerCase());

                                    if (
                                        !headers.includes('tokenid') ||
                                        !headers.includes('imagename')
                                    ) {
                                        throw new Error(
                                            'CSV must contain tokenId and imageName columns',
                                        );
                                    }
                                }}
                                onFilesChange={setMetadataFile}
                            />
                        </div>
                    </div>

                    <Separator className="bg-primary/10" />

                    {/* Footer */}
                    <div className="flex items-center justify-end gap-6 pt-1">
                        <Link
                            to="/explore"
                            className="text-sm font-display tracking-widest uppercase text-muted-foreground/50 hover:text-foreground hover:bg-primary/5 transition-all"
                        >
                            Cancel
                        </Link>
                        <Button
                            type="button"
                            onClick={handleDeploy}
                            disabled={
                                isDeploying ||
                                isUploading ||
                                !collectionName ||
                                imageFiles.length === 0 ||
                                metadataFile.length === 0
                            }
                            className="group h-10 px-7 text-sm font-display tracking-widest uppercase bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_0_20px_rgba(231,32,118,0.3)] hover:shadow-[0_0_30px_rgba(231,32,118,0.5)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isDeploying || isUploading ? 'Deploying...' : 'Deploy'}
                            <ChevronRight className="ml-1.5 size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </Button>
                    </div>
                </div>
            </div>
            <CollectionCreatedDialog
                open={isCreatedDialogOpen}
                onOpenChange={setIsCreatedDialogOpen}
                collectionAddress={createdCollectionAddress}
            />
        </div>
    );
}
