import { useState } from 'react';
import { db } from '../lib/db';
import type { Asset } from '../lib/types';
import { v4 as uuidv4 } from 'uuid';

const generateId = () => uuidv4();

export const useAssetUploader = () => {
    const [uploading, setUploading] = useState(false);

    const processFile = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = error => reject(error);
        });
    };

    const uploadAsset = async (file: File, type: 'image' | 'audio'): Promise<string> => {
        setUploading(true);
        try {
            const base64 = await processFile(file);
            // Optional: Check size limit (e.g. 2MB)
            if (file.size > 2 * 1024 * 1024) {
                throw new Error("File too large. Max 2MB.");
            }

            const asset: Asset = {
                id: generateId(),
                data: base64,
                type,
                createdAt: Date.now()
            };

            await db.saveAsset(asset);
            return asset.id;
        } finally {
            setUploading(false);
        }
    };

    return { uploadAsset, uploading };
};
