import assert from "node:assert/strict";
import test from "node:test";
import { decodeCursor, encodeCursor, parsePositiveBigInt, toReviewResponse } from "../src/reviews";
import { HttpError } from "../src/errors";

test("cursor encoding preserves BIGINT ids and timestamp ordering values", () => {
  const cursor = {
    id: 9_007_199_254_740_993n,
    createdAt: new Date("2026-01-15T10:30:00.000Z"),
    categoryId: 2n,
  };
  const encoded = encodeCursor(cursor);
  assert.deepEqual(decodeCursor(encoded, 2n), cursor);
});

test("cursor validation rejects malformed and cross-category cursors", () => {
  assert.throws(() => decodeCursor("not a cursor", 2n), HttpError);
  const encoded = encodeCursor({ id: 1n, createdAt: new Date("2026-01-01T00:00:00.000Z"), categoryId: 1n });
  assert.throws(() => decodeCursor(encoded, 2n), /does not belong/);
});

test("category ids accept only positive signed BIGINT decimal strings", () => {
  assert.equal(parsePositiveBigInt("9223372036854775807", "category_id"), 9_223_372_036_854_775_807n);
  for (const value of [undefined, "0", "-1", "1.2", "1x", ["1"]]) {
    assert.throws(() => parsePositiveBigInt(value, "category_id"), HttpError);
  }
});

test("review response serializes BIGINT fields locally and omits updated_at", () => {
  const response = toReviewResponse({
    id: 9_007_199_254_740_993n,
    text: null,
    stars: 5,
    review_id: "review-1",
    created_at: new Date("2026-01-15T10:30:00.000Z"),
    tone: "calm",
    sentiment: "neutral",
    category_id: 2n,
  });
  assert.deepEqual(response, {
    id: "9007199254740993",
    text: null,
    stars: 5,
    review_id: "review-1",
    created_at: "2026-01-15T10:30:00.000Z",
    tone: "calm",
    sentiment: "neutral",
    category_id: "2",
  });
  assert.equal("updated_at" in response, false);
});
