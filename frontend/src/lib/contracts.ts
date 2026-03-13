const env = import.meta.env as Record<string, string | undefined>;

export const COLLECTION_FACTORY_ADDRESS = env.VITE_COLLECTION_FACTORY_ADDRESS ?? '';

export const MARKETPLACE_CONTRACT = env.VITE_MARKETPLACE_CONTRACT_ADDRESS ?? '';

export const PILL_CONTRACT_ADDRESS = env.VITE_PILL_CONTRACT_ADDRESS ?? '';
