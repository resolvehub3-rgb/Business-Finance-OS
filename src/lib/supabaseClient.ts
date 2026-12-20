import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PublicAppConfig } from '../types/domain';

let cachedClient: SupabaseClient | null = null;
let cachedConfig: PublicAppConfig | null = null;
let cachedUrl = '';
let cachedKey = '';

export async function fetchPublicConfig(forceRefresh = false): Promise<PublicAppConfig> {
  if (cachedConfig && !forceRefresh) return cachedConfig;
  const response = await fetch('/api/config/public', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Failed to load application configuration.');
  }
  const data = (await response.json()) as PublicAppConfig;
  cachedConfig = data;
  return data;
}

export function getSupabaseClient(config: PublicAppConfig): SupabaseClient | null {
  if (!config.supabaseConfigured || !config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }
  if (cachedClient && cachedUrl === config.supabaseUrl && cachedKey === config.supabaseAnonKey) {
    return cachedClient;
  }
  cachedUrl = config.supabaseUrl;
  cachedKey = config.supabaseAnonKey;
  cachedClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'bfos-supabase-auth',
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
  return cachedClient;
}
