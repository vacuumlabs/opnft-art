import { useCallback, useState } from 'react';
import { useDropzone, type Accept } from 'react-dropzone';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type CollectionFilesDropzoneProps = {
    accept: Accept;
    icon: React.ReactNode;
    dragActiveLabel: string;
    idleLabel: string;
    helperLabel: string;
    itemLabel: string;
    maxFiles: number;
    fileFilter?: (file: File) => boolean;
    onValidate?: (files: File[]) => Promise<void>;
    onFilesChange?: (files: File[]) => void;
};

export function CollectionFilesDropzone({
    accept,
    icon,
    dragActiveLabel,
    idleLabel,
    helperLabel,
    itemLabel,
    maxFiles,
    fileFilter,
    onValidate,
    onFilesChange,
}: CollectionFilesDropzoneProps) {
    const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
    const [error, setError] = useState<string | null>(null);

    const onDrop = useCallback(
        async (acceptedFiles: File[]) => {
            setError(null);
            const filteredFiles = fileFilter
                ? acceptedFiles.filter((file) => fileFilter(file))
                : acceptedFiles;

            if (filteredFiles.length > 0) {
                const filesToSet = filteredFiles.slice(0, maxFiles);

                try {
                    if (onValidate) {
                        await onValidate(filesToSet);
                    }
                    setDroppedFiles(filesToSet);
                    onFilesChange?.(filesToSet);
                } catch (err) {
                    setError(err instanceof Error ? err.message : 'Validation failed');
                }
            }
        },
        [fileFilter, maxFiles, onValidate, onFilesChange],
    );

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        multiple: true,
        accept,
    });

    return (
        <div>
            <div
                {...getRootProps()}
                className={[
                    'relative cursor-pointer rounded-xl border border-dashed p-8 text-center transition-all duration-200',
                    isDragActive
                        ? 'border-primary/60 bg-primary/[0.07]'
                        : 'border-primary/20 bg-primary/[0.02] hover:border-primary/35 hover:bg-primary/[0.04]',
                ].join(' ')}
            >
                <input {...getInputProps()} />
                <div className="flex flex-col items-center gap-3">
                    <div
                        className={[
                            'flex size-10 items-center justify-center rounded-xl border transition-colors duration-200',
                            isDragActive
                                ? 'border-primary/40 bg-primary/20 text-primary'
                                : 'border-primary/20 bg-primary/10 text-primary/50',
                        ].join(' ')}
                    >
                        {icon}
                    </div>
                    <div>
                        <p className="text-sm text-foreground/70">
                            {isDragActive ? dragActiveLabel : idleLabel}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground/35 tracking-wide">
                            {helperLabel}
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

            {error && (
                <div className="mt-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2">
                    <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
                </div>
            )}

            {droppedFiles.length > 0 && (
                <div className="mt-2.5 flex items-center justify-between rounded-lg border border-primary/10 bg-primary/[0.03] px-3 py-2">
                    <p className="text-xs font-display tracking-widest uppercase text-primary/60">
                        {droppedFiles.length} {itemLabel}
                    </p>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setDroppedFiles([]);
                        }}
                        className="flex size-5 items-center justify-center rounded-full text-foreground/60 hover:text-primary"
                        aria-label={`Clear ${itemLabel}`}
                    >
                        <X className="size-3" />
                    </button>
                </div>
            )}
        </div>
    );
}
