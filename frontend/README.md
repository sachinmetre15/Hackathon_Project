# SpendSense static frontend

This page uses Supabase Auth for sign-in and calls the local Express API for expenses, monthly category budgets, and Money Leak Detector alerts.

## Local setup

1. From the repository root, copy the browser configuration template:

   ```powershell
   Copy-Item frontend\config.example.js frontend\config.js
   ```

2. Open `frontend/config.js` and set `supabaseUrl` to your Supabase Project URL and `supabaseAnonKey` to the project's publishable key (or legacy anon key). Never use a secret or service-role key in this file. `config.js` is ignored by Git.

3. Start the backend from the repository root in one PowerShell window:

   ```powershell
   npm.cmd run dev
   ```

4. Serve the HTML from a second PowerShell window at the origin allowed by the backend CORS setting:

   ```powershell
   py -m http.server 5173 --directory frontend
   ```

5. Open `http://localhost:5173`, create an account, confirm the email if Supabase asks, then sign in.

The page stores expenses and category budgets in Supabase through the authenticated API. Goals, extra funds, and quick presets remain browser-local for now. Payment method and impulse/essential tags are not part of the current backend schema.
