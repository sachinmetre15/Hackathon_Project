import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppEnv } from '../config/env.js';

export interface SupabaseClients {
  verifyToken: (token: string) => Promise<{ id: string; email?: string } | null>;
  createUserClient: (accessToken: string) => SupabaseClient;
}

/**
 * Creates Supabase client helpers.
 * - Uses SUPABASE_ANON_KEY + user's Bearer JWT for all user data queries so PostgreSQL RLS is enforced.
 * - Never exposes SUPABASE_SERVICE_ROLE_KEY to clients.
 */
export function createSupabaseClients(env: AppEnv): SupabaseClients {
  const authClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return {
    async verifyToken(token: string) {
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data.user) {
        return null;
      }
      return {
        id: data.user.id,
        email: data.user.email,
      };
    },

    createUserClient(accessToken: string): SupabaseClient {
      return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      });
    },
  };
}
