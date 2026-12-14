import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { mn } from '@/src/i18n/mn';
import type {
  DataCatalog,
  DataSnapshot,
  IDataAdapter,
} from '@/src/data/DataAdapter';
import { createDataAdapter, type AdapterMode } from '@/src/data/createDataAdapter';
import { isSupabaseConfigured } from '@/src/lib/supabaseClient';

interface DataContextValue {
  adapter: IDataAdapter;
  adapterMode: AdapterMode;
  isSupabaseAvailable: boolean;
  switchAdapterMode: (mode: AdapterMode) => void;
  catalog: DataCatalog;
  snapshot: DataSnapshot | null;
  isLoading: boolean;
  error: string | null;
  isOffline: boolean;
  demoOfflineMode: boolean;
  setDemoOfflineMode: (offline: boolean) => void;
  isResetting: boolean;
  lastResetAt: string | null;
  reload: () => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

const defaultAdapter = createDataAdapter();

export function DataProvider({
  adapter: injectedAdapter,
  children,
}: {
  adapter?: IDataAdapter;
  children: React.ReactNode;
}) {
  const [activeAdapter, setActiveAdapter] = useState<IDataAdapter>(
    () => injectedAdapter ?? defaultAdapter,
  );
  const adapter = injectedAdapter ?? activeAdapter;
  const [snapshot, setSnapshot] = useState<DataSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [browserOffline, setBrowserOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [demoOfflineMode, setDemoOfflineMode] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [lastResetAt, setLastResetAt] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const next = await adapter.getSnapshot();
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setIsLoading(false);
    }
  }, [adapter]);

  useEffect(() => {
    let mounted = true;
    const initialLoad = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const next = await adapter.getSnapshot();
        if (mounted) {
          setSnapshot(next);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : mn.common.unknownError);
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };
    void initialLoad();

    const unsubscribe = adapter.subscribe(() => {
      void adapter
        .getSnapshot()
        .then((next) => {
          if (mounted) {
            setSnapshot(next);
            setError(null);
          }
        })
        .catch((err) => {
          if (mounted) {
            setError(err instanceof Error ? err.message : mn.common.unknownError);
          }
        });
    });

    const handleOnline = () => setBrowserOffline(false);
    const handleOffline = () => setBrowserOffline(true);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    return () => {
      mounted = false;
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [adapter]);

  const resetDemoData = async () => {
    setIsResetting(true);
    setError(null);
    try {
      const next = await adapter.resetDemoData();
      setSnapshot(next);
      setLastResetAt(next.generatedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setIsResetting(false);
    }
  };

  const isOffline = browserOffline || demoOfflineMode;

  const switchAdapterMode = useCallback((nextMode: AdapterMode) => {
    setActiveAdapter(createDataAdapter(nextMode));
  }, []);

  return (
    <DataContext.Provider
      value={{
        adapter,
        adapterMode: adapter.mode,
        isSupabaseAvailable: isSupabaseConfigured(),
        switchAdapterMode,
        catalog: adapter.getCatalog(),
        snapshot,
        isLoading,
        error,
        isOffline,
        demoOfflineMode,
        setDemoOfflineMode,
        isResetting,
        lastResetAt,
        reload: loadSnapshot,
        resetDemoData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error('useData must be used within DataProvider');
  }
  return ctx;
}
