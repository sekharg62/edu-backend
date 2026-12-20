-- CreateEnum
CREATE TYPE "CalendarEventType" AS ENUM ('HOLIDAY', 'EVENT_DAY', 'WORKING_DAY', 'INFO');

-- CreateTable
CREATE TABLE "weekly_off_rules" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "days" "Weekday"[],
    "saturday_weeks" INTEGER[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weekly_off_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "type" "CalendarEventType" NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "grade_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "follows_day" "Weekday",
    "description" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "weekly_off_rules_school_id_academic_year_id_idx" ON "weekly_off_rules"("school_id", "academic_year_id");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_off_rules_academic_year_id_effective_from_key" ON "weekly_off_rules"("academic_year_id", "effective_from");

-- CreateIndex
CREATE INDEX "calendar_events_school_id_academic_year_id_start_date_idx" ON "calendar_events"("school_id", "academic_year_id", "start_date");

-- AddForeignKey
ALTER TABLE "weekly_off_rules" ADD CONSTRAINT "weekly_off_rules_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_off_rules" ADD CONSTRAINT "weekly_off_rules_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ───────────── Hand-written rules ─────────────
ALTER TABLE "weekly_off_rules"
  ADD CONSTRAINT "weekly_off_rules_lists_present" CHECK ("days" IS NOT NULL AND "saturday_weeks" IS NOT NULL),
  ADD CONSTRAINT "weekly_off_rules_saturday_weeks_valid" CHECK ("saturday_weeks" <@ ARRAY[1,2,3,4,5]);

ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_dates_ordered" CHECK ("end_date" >= "start_date"),
  ADD CONSTRAINT "calendar_events_grade_ids_present" CHECK ("grade_ids" IS NOT NULL),
  ADD CONSTRAINT "calendar_events_title_present" CHECK (length(btrim("title")) > 0),
  -- follows_day is set exactly for extra working days
  ADD CONSTRAINT "calendar_events_follows_day_only_for_working" CHECK (("type" = 'WORKING_DAY') = ("follows_day" IS NOT NULL));

-- Block Supabase's REST API; the backend connects as postgres and is unaffected.
ALTER TABLE "weekly_off_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;
