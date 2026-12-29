import express from 'express';
import { loadEnv } from './config/env.js';
import { createApp } from './createApp.js';
import { createSupabaseClients } from './lib/supabase.js';

const env = loadEnv();
const supabaseClients = createSupabaseClients(env);

const app = express();
app.use(
  createApp({
    corsOrigin: env.CORS_ORIGIN,
    supabaseClients,
    receiptParserDeps: {
      geminiApiKey: env.GEMINI_API_KEY,
    },
    publicConfig: {
      supabaseUrl: env.SUPABASE_URL,
      supabaseAnonKey: env.SUPABASE_ANON_KEY,
    },
  })
);

export default app;
