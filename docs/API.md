# SpendSense API Documentation

Base URL (local): `http://localhost:4000`

## Authentication

All `/api/*` endpoints require a Supabase Auth JWT access token:

```http
Authorization: Bearer <supabase_access_token>
```

## Currency Units

- **API Input**: `amount_inr` as a positive number with at most 2 decimal places (e.g., `45` or `45.50`).
- **Storage & Internal Math**: Integer paise (`amount_paise`, where `1 INR = 100 paise`) to guarantee deterministic, precision-safe arithmetic.
- **API Output**: Both `amount_paise` (integer) and `amount_inr` (number), plus `currency: "INR"`.

---

## Health Check

### `GET /`

Returns basic service information and links to the health check and API route groups. This endpoint does not require authentication.

```json
{
  "service": "spendsense-backend",
  "status": "ok",
  "message": "SpendSense API is running.",
  "health": "/health",
  "api": ["/api/expenses", "/api/budgets", "/api/leaks"]
}
```

### `GET /health`

```json
{
  "status": "ok",
  "service": "spendsense-backend",
  "timestamp": "2026-12-29T05:45:00.000Z"
}
```

---

## Expenses

### `POST /api/expenses`

Create a new expense.

**Request:**
```json
{
  "amount_inr": 45,
  "category": "snacks",
  "description": "Coffee",
  "merchant": "Campus Cafe",
  "transaction_date": "2026-12-29"
}
```

**Response (`201 Created`):**
```json
{
  "data": {
    "id": "c7f1c2e4-1234-4567-89ab-0123456789ab",
    "user_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "amount_paise": 4500,
    "amount_inr": 45,
    "currency": "INR",
    "category": "snacks",
    "description": "Coffee",
    "merchant": "Campus Cafe",
    "transaction_date": "2026-12-29",
    "created_at": "2026-12-29T05:45:00.000Z",
    "updated_at": "2026-12-29T05:45:00.000Z"
  }
}
```

### `GET /api/expenses`

List authenticated user's expenses with optional filters:
- `category` (string)
- `start_date` (`YYYY-MM-DD`)
- `end_date` (`YYYY-MM-DD`)
- `limit` (1..200, default `50`)
- `offset` (>= 0, default `0`)

**Example:** `GET /api/expenses?category=snacks&start_date=2026-12-23&end_date=2026-12-29`

**Response (`200 OK`):**
```json
{
  "data": [
    {
      "id": "c7f1c2e4-1234-4567-89ab-0123456789ab",
      "user_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "amount_paise": 4500,
      "amount_inr": 45,
      "currency": "INR",
      "category": "snacks",
      "description": "Coffee",
      "merchant": "Campus Cafe",
      "transaction_date": "2026-12-29",
      "created_at": "2026-12-29T05:45:00.000Z",
      "updated_at": "2026-12-29T05:45:00.000Z"
    }
  ],
  "meta": {
    "total": 1,
    "limit": 50,
    "offset": 0
  }
}
```

### `GET /api/expenses/:id`
Returns `200 OK` with `{ "data": { ... } }` or `404 Not Found`.

### `PATCH /api/expenses/:id`
Partial update of `amount_inr`, `category`, `description`, `merchant`, `transaction_date`. Returns `200 OK`.

### `DELETE /api/expenses/:id`
Deletes the expense and returns `200 OK` with `{ "data": { "id": "..." } }`.

---

## Budgets

### `POST /api/budgets`

**Request:**
```json
{
  "category": "snacks",
  "amount_inr": 500,
  "period": "weekly"
}
```

**Response (`201 Created`):**
```json
{
  "data": {
    "id": "d8e2d3f5-1234-4567-89ab-0123456789ab",
    "user_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "category": "snacks",
    "amount_paise": 50000,
    "amount_inr": 500,
    "currency": "INR",
    "period": "weekly",
    "created_at": "2026-12-29T05:45:00.000Z",
    "updated_at": "2026-12-29T05:45:00.000Z"
  }
}
```

Duplicate `(user_id, category, period)` returns `409 Conflict`.

### `GET /api/budgets`
Optional query filters: `category`, `period` (`weekly` | `monthly`).

### `GET /api/budgets/:id`, `PATCH /api/budgets/:id`, `DELETE /api/budgets/:id`
Standard single-resource read, partial update, and delete.

---

## Money Leak Detection

### `GET /api/leaks`
Optional query parameters:
- `reference_date` (`YYYY-MM-DD`, defaults to today UTC)
- `window_days` (1..90)

### `POST /api/leaks/analyze`
Run detection with optional custom threshold overrides.

**Request:**
```json
{
  "reference_date": "2026-12-29",
  "config": {
    "frequentSmallPurchases": {
      "maxSingleAmountPaise": 10000,
      "minOccurrences": 3,
      "minCombinedAmountPaise": 15000,
      "windowDays": 7
    }
  }
}
```

**Response (`200 OK`):**
```json
{
  "data": {
    "reference_date": "2026-12-29",
    "config_used": {
      "frequentSmallPurchases": {
        "maxSingleAmountPaise": 10000,
        "minOccurrences": 3,
        "minCombinedAmountPaise": 15000,
        "windowDays": 7
      },
      "categoryOverspending": { "minExcessPercentage": 0 },
      "unusualSpendingIncrease": {
        "periodDays": 7,
        "minIncreaseRatio": 1.5,
        "minIncreaseAmountPaise": 20000,
        "minBaselineAmountPaise": 10000,
        "minBaselineTransactions": 2
      },
      "repeatedSpendingPatterns": { "windowDays": 7, "minOccurrences": 3 }
    },
    "summary": {
      "total_alerts": 2,
      "by_type": {
        "frequent_small_purchases": 1,
        "category_overspending": 0,
        "unusual_spending_increase": 0,
        "repeated_spending_patterns": 1
      }
    },
    "alerts": [
      {
        "id": "leak_a1b2c3d4e5f60718",
        "detection_type": "frequent_small_purchases",
        "category": "snacks",
        "period": { "start": "2026-12-23", "end": "2026-12-29" },
        "total_amount_paise": 23000,
        "total_amount_inr": 230,
        "currency": "INR",
        "transaction_count": 5,
        "supporting_transactions": [
          {
            "id": "...",
            "amount_paise": 4500,
            "amount_inr": 45,
            "category": "snacks",
            "description": "Coffee",
            "merchant": "Campus Cafe",
            "transaction_date": "2026-12-29"
          }
        ],
        "rule_used": {
          "max_single_amount_inr": 100,
          "min_occurrences": 3,
          "min_combined_amount_inr": 150,
          "window_days": 7
        },
        "explanation": "Recorded 5 purchases of ₹100.00 or less between 2026-12-23 and 2026-12-29, totaling ₹230.00."
      }
    ]
  }
}
```

## Error Format

All errors return a consistent JSON structure without internal stack traces or database details:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request payload or query parameters",
    "details": [
      { "path": "amount_inr", "message": "amount_inr must be greater than 0" }
    ]
  }
}
```
