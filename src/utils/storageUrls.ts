import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * §11. Хувийн Storage bucket-ийн зурагт 10 минутын (600 сек) signed URL олгох.
 */
export const SIGNED_URL_TTL_SECONDS = 600;
const CACHE_SAFETY_MARGIN_MS = 30_000;

export type PrivatePhotoBucket = 'task-photos' | 'wish-photos';

interface CachedSignedUrl {
  signedUrl: string;
  expiresAtMs: number;
}

const PHOTO_OBJECT_PATH_RE =
  /^[0-9a-fA-F-]{36}\/[0-9a-fA-F-]{36}\/[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$/;

const signedUrlCache = new Map<string, CachedSignedUrl>();

export function isStorageObjectPath(value: string): boolean {
  if (!value || value.includes('..')) return false;
  if (
    value.startsWith('data:image/') ||
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('blob:') ||
    value.startsWith('/')
  ) {
    return false;
  }
  return PHOTO_OBJECT_PATH_RE.test(value);
}

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

export async function resolveSignedPhotoUrls(
  client: SupabaseClient,
  bucket: PrivatePhotoBucket,
  pathsOrUrls: string[],
  ttlSeconds = SIGNED_URL_TTL_SECONDS,
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  const now = Date.now();
  const missingPaths: string[] = [];

  for (const item of pathsOrUrls) {
    if (!item) continue;
    if (!isStorageObjectPath(item)) {
      resolved.set(item, item);
      continue;
    }

    const cacheKey = `${bucket}:${item}`;
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now + CACHE_SAFETY_MARGIN_MS) {
      resolved.set(item, cached.signedUrl);
    } else {
      missingPaths.push(item);
    }
  }

  const uniqueMissing = Array.from(new Set(missingPaths));
  if (uniqueMissing.length === 0) {
    return resolved;
  }

  const storageBucket = client.storage?.from?.(bucket);
  if (!storageBucket) {
    return resolved;
  }

  const expiresAtMs = now + ttlSeconds * 1000;

  if (typeof storageBucket.createSignedUrls === 'function') {
    const { data, error } = await storageBucket.createSignedUrls(
      uniqueMissing,
      ttlSeconds,
    );
    if (!error && Array.isArray(data)) {
      for (const entry of data) {
        if (entry.path && entry.signedUrl) {
          signedUrlCache.set(`${bucket}:${entry.path}`, {
            signedUrl: entry.signedUrl,
            expiresAtMs,
          });
          resolved.set(entry.path, entry.signedUrl);
        }
      }
    }
    return resolved;
  }

  if (typeof storageBucket.createSignedUrl === 'function') {
    await Promise.all(
      uniqueMissing.map(async (objPath) => {
        const { data, error } = await storageBucket.createSignedUrl(
          objPath,
          ttlSeconds,
        );
        if (!error && data?.signedUrl) {
          signedUrlCache.set(`${bucket}:${objPath}`, {
            signedUrl: data.signedUrl,
            expiresAtMs,
          });
          resolved.set(objPath, data.signedUrl);
        }
      }),
    );
  }

  return resolved;
}

export async function resolveSignedPhotoUrl(
  client: SupabaseClient,
  bucket: PrivatePhotoBucket,
  pathOrUrl: string | null,
  ttlSeconds = SIGNED_URL_TTL_SECONDS,
): Promise<string | null> {
  if (!pathOrUrl) return null;
  const map = await resolveSignedPhotoUrls(
    client,
    bucket,
    [pathOrUrl],
    ttlSeconds,
  );
  return map.get(pathOrUrl) ?? pathOrUrl;
}
