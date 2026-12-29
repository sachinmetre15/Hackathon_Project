import { createApp } from './createApp.js';
import { loadEnv } from './config/env.js';
import { createSupabaseClients } from './lib/supabase.js';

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

app.listen(env.PORT, () => {
  console.log(
    `SpendSense backend listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
  );
});
