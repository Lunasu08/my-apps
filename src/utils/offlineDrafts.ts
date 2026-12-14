/**
 * §11. Сүлжээгүй үед даалгаврын зураг ба илгээлтийг IndexedDB-д хадгалах дараалал.
 * IndexedDB дэмжихгүй эсвэл хувийн горимд хязгаарлагдсан орчинд localStorage руу
 * аюулгүй fallback хийнэ.
 */

export interface OfflineSubmissionDraft {
  id: string;
  childId: string;
  taskId: string;
  taskTitleSnapshot: string;
  taskDate: string;
  photoUrls: string[];
  previousSubmissionId: string | null;
  createdAt: string;
}

export const OFFLINE_IDB_NAME = 'geriyn-baatar-offline-v1';
export const OFFLINE_IDB_VERSION = 1;
export const OFFLINE_IDB_STORE = 'submission_drafts';

const LEGACY_STORAGE_KEY = 'geriyn-baatar-offline-drafts-v1';

export function isIndexedDbAvailable(): boolean {
  return (
    typeof indexedDB !== 'undefined' &&
    typeof indexedDB.open === 'function'
  );
}

function generateDraftId(): string {
  return `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OFFLINE_IDB_NAME, OFFLINE_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_IDB_STORE)) {
        const store = db.createObjectStore(OFFLINE_IDB_STORE, { keyPath: 'id' });
        store.createIndex('by_child_id', 'childId', { unique: false });
        store.createIndex('by_created_at', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB нээж чадсангүй.'));
  });
}

function readLegacyDrafts(childId?: string): OfflineSubmissionDraft[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineSubmissionDraft[];
    if (!Array.isArray(parsed)) return [];
    return childId ? parsed.filter((d) => d.childId === childId) : parsed;
  } catch {
    return [];
  }
}

function writeLegacyDrafts(drafts: OfflineSubmissionDraft[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // Ignore quota errors on fallback storage
  }
}

/**
 * IndexedDB-ээс сүлжээгүй үед хадгалсан илгээлтүүдийг ачаална.
 * Хуучин localStorage ноорог байвал автоматаар IndexedDB рүү зөөнө.
 */
export async function loadOfflineDraftsAsync(
  childId?: string,
): Promise<OfflineSubmissionDraft[]> {
  if (!isIndexedDbAvailable()) {
    return readLegacyDrafts(childId);
  }

  try {
    const db = await openOfflineDb();
    try {
      // Хуучин localStorage нооргийг нэг удаа IndexedDB рүү шилжүүлнэ
      const legacy = readLegacyDrafts();
      if (legacy.length > 0) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
          const store = tx.objectStore(OFFLINE_IDB_STORE);
          for (const item of legacy) {
            store.put(item);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }

      const items = await new Promise<OfflineSubmissionDraft[]>(
        (resolve, reject) => {
          const tx = db.transaction(OFFLINE_IDB_STORE, 'readonly');
          const store = tx.objectStore(OFFLINE_IDB_STORE);
          const req = childId
            ? store.index('by_child_id').getAll(IDBKeyRange.only(childId))
            : store.getAll();
          req.onsuccess = () =>
            resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => reject(req.error);
        },
      );

      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } finally {
      db.close();
    }
  } catch {
    return readLegacyDrafts(childId);
  }
}

export async function saveOfflineDraftAsync(
  draft: Omit<OfflineSubmissionDraft, 'id' | 'createdAt'>,
): Promise<OfflineSubmissionDraft> {
  const next: OfflineSubmissionDraft = {
    ...draft,
    id: generateDraftId(),
    createdAt: new Date().toISOString(),
  };

  if (!isIndexedDbAvailable()) {
    const all = readLegacyDrafts();
    all.unshift(next);
    writeLegacyDrafts(all);
    return next;
  }

  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
        tx.objectStore(OFFLINE_IDB_STORE).put(next);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return next;
    } finally {
      db.close();
    }
  } catch {
    const all = readLegacyDrafts();
    all.unshift(next);
    writeLegacyDrafts(all);
    return next;
  }
}

export async function removeOfflineDraftAsync(draftId: string): Promise<void> {
  const remainingLegacy = readLegacyDrafts().filter((d) => d.id !== draftId);
  writeLegacyDrafts(remainingLegacy);

  if (!isIndexedDbAvailable()) {
    return;
  }

  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
        tx.objectStore(OFFLINE_IDB_STORE).delete(draftId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore cleanup errors
  }
}

// Синхрон хуучин дуудагчдад нийцтэй туслахууд
export function loadOfflineDrafts(childId?: string): OfflineSubmissionDraft[] {
  return readLegacyDrafts(childId);
}

export function saveOfflineDraft(
  draft: Omit<OfflineSubmissionDraft, 'id' | 'createdAt'>,
): OfflineSubmissionDraft {
  const next: OfflineSubmissionDraft = {
    ...draft,
    id: generateDraftId(),
    createdAt: new Date().toISOString(),
  };
  const all = readLegacyDrafts();
  all.unshift(next);
  writeLegacyDrafts(all);
  if (isIndexedDbAvailable()) {
    void saveOfflineDraftAsync(draft);
  }
  return next;
}

export function removeOfflineDraft(draftId: string): void {
  void removeOfflineDraftAsync(draftId);
}
