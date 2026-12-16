import express, { type NextFunction, type Request, type Response } from "express";
import { HttpError } from "./errors";
import { enqueueAccessLog } from "./queue";
import {
  decodeCursor,
  encodeCursor,
  enrichReviews,
  getLatestReviews,
  getTrends,
  PAGE_SIZE,
  parsePositiveBigInt,
  toReviewResponse,
  toTrendResponse,
} from "./reviews";

function statusCodeOf(error: unknown): number | undefined {
  if (!(error instanceof Error) || !("statusCode" in error)) {
    return undefined;
  }
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

export function createApp() {
  const app = express();

  app.get("/reviews/trends", async (_request, response, next) => {
    try {
      await enqueueAccessLog("GET /reviews/trends");
      const trends = await getTrends();
      response.status(200).json(trends.map(toTrendResponse));
    } catch (error) {
      next(error);
    }
  });

  const reviewsHandler = async (request: Request, response: Response, next: NextFunction) => {
    try {
      const categoryId = parsePositiveBigInt(request.query.category_id, "category_id");
      const cursorValue = request.query.cursor;
      if (cursorValue !== undefined && typeof cursorValue !== "string") {
        throw new HttpError(400, "cursor must be a single value");
      }
      const cursor = cursorValue === undefined ? undefined : decodeCursor(cursorValue, categoryId);

      await enqueueAccessLog(`GET /reviews/?category_id=${categoryId.toString()}`);
      const rows = await getLatestReviews(categoryId, cursor);
      const page = rows.slice(0, PAGE_SIZE);
      const last = page.at(-1);
      const nextCursor = rows.length > PAGE_SIZE && last
        ? encodeCursor({ id: last.id, createdAt: last.created_at, categoryId })
        : null;
      const enriched = await enrichReviews(page);

      response.status(200).json({
        reviews: enriched.map(toReviewResponse),
        next_cursor: nextCursor,
      });
    } catch (error) {
      next(error);
    }
  };

  app.get("/reviews", reviewsHandler);
  app.get("/reviews/", reviewsHandler);

  app.use((_request, response) => {
    response.status(404).json({ error: "route not found" });
  });

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    const statusCode = statusCodeOf(error);
    if (statusCode !== undefined && error instanceof Error) {
      response.status(statusCode).json({ error: error.message });
      return;
    }
    response.status(500).json({ error: "internal server error" });
  });

  return app;
}
