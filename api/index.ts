import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createSupabaseClients } from '../src/lib/supabase.js';

const env = loadEnv();
const supabaseClients = createSupabaseClients(env);

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  supabaseClients,
  receiptParserDeps: {
    geminiApiKey: env.GEMINI_API_KEY,
  },
  publicConfig: {
    supabaseUrl: env.SUPABASE_URL,
    supabaseAnonKey: env.SUPABASE_ANON_KEY,
  },
});

export default app;
