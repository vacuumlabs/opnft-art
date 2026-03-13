import { useCallback, useState } from 'react';

type GetBaseURIInput = {
    images: File[];
    metadata: File[];
};

type GetBaseURIResult = {
    baseURI: string;
};

export function useGetBaseURI() {
    const [isUploading, setIsUploading] = useState(false);

    const getBaseURI = useCallback(
        async (input: GetBaseURIInput): Promise<string> => {
            if (isUploading) {
                throw new Error('Upload already in progress.');
            }

            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
            const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

            if (!supabaseUrl || !supabaseAnonKey) {
                throw new Error('Supabase configuration missing');
            }

            setIsUploading(true);

            try {
                const formData = new FormData();

                input.images.forEach((file) => {
                    formData.append('images', file);
                });

                if (input.metadata.length > 0) {
                    formData.append('csv', input.metadata[0]!);
                }

                const response = await fetch(`${supabaseUrl}/functions/v1/bulk-csv-image-upload`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${supabaseAnonKey}`,
                        apikey: supabaseAnonKey,
                    },
                    body: formData,
                });

                if (!response.ok) {
                    throw new Error(`Upload failed: ${response.statusText}`);
                }

                const data = (await response.json()) as GetBaseURIResult;
                return data.baseURI;
            } finally {
                setIsUploading(false);
            }
        },
        [isUploading],
    );

    return {
        isUploading,
        getBaseURI,
    };
}
