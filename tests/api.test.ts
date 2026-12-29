import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/createApp.js';
import type { SupabaseClients } from '../src/lib/supabase.js';

interface Row extends Record<string, unknown> {
  id: string;
  user_id: string;
}

/**
 * Lightweight in-memory Supabase query mock enforcing user_id filtering
 * and unique(user_id, category, period) on budgets so API routes, validation,
 * auth, and ownership isolation can be tested without a live database.
 */
function createMockSupabaseClients(): SupabaseClients {
  const tables: Record<string, Row[]> = {
    expenses: [],
    budgets: [],
  };
  let seq = 1;

  const users: Record<string, { id: string; email: string }> = {
    'token-user-a': {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'studentA@college.edu',
    },
    'token-user-b': {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      email: 'studentB@college.edu',
    },
  };

  function makeBuilder(table: string, actingUserId: string) {
    const filters: Array<(row: Row) => boolean> = [
      (row) => row.user_id === actingUserId,
    ];
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> | null = null;
    let rangeBounds: [number, number] | null = null;

    const execute = async () => {
      const store = tables[table];

      if (op === 'insert' && payload) {
        if (table === 'budgets') {
          const dup = store.find(
            (r) =>
              r.user_id === payload!.user_id &&
              r.category === payload!.category &&
              r.period === payload!.period
          );
          if (dup) {
            return { data: null, error: { code: '23505', message: 'duplicate' }, count: null };
          }
        }
        const now = new Date().toISOString();
        const uuidTail = String(seq++).padStart(12, '0');
        const created: Row = {
          id: `00000000-0000-4000-8000-${uuidTail}`,
          created_at: now,
          updated_at: now,
          ...payload,
        } as Row;
        store.push(created);
        return { data: created, error: null, count: 1 };
      }

      const matched = store.filter((row) => filters.every((fn) => fn(row)));

      if (op === 'update' && payload) {
        if (matched.length === 0) {
          return { data: null, error: null, count: 0 };
        }
        const target = matched[0];
        if (table === 'budgets') {
          const nextCat = payload.category ?? target.category;
          const nextPeriod = payload.period ?? target.period;
          const dup = store.find(
            (r) =>
              r.id !== target.id &&
              r.user_id === target.user_id &&
              r.category === nextCat &&
              r.period === nextPeriod
          );
          if (dup) {
            return { data: null, error: { code: '23505', message: 'duplicate' }, count: null };
          }
        }
        Object.assign(target, payload, { updated_at: new Date().toISOString() });
        return { data: target, error: null, count: 1 };
      }

      if (op === 'delete') {
        if (matched.length === 0) {
          return { data: null, error: null, count: 0 };
        }
        const target = matched[0];
        tables[table] = store.filter((r) => r.id !== target.id);
        return { data: target, error: null, count: 1 };
      }

      const sliced = rangeBounds
        ? matched.slice(rangeBounds[0], rangeBounds[1] + 1)
        : matched;
      return { data: sliced, error: null, count: matched.length };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (data: Record<string, unknown>) => {
        op = 'insert';
        payload = data;
        return builder;
      },
      update: (data: Record<string, unknown>) => {
        op = 'update';
        payload = data;
        return builder;
      },
      delete: () => {
        op = 'delete';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return builder;
      },
      gte: (col: string, val: string) => {
        filters.push((row) => String(row[col]) >= val);
        return builder;
      },
      lte: (col: string, val: string) => {
        filters.push((row) => String(row[col]) <= val);
        return builder;
      },
      order: () => builder,
      range: (from: number, to: number) => {
        rangeBounds = [from, to];
        return builder;
      },
      single: async () => execute(),
      maybeSingle: async () => {
        const res = await execute();
        if (Array.isArray(res.data)) {
          return { ...res, data: res.data[0] ?? null };
        }
        return res;
      },
      then: (resolve: (val: unknown) => void, reject: (err: unknown) => void) =>
        execute().then(resolve, reject),
    };

    return builder;
  }

  return {
    async verifyToken(token: string) {
      return users[token] ?? null;
    },
    createUserClient(accessToken: string) {
      const user = users[accessToken];
      return {
        from: (table: string) => makeBuilder(table, user.id),
      } as never;
    },
  };
}

describe('SpendSense Express API', () => {
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    supabaseClients: createMockSupabaseClients(),
    receiptParserDeps: {
      extractTextFromImage: async () =>
        'Google Pay\nPaid to Hostel Canteen\n₹120\n29 Dec 2026\nUPI Ref: 987654321012',
    },
  });

  it('returns 200 on GET /health without auth', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/expenses');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('supports Expense CRUD, validation, and strict user isolation', async () => {
    // Create expense as User A
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        amount_inr: 45,
        category: 'Coffee',
        description: 'Cold Coffee',
        merchant: 'Campus Cafe',
        transaction_date: '2026-12-29',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.amount_paise).toBe(4500);
    expect(createRes.body.data.amount_inr).toBe(45);
    expect(createRes.body.data.category).toBe('coffee');
    const expenseId = createRes.body.data.id;

    // User B cannot read User A's expense (returns 404)
    const crossRead = await request(app)
      .get(`/api/expenses/${expenseId}`)
      .set('Authorization', 'Bearer token-user-b');
    expect(crossRead.status).toBe(404);

    // User A can update and delete
    const updateRes = await request(app)
      .patch(`/api/expenses/${expenseId}`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ amount_inr: 50 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.amount_paise).toBe(5000);

    const deleteRes = await request(app)
      .delete(`/api/expenses/${expenseId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(deleteRes.status).toBe(200);
  });

  it('prevents duplicate budgets for the same user, category, and period', async () => {
    const first = await request(app)
      .post('/api/budgets')
      .set('Authorization', 'Bearer token-user-a')
      .send({ category: 'snacks', amount_inr: 500, period: 'weekly' });
    expect(first.status).toBe(201);

    const duplicate = await request(app)
      .post('/api/budgets')
      .set('Authorization', 'Bearer token-user-a')
      .send({ category: 'snacks', amount_inr: 600, period: 'weekly' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
  });

  it('runs Money Leak Detection on user expenses and returns structured alerts', async () => {
    const items = [
      { amount_inr: 40, category: 'snacks', description: 'Coffee', transaction_date: '2026-12-25' },
      { amount_inr: 60, category: 'snacks', description: 'Snacks', transaction_date: '2026-12-26' },
      { amount_inr: 35, category: 'snacks', description: 'Cold drink', transaction_date: '2026-12-27' },
      { amount_inr: 50, category: 'snacks', description: 'Snacks', transaction_date: '2026-12-28' },
      { amount_inr: 45, category: 'snacks', description: 'Coffee', transaction_date: '2026-12-29' },
    ];

    for (const item of items) {
      await request(app)
        .post('/api/expenses')
        .set('Authorization', 'Bearer token-user-b')
        .send(item);
    }

    const leaksRes = await request(app)
      .get('/api/leaks?reference_date=2026-12-29')
      .set('Authorization', 'Bearer token-user-b');

    expect(leaksRes.status).toBe(200);
    expect(leaksRes.body.data.summary.total_alerts).toBeGreaterThanOrEqual(2);
    const smallAlert = leaksRes.body.data.alerts.find(
      (a: { detection_type: string }) => a.detection_type === 'frequent_small_purchases'
    );
    expect(smallAlert).toBeDefined();
    expect(smallAlert.total_amount_paise).toBe(23000);
    expect(smallAlert.total_amount_inr).toBe(230);
    expect(smallAlert.transaction_count).toBe(5);
  });

  it('returns 400 on invalid input payload', async () => {
    const res = await request(app)
      .post('/api/expenses')
      .set('Authorization', 'Bearer token-user-a')
      .send({ amount_inr: -20, category: '', transaction_date: 'not-a-date' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('parses payment screenshot data URL via POST /api/receipts/parse', async () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const res = await request(app)
      .post('/api/receipts/parse')
      .set('Authorization', 'Bearer token-user-a')
      .send({ image_data_url: tinyPng });

    expect(res.status).toBe(200);
    expect(res.body.data.amount_inr).toBe(120);
    expect(res.body.data.merchant).toBe('Hostel Canteen');
    expect(res.body.data.payment_app).toBe('GPay');
    expect(res.body.data.mode).toBe('UPI');
    expect(res.body.data.transaction_date).toBe('2026-12-29');
    expect(res.body.data.suggested_category).toBe('meals');
  });
});
