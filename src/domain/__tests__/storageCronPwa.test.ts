import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_UPLOAD_PHOTO_BYTES,
  detectImageMimeFromMagicBytes,
  validateDataUrlImage,
} from '@/src/utils/camera';
import {
  SIGNED_URL_TTL_SECONDS,
  clearSignedUrlCache,
  isStorageObjectPath,
  resolveSignedPhotoUrls,
} from '@/src/utils/storageUrls';
import {
  OFFLINE_IDB_NAME,
  OFFLINE_IDB_STORE,
} from '@/src/utils/offlineDrafts';
import { urlBase64ToUint8Array } from '@/src/hooks/usePushNotifications';

const ROOT_DIR = process.cwd();
const CRON_SQL = fs.readFileSync(
  path.join(
    ROOT_DIR,
    'supabase/migrations/202612100006_cron_push_and_storage.sql',
  ),
  'utf8',
);
const PURGE_FN = fs.readFileSync(
  path.join(ROOT_DIR, 'supabase/functions/purge-old-photos/index.ts'),
  'utf8',
);
const VITE_CFG = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
const PUSH_SW = fs.readFileSync(
  path.join(ROOT_DIR, 'public/push-sw.js'),
  'utf8',
);

const FAM_UUID = '11111111-1111-4111-8111-111111111111';
const CHILD_UUID = '22222222-2222-4222-8222-222222222222';

describe('§11 / §12 / PWA: Storage, 10 мин signed URL, IndexedDB, purge-old-photos, pg_cron ба PWA (Алхам 13)', () => {
  it('MIME, magic bytes ба 5MB хэмжээний шалгалт хуурамч файлыг хааж жинхэнэ зургийг зөвшөөрнө', () => {
    expect(ALLOWED_PHOTO_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
    expect(MAX_UPLOAD_PHOTO_BYTES).toBe(5 * 1024 * 1024);

    const jpegBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const fakeSvgBytes = new TextEncoder().encode('<svg><script></script></svg>');

    expect(detectImageMimeFromMagicBytes(jpegBytes)).toBe('image/jpeg');
    expect(detectImageMimeFromMagicBytes(pngBytes)).toBe('image/png');
    expect(detectImageMimeFromMagicBytes(webpBytes)).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(fakeSvgBytes)).toBeNull();

    const validJpegDataUrl = `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`;
    const validated = validateDataUrlImage(validJpegDataUrl);
    expect(validated.mimeType).toBe('image/jpeg');

    // SVG агуулгыг image/jpeg гэж хуурамчаар илгээсэн үед алдаа шиднэ
    const spoofedDataUrl = `data:image/jpeg;base64,${Buffer.from(fakeSvgBytes).toString('base64')}`;
    expect(() => validateDataUrlImage(spoofedDataUrl)).toThrow();
    expect(() => validateDataUrlImage('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
  });

  it('Хувийн Storage замд яг 10 минутын (600 сек) signed URL олгож кэшлэнэ', async () => {
    expect(SIGNED_URL_TTL_SECONDS).toBe(600);
    clearSignedUrlCache();

    const validPath = `${FAM_UUID}/${CHILD_UUID}/proof_01.jpg`;
    expect(isStorageObjectPath(validPath)).toBe(true);
    expect(isStorageObjectPath('../escape/file.jpg')).toBe(false);
    expect(isStorageObjectPath('https://example.com/a.jpg')).toBe(false);
    expect(isStorageObjectPath('data:image/jpeg;base64,abc')).toBe(false);

    const createSignedUrls = vi.fn(async (paths: string[], ttl: number) => ({
      data: paths.map((p) => ({
        path: p,
        signedUrl: `https://storage.local/object/sign/task-photos/${p}?ttl=${ttl}`,
      })),
      error: null,
    }));

    const client = {
      storage: {
        from: () => ({ createSignedUrls }),
      },
    } as unknown as SupabaseClient;

    const first = await resolveSignedPhotoUrls(client, 'task-photos', [
      validPath,
      'data:image/jpeg;base64,demo',
    ]);
    expect(first.get(validPath)).toContain('ttl=600');
    expect(first.get('data:image/jpeg;base64,demo')).toBe(
      'data:image/jpeg;base64,demo',
    );
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith([validPath], 600);

    // Хоёр дахь дуудалт TTL кэшээс шууд буцаана
    const second = await resolveSignedPhotoUrls(client, 'task-photos', [
      validPath,
    ]);
    expect(second.get(validPath)).toContain('ttl=600');
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it('Сүлжээгүй үеийн ноорог хадгалах IndexedDB тохиргоо ба VAPID хөрвүүлэлт бэлэн байна', () => {
    expect(OFFLINE_IDB_NAME).toBe('geriyn-baatar-offline-v1');
    expect(OFFLINE_IDB_STORE).toBe('submission_drafts');

    const decoded = urlBase64ToUint8Array('SGVsbG8tV29ybGRf');
    expect(decoded.length).toBeGreaterThan(0);
  });

  it('Edge Function «purge-old-photos» нь хатуу cron эрх шалгаж, task-photos bucket-аас багцаар устгана', () => {
    expect(PURGE_FN).toContain("Deno.env.get('CRON_SECRET')");
    expect(PURGE_FN).toContain("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
    expect(PURGE_FN).toContain('constantTimeEquals');
    expect(PURGE_FN).toContain("'purge_old_photos'");
    expect(PURGE_FN).toContain(".from('task-photos')");
    expect(PURGE_FN).toContain('.remove(batch)');
    expect(PURGE_FN).not.toContain("'Access-Control-Allow-Origin': '*'");
  });

  it('§12-ын бүх 5 pg_cron ажил (03:00, 06:00, 08:00, 09:00, 21:00 UB) яг зөв UTC цагтай бүртгэгдсэн', () => {
    // Asia/Ulaanbaatar (UTC+8, no DST) -> UTC хөрвүүлэлт
    expect(CRON_SQL).toContain("'geriimbaatar_purge_old_photos_03ub'");
    expect(CRON_SQL).toContain("'0 19 * * *'"); // 03:00 UB

    expect(CRON_SQL).toContain("'geriimbaatar_close_pending_days_06ub'");
    expect(CRON_SQL).toContain("'0 22 * * *'"); // 06:00 UB

    expect(CRON_SQL).toContain("'geriimbaatar_morning_reminders_08ub'");
    expect(CRON_SQL).toContain("'0 0 * * *'"); // 08:00 UB

    expect(CRON_SQL).toContain("'geriimbaatar_auto_confirm_and_remind_09ub'");
    expect(CRON_SQL).toContain("'0 1 * * *'"); // 09:00 UB

    expect(CRON_SQL).toContain("'geriimbaatar_evening_review_reminder_21ub'");
    expect(CRON_SQL).toContain("'0 13 * * *'"); // 21:00 UB

    // Private Storage + Push subscriptions RLS + SECURITY DEFINER search_path
    expect(CRON_SQL).toContain('public = false');
    expect(CRON_SQL).toContain('CREATE TABLE IF NOT EXISTS public.push_subscriptions');
    expect(CRON_SQL).toContain(
      'ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY',
    );
    expect(CRON_SQL).toContain(
      'REVOKE SELECT ON public.push_subscriptions FROM anon, authenticated',
    );

    const noComments = CRON_SQL.replace(/--.*$/gm, '');
    const secDefBlocks = noComments.split('SECURITY DEFINER').slice(1);
    expect(secDefBlocks.length).toBeGreaterThanOrEqual(5);
    for (const block of secDefBlocks) {
      expect(block.slice(0, 120)).toContain('SET search_path = public, pg_temp');
    }
  });

  it('PWA manifest, жинхэнэ PNG иконууд, iOS apple-touch-icon болон Push SW бүрэн тохируулагдсан', () => {
    expect(VITE_CFG).toContain('VitePWA(');
    expect(VITE_CFG).toContain("id: '/'");
    expect(VITE_CFG).toContain("start_url: '/'");
    expect(VITE_CFG).toContain("scope: '/'");
    expect(VITE_CFG).toContain("display: 'standalone'");
    expect(VITE_CFG).toContain("short_name: 'Гэр Баатар'");
    expect('Гэр Баатар'.length).toBeLessThanOrEqual(12);
    expect(VITE_CFG).toContain("purpose: 'any'");
    expect(VITE_CFG).toContain("purpose: 'maskable'");
    expect(VITE_CFG).toContain("importScripts: ['/push-sw.js']");
    expect(VITE_CFG).toContain("handler: 'NetworkOnly'");
    expect(VITE_CFG).toContain('enabled: true');

    expect(INDEX_HTML).toContain(
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
    );
    expect(INDEX_HTML).toContain('name="theme-color"');
    expect(INDEX_HTML).toContain('name="apple-mobile-web-app-capable"');

    // 4 PNG икон бүгд жинхэнэ PNG magic bytes-тай байх ёстой
    const requiredPngs = [
      'public/pwa-192x192.png',
      'public/pwa-512x512.png',
      'public/pwa-maskable-512x512.png',
      'public/apple-touch-icon.png',
    ];
    for (const rel of requiredPngs) {
      const fullPath = path.join(ROOT_DIR, rel);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(detectImageMimeFromMagicBytes(new Uint8Array(buf))).toBe(
        'image/png',
      );
    }

    // Service Worker Push + Notification click handler
    expect(PUSH_SW).toContain("addEventListener('push'");
    expect(PUSH_SW).toContain("addEventListener('notificationclick'");
    expect(PUSH_SW).toContain('showNotification');
  });
});
