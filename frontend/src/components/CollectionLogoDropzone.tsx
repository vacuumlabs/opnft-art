import { useState, useCallback, useEffect, useMemo } from 'react';
import { useDropzone } from 'react-dropzone';
import { ImageIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { twMerge } from 'tailwind-merge';

export function CollectionLogoDropzone() {
    const [logoFile, setLogoFile] = useState<File | null>(null);

    const logoPreviewUrl = useMemo(() => {
        if (!logoFile) {
            return null;
        }
        return URL.createObjectURL(logoFile);
    }, [logoFile]);

    useEffect(() => {
        return () => {
            if (logoPreviewUrl) {
                URL.revokeObjectURL(logoPreviewUrl);
            }
        };
    }, [logoPreviewUrl]);

    const onDrop = useCallback((acceptedFiles: File[]) => {
        const imageFile = acceptedFiles.find((file) => file.type.startsWith('image/'));
        setLogoFile(imageFile ?? null);
    }, []);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        multiple: false,
        accept: {
            'image/*': [],
        },
    });

    return (
        <div className="w-full max-w-sm">
            {logoPreviewUrl ? (
                <div className="relative aspect-square overflow-hidden rounded-xl border border-primary/20 bg-primary/[0.02]">
                    <img
                        src={logoPreviewUrl}
                        alt={logoFile?.name ?? 'Collection logo preview'}
                        className="h-full w-full object-cover"
                    />
                    <button
                        type="button"
                        onClick={() => setLogoFile(null)}
                        className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground/70 shadow-sm transition-colors hover:text-primary"
                        aria-label="Remove selected logo"
                    >
                        <X className="size-4" />
                    </button>
                </div>
            ) : (
                <div
                    {...getRootProps()}
                    className={twMerge(
                        'relative flex aspect-square cursor-pointer items-center justify-center rounded-xl border border-dashed p-8 text-center transition-all duration-200',
                        isDragActive
                            ? 'border-primary/60 bg-primary/[0.07]'
                            : 'border-primary/20 bg-primary/[0.02] hover:border-primary/35 hover:bg-primary/[0.04]',
                    )}
                >
                    <input {...getInputProps()} />
                    <div className="flex flex-col items-center gap-3">
                        <div
                            className={twMerge(
                                'flex size-10 items-center justify-center rounded-xl border transition-colors duration-200',
                                isDragActive
                                    ? 'border-primary/40 bg-primary/20 text-primary'
                                    : 'border-primary/20 bg-primary/10 text-primary/50',
                            )}
                        >
                            <ImageIcon className="size-5" />
                        </div>
                        <div>
                            <p className="text-sm text-foreground/70">
                                {isDragActive
                                    ? 'Release to upload logo'
                                    : 'Drop collection logo image'}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground/35 tracking-wide">
                                Single file · PNG · JPG · WEBP · SVG
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 rounded-full border-primary/25 px-4 text-xs tracking-widest uppercase font-display text-primary/70 hover:bg-primary/10 hover:border-primary/50 hover:text-primary transition-all"
                        >
                            Browse
                        </Button>
                    </div>
                </div>
            )}
            {logoFile && (
                <p className="mt-2 truncate text-xs font-display tracking-wide text-foreground/60">
                    {logoFile.name}
                </p>
            )}
        </div>
    );
}
