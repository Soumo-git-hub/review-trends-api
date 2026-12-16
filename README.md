# Reviews backend

This repository implements the two review read endpoints from the assignment. It uses Express, TypeScript, Prisma with PostgreSQL, BullMQ with Redis, and Groq for on-demand tone and sentiment enrichment.

## Prerequisites

- Node.js 20 or newer
- npm
- Docker Desktop (for local PostgreSQL and Redis)
- A Groq API key only when requesting a review page containing missing classifications

## Setup

```bash
copy .env.example .env
docker compose up -d
npm ci
npm run db:migrate
npm run db:seed
```

Set `GROQ_API_KEY` and `GROQ_MODEL` in `.env` before requesting rows that need classification. `openai/gpt-oss-20b` is the default example model; use a model enabled for the configured account that supports chat JSON mode.

```env
GROQ_API_KEY=...
GROQ_MODEL=...
```

Start the API and worker in separate terminals:

```bash
npm run dev
npm run worker
```

For compiled execution:

```bash
npm run build
npm start
npm run worker:start
```

The seed is deterministic and skips itself when any category already exists. It does not delete existing data.

## API

Trends:

```bash
curl "http://localhost:3000/reviews/trends"
```

```json
[
  {
    "id": "2",
    "name": "Customer Support",
    "description": "Customer support reviews",
    "average_stars": 8.5,
    "total_reviews": 12
  }
]
```

Reviews use a required positive BIGINT category ID and a page size of 15:

```bash
curl "http://localhost:3000/reviews/?category_id=1"
curl "http://localhost:3000/reviews/?category_id=1&cursor=CURSOR"
```

The response is:

```json
{
  "reviews": [
    {
      "id": "27",
      "text": "The support team was helpful and responsive.",
      "stars": 9,
      "review_id": "review-007",
      "created_at": "2026-01-15T10:30:00.000Z",
      "tone": "appreciative",
      "sentiment": "positive",
      "category_id": "2"
    }
  ],
  "next_cursor": null
}
```

The cursor is an opaque Base64URL JSON token containing the last record's `created_at`, `id`, and category ID. The database selects the newest row globally for each `review_id` before category filtering, cursor filtering, ordering, and pagination. This prevents an older category assignment from reappearing after a review changes category. Subsequent pages observe current database state; ordinary keyset pagination does not provide a cross-request snapshot.

BIGINT IDs are serialized as decimal strings. Timestamps are ISO 8601 strings. The category trend average is an unrounded database average used for ranking.

The only review-history index is `(review_id, created_at DESC, id DESC)`, which matches the PostgreSQL `DISTINCT ON` ordering used to select each review's latest version. A category-leading index was not added because category filtering intentionally happens after global deduplication; it should be reconsidered only after an execution plan shows a measurable benefit.

## Background logging and classification

Each valid request first submits an exact access-log string to the `access-logs` BullMQ queue. The HTTP request waits for Redis to acknowledge the job, but not for the worker's PostgreSQL insert. Run the worker separately with `npm run worker`. BullMQ is at-least-once, so the prescribed `AccessLog` schema does not provide a strict exactly-once insertion guarantee.

Only returned review rows are classified. Existing values are reused; missing values are requested from Groq and conditionally persisted on that history row. The sixteenth lookahead row is never classified. If required LLM configuration or the provider is unavailable, the review request returns an upstream error rather than fabricated values. Trends never call the LLM. Groq is used as the LLM provider for tone and sentiment classification through its OpenAI-compatible API and the existing OpenAI client library.

## Verification

```bash
npm run typecheck
npm run build
npm test
```

`npm test` runs focused cursor, validation, and BIGINT serialization tests. Full database/Redis smoke testing requires the local Docker services and a configured database. No GitHub repository is published or pushed by this workspace.
