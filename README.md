# SpendSense Backend

AI-ready spending intelligence backend and deterministic **Money Leak Detection** engine for college students.

## Architecture Overview

1. **React Frontend** authenticates users via **Supabase Auth** and sends `Authorization: Bearer <access_token>` to the Express API.
2. **Auth Middleware** (`src/middleware/auth.ts`) verifies the JWT using Supabase Auth (`getUser`) and creates a **user-scoped Supabase client** carrying that Bearer token.
3. **PostgreSQL + RLS** (`supabase/migrations/001_initial_schema.sql`) enforces Row-Level Security (`auth.uid() = user_id`) on every query, backed by explicit `user_id` filters in the service layer.
4. **Precision-Safe Math**: All INR values are stored and summed as **integer paise** (`1 INR = 100 paise`).
5. **Deterministic Money Leak Engine** (`src/engine/detectors.ts`) runs pure, testable functions over the user's expenses and budgets and returns structured JSON alerts with exact supporting transactions. (Future Gemini AI integration can consume these deterministic alerts to generate natural-language coaching without ever doing financial math in the LLM.)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and fill in your Supabase project URL and keys:
   ```bash
   cp .env.example .env
   ```
3. Apply `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor (or via `supabase db push`).
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Run tests and typecheck:
   ```bash
   npm run typecheck
   npm test
   ```

## Connecting the React Frontend

In your React app (using `@supabase/supabase-js`):
```ts
const { data: { session } } = await supabase.auth.getSession();

const response = await fetch('http://localhost:4000/api/leaks', {
  headers: {
    Authorization: `Bearer ${session?.access_token}`,
  },
});
```

Never put `SUPABASE_SERVICE_ROLE_KEY` in your React `.env` or frontend code.
