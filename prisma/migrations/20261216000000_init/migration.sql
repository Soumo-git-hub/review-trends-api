CREATE TABLE "category" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "review_history" (
    "id" BIGSERIAL NOT NULL,
    "text" VARCHAR(10000),
    "stars" INTEGER NOT NULL,
    "review_id" VARCHAR(255) NOT NULL,
    "tone" VARCHAR(255),
    "sentiment" VARCHAR(255),
    "category_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "review_history_stars_check" CHECK ("stars" BETWEEN 1 AND 10),
    CONSTRAINT "review_history_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "access_log" (
    "id" BIGSERIAL NOT NULL,
    "text" VARCHAR(255) NOT NULL,

    CONSTRAINT "access_log_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "category_name_key" ON "category"("name");
CREATE INDEX "review_history_review_id_created_at_id_idx" ON "review_history"("review_id", "created_at" DESC, "id" DESC);
