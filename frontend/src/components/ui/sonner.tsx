import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { cn } from '@/lib/utils';

function Toaster({ className, toastOptions, ...props }: ToasterProps) {
    return (
        <Sonner
            className={cn('toaster group', className)}
            toastOptions={{
                ...toastOptions,
                classNames: {
                    toast: cn(
                        'group toast group-[.toaster]:bg-card group-[.toaster]:text-card-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
                        toastOptions?.classNames?.toast,
                    ),
                    description: cn(
                        'group-[.toast]:text-muted-foreground',
                        toastOptions?.classNames?.description,
                    ),
                    actionButton: cn(
                        'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
                        toastOptions?.classNames?.actionButton,
                    ),
                    cancelButton: cn(
                        'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
                        toastOptions?.classNames?.cancelButton,
                    ),
                    success: cn(
                        'group-[.toast]:!border-green-600/40 group-[.toast]:!bg-green-950/40',
                        toastOptions?.classNames?.success,
                    ),
                    error: cn(
                        'group-[.toast]:!border-destructive/40 group-[.toast]:!bg-destructive/15',
                        toastOptions?.classNames?.error,
                    ),
                    warning: cn(
                        'group-[.toast]:!border-amber-600/40 group-[.toast]:!bg-amber-950/30',
                        toastOptions?.classNames?.warning,
                    ),
                    info: cn(
                        'group-[.toast]:!border-primary/35 group-[.toast]:!bg-primary/10',
                        toastOptions?.classNames?.info,
                    ),
                },
            }}
            {...props}
        />
    );
}

export { Toaster };
