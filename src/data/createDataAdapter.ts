import type { IDataAdapter } from '@/src/data/DataAdapter';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import { SupabaseDataAdapter } from '@/src/data/SupabaseDataAdapter';
import { getSupabaseClient, isSupabaseConfigured } from '@/src/lib/supabaseClient';

export type AdapterMode = 'demo' | 'supabase';

export function resolveInitialAdapterMode(): AdapterMode {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> })
    .env;
  const explicitMode = (env?.VITE_DATA_MODE ?? '').trim().toLowerCase();
  if (explicitMode === 'demo') {
    return 'demo';
  }
  if (explicitMode === 'supabase' && isSupabaseConfigured()) {
    return 'supabase';
  }
  return isSupabaseConfigured() ? 'supabase' : 'demo';
}

export function createDataAdapter(mode?: AdapterMode): IDataAdapter {
  const targetMode = mode ?? resolveInitialAdapterMode();
  if (targetMode === 'supabase') {
    const client = getSupabaseClient();
    if (client) {
      return new SupabaseDataAdapter(client);
    }
  }
  return new MockDataAdapter();
}
