import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { HttpError } from "./errors";
import { classifyReview } from "./llm";

const MAX_BIGINT = 9_223_372_036_854_775_807n;
const PAGE_SIZE = 15;
const ENRICHMENT_CONCURRENCY = 3;

export type ReviewRow = {
  id: bigint;
  text: string | null;
  stars: number;
  review_id: string;
  created_at: Date;
  tone: string | null;
  sentiment: string | null;
  category_id: bigint;
};

export type ReviewCursor = {
  id: bigint;
  createdAt: Date;
  categoryId: bigint;
};

type TrendRow = {
  id: bigint;
  name: string;
  description: string;
  average_stars: number;
  total_reviews: bigint;
};

export function parsePositiveBigInt(value: unknown, field: string): bigint {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    throw new HttpError(400, `${field} must be a positive integer`);
  }
  try {
    const result = BigInt(value);
    if (result > MAX_BIGINT) {
      throw new HttpError(400, `${field} is out of range`);
    }
    return result;
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(400, `${field} must be a positive integer`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function encodeCursor(cursor: ReviewCursor): string {
  return Buffer.from(JSON.stringify({
    category_id: cursor.categoryId.toString(),
    created_at: cursor.createdAt.toISOString(),
    id: cursor.id.toString(),
  }), "utf8").toString("base64url");
}

export function decodeCursor(value: unknown, categoryId: bigint): ReviewCursor {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new HttpError(400, "cursor is malformed");
  }

  let parsed: unknown;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) {
      throw new Error("non-canonical cursor");
    }
    parsed = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new HttpError(400, "cursor is malformed");
  }

  if (!isRecord(parsed) || Object.keys(parsed).length !== 3 || typeof parsed.category_id !== "string" || typeof parsed.created_at !== "string" || typeof parsed.id !== "string") {
    throw new HttpError(400, "cursor is malformed");
  }

  const cursorCategoryId = parsePositiveBigInt(parsed.category_id, "cursor category_id");
  const cursorId = parsePositiveBigInt(parsed.id, "cursor id");
  if (cursorCategoryId !== categoryId) {
    throw new HttpError(400, "cursor does not belong to this category");
  }

  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(parsed.created_at)) {
    throw new HttpError(400, "cursor created_at is invalid");
  }
  const createdAt = new Date(parsed.created_at);
  if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== parsed.created_at) {
    throw new HttpError(400, "cursor created_at is invalid");
  }

  return { id: cursorId, createdAt, categoryId };
}

export async function getTrends(): Promise<TrendRow[]> {
  return prisma.$queryRaw<TrendRow[]>(Prisma.sql`
    WITH latest AS (
      SELECT DISTINCT ON (rh.review_id)
        rh.id,
        rh.stars,
        rh.category_id
      FROM review_history rh
      ORDER BY rh.review_id, rh.created_at DESC, rh.id DESC
    )
    SELECT
      c.id,
      c.name,
      c.description,
      AVG(latest.stars)::double precision AS average_stars,
      COUNT(*)::bigint AS total_reviews
    FROM latest
    JOIN category c ON c.id = latest.category_id
    GROUP BY c.id, c.name, c.description
    ORDER BY AVG(latest.stars) DESC, c.id ASC
    LIMIT 5
  `);
}

export async function getLatestReviews(categoryId: bigint, cursor?: ReviewCursor): Promise<ReviewRow[]> {
  const cursorFilter = cursor
    ? Prisma.sql`AND (latest.created_at < (${cursor.createdAt} AT TIME ZONE 'UTC') OR (latest.created_at = (${cursor.createdAt} AT TIME ZONE 'UTC') AND latest.id < ${cursor.id}))`
    : Prisma.empty;

  return prisma.$queryRaw<ReviewRow[]>(Prisma.sql`
    WITH latest AS (
      SELECT DISTINCT ON (rh.review_id)
        rh.id,
        rh.text,
        rh.stars,
        rh.review_id,
        rh.created_at,
        rh.tone,
        rh.sentiment,
        rh.category_id
      FROM review_history rh
      ORDER BY rh.review_id, rh.created_at DESC, rh.id DESC
    )
    SELECT
      latest.id,
      latest.text,
      latest.stars,
      latest.review_id,
      latest.created_at,
      latest.tone,
      latest.sentiment,
      latest.category_id
    FROM latest
    WHERE latest.category_id = ${categoryId}
    ${cursorFilter}
    ORDER BY latest.created_at DESC, latest.id DESC
    LIMIT ${PAGE_SIZE + 1}
  `);
}

async function enrichReview(row: ReviewRow): Promise<ReviewRow> {
  if (row.tone !== null && row.sentiment !== null) {
    return row;
  }

  const classification = await classifyReview({ text: row.text, stars: row.stars });
  if (row.tone === null) {
    await prisma.reviewHistory.updateMany({
      where: { id: row.id, tone: null },
      data: { tone: classification.tone },
    });
  }
  if (row.sentiment === null) {
    await prisma.reviewHistory.updateMany({
      where: { id: row.id, sentiment: null },
      data: { sentiment: classification.sentiment },
    });
  }
  return {
    ...row,
    tone: row.tone ?? classification.tone,
    sentiment: row.sentiment ?? classification.sentiment,
  };
}

export async function enrichReviews(rows: ReviewRow[]): Promise<ReviewRow[]> {
  const result: ReviewRow[] = [];
  for (let index = 0; index < rows.length; index += ENRICHMENT_CONCURRENCY) {
    const batch = rows.slice(index, index + ENRICHMENT_CONCURRENCY);
    result.push(...await Promise.all(batch.map(enrichReview)));
  }
  return result;
}

export function toTrendResponse(row: TrendRow) {
  return {
    id: row.id.toString(),
    name: row.name,
    description: row.description,
    average_stars: Number(row.average_stars),
    total_reviews: Number(row.total_reviews),
  };
}

export function toReviewResponse(row: ReviewRow) {
  return {
    id: row.id.toString(),
    text: row.text,
    stars: row.stars,
    review_id: row.review_id,
    created_at: row.created_at.toISOString(),
    tone: row.tone,
    sentiment: row.sentiment,
    category_id: row.category_id.toString(),
  };
}

export { PAGE_SIZE };
