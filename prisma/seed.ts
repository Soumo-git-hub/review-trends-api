import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const dates = (day: number) => new Date(`2026-01-${String(day).padStart(2, "0")}T10:00:00.000Z`);

async function createReview(data: {
  reviewId: string;
  categoryId: bigint;
  stars: number;
  day: number;
  text?: string | null;
  tone?: string | null;
  sentiment?: string | null;
}) {
  await prisma.reviewHistory.create({
    data: {
      reviewId: data.reviewId,
      categoryId: data.categoryId,
      stars: data.stars,
      createdAt: dates(data.day),
      text: data.text === undefined ? "A customer review." : data.text,
      tone: data.tone,
      sentiment: data.sentiment,
    },
  });
}

async function main() {
  if ((await prisma.category.count()) > 0) {
    console.log("Seed skipped: categories already exist.");
    return;
  }

  const categoryData = [
    ["Product Quality", "Product quality reviews"],
    ["Customer Support", "Customer support reviews"],
    ["Delivery", "Delivery reviews"],
    ["Pricing", "Pricing reviews"],
    ["Usability", "Usability reviews"],
    ["Reliability", "Reliability reviews"],
    ["Empty Category", "A category without current reviews"],
  ] as const;
  const categories = [];
  for (const [name, description] of categoryData) {
    categories.push(await prisma.category.create({ data: { name, description } }));
  }

  const [product, support, delivery, pricing, usability, reliability] = categories;
  if (!product || !support || !delivery || !pricing || !usability || !reliability) {
    throw new Error("Seed category creation failed");
  }

  await createReview({ reviewId: "review-product-1", categoryId: product.id, stars: 3, day: 1 });
  await createReview({ reviewId: "review-product-1", categoryId: product.id, stars: 9, day: 2, tone: "pleased", sentiment: "positive" });
  await createReview({ reviewId: "review-product-2", categoryId: product.id, stars: 7, day: 3 });
  await createReview({ reviewId: "review-moved", categoryId: product.id, stars: 2, day: 4 });
  await createReview({ reviewId: "review-moved", categoryId: support.id, stars: 8, day: 5 });

  await createReview({ reviewId: "review-support-1", categoryId: support.id, stars: 10, day: 6, tone: "grateful", sentiment: "positive" });
  await createReview({ reviewId: "review-support-2", categoryId: support.id, stars: 6, day: 7, text: null });
  await createReview({ reviewId: "review-support-3", categoryId: support.id, stars: 5, day: 8, tone: "concerned" });

  for (let index = 1; index <= 40; index += 1) {
    await createReview({
      reviewId: `review-delivery-${String(index).padStart(2, "0")}`,
      categoryId: delivery.id,
      stars: (index % 10) + 1,
      day: 9 + Math.floor(index / 3),
      tone: index === 1 ? "satisfied" : null,
      sentiment: index === 1 ? "positive" : null,
    });
  }

  await createReview({ reviewId: "review-pricing-1", categoryId: pricing.id, stars: 6, day: 24 });
  await createReview({ reviewId: "review-pricing-2", categoryId: pricing.id, stars: 7, day: 25 });
  await createReview({ reviewId: "review-usability-1", categoryId: usability.id, stars: 8, day: 26 });
  await createReview({ reviewId: "review-usability-2", categoryId: usability.id, stars: 8, day: 27 });
  await createReview({ reviewId: "review-reliability-1", categoryId: reliability.id, stars: 4, day: 28 });

  console.log("Seed complete.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
