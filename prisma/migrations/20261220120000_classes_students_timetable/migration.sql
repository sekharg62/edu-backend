-- CreateEnum
CREATE TYPE "Weekday" AS ENUM ('MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN');

-- DropForeignKey
ALTER TABLE "class_subjects" DROP CONSTRAINT "class_subjects_class_id_fkey";

-- DropForeignKey
ALTER TABLE "class_subjects" DROP CONSTRAINT "class_subjects_subject_id_fkey";

-- DropForeignKey
ALTER TABLE "class_subjects" DROP CONSTRAINT "class_subjects_teacher_id_fkey";

-- DropForeignKey
ALTER TABLE "classes" DROP CONSTRAINT "classes_academic_year_id_fkey";

-- DropForeignKey
ALTER TABLE "classes" DROP CONSTRAINT "classes_class_teacher_id_fkey";

-- DropForeignKey
ALTER TABLE "students" DROP CONSTRAINT "students_class_id_fkey";

-- DropIndex
DROP INDEX "classes_academic_year_id_name_section_key";

-- DropIndex
DROP INDEX "students_school_id_guardian_mobile_idx";

-- AlterTable
ALTER TABLE "classes" DROP COLUMN "display_order",
DROP COLUMN "name",
ADD COLUMN     "grade_id" UUID NOT NULL,
ADD COLUMN     "room" TEXT;

-- AlterTable
ALTER TABLE "students" DROP COLUMN "guardian_mobile",
DROP COLUMN "guardian_name",
DROP COLUMN "guardian_relation",
ADD COLUMN     "blood_group" TEXT,
ADD COLUMN     "previous_school" TEXT;

-- CreateTable
CREATE TABLE "grades" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "display_order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guardians" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "relation" "GuardianRelation" NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "occupation" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guardians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "periods" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_time" TIME(0) NOT NULL,
    "end_time" TIME(0) NOT NULL,
    "display_order" INTEGER NOT NULL,
    "is_break" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetable_entries" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "day" "Weekday" NOT NULL,
    "period_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "teacher_id" UUID,
    "room" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "timetable_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "grades_school_id_display_order_idx" ON "grades"("school_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "grades_school_id_name_key" ON "grades"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "grades_school_id_id_key" ON "grades"("school_id", "id");

-- CreateIndex
CREATE INDEX "guardians_student_id_idx" ON "guardians"("student_id");

-- CreateIndex
CREATE INDEX "guardians_school_id_mobile_idx" ON "guardians"("school_id", "mobile");

-- CreateIndex
CREATE INDEX "periods_school_id_display_order_idx" ON "periods"("school_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "periods_school_id_name_key" ON "periods"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "periods_school_id_id_key" ON "periods"("school_id", "id");

-- CreateIndex
CREATE INDEX "timetable_entries_school_id_teacher_id_day_idx" ON "timetable_entries"("school_id", "teacher_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_entries_class_id_day_period_id_key" ON "timetable_entries"("class_id", "day", "period_id");

-- CreateIndex
CREATE UNIQUE INDEX "academic_years_school_id_id_key" ON "academic_years"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "classes_academic_year_id_grade_id_section_key" ON "classes"("academic_year_id", "grade_id", "section");

-- CreateIndex
CREATE UNIQUE INDEX "classes_school_id_id_key" ON "classes"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "students_class_id_roll_no_key" ON "students"("class_id", "roll_no");

-- CreateIndex
CREATE UNIQUE INDEX "students_school_id_id_key" ON "students"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_school_id_id_key" ON "subjects"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_school_id_id_key" ON "users"("school_id", "id");

-- AddForeignKey
ALTER TABLE "grades" ADD CONSTRAINT "grades_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_grade_id_fkey" FOREIGN KEY ("school_id", "grade_id") REFERENCES "grades"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_class_teacher_id_fkey" FOREIGN KEY ("school_id", "class_teacher_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periods" ADD CONSTRAINT "periods_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_period_id_fkey" FOREIGN KEY ("school_id", "period_id") REFERENCES "periods"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────────────────────────────────────────────────────
-- Hand-written additions (Prisma can't express these)
-- ───────────────────────────────────────────────────────────

-- A teacher can't be in two classes in the same period
CREATE UNIQUE INDEX "timetable_entries_teacher_slot_key"
  ON "timetable_entries" ("academic_year_id", "teacher_id", "day", "period_id")
  WHERE "teacher_id" IS NOT NULL;

-- Only one primary guardian per student
CREATE UNIQUE INDEX "guardians_one_primary_per_student"
  ON "guardians" ("student_id") WHERE "is_primary";

-- Sanity checks
ALTER TABLE "grades"    ADD CONSTRAINT "grades_display_order_check" CHECK ("display_order" >= 0);
ALTER TABLE "periods"   ADD CONSTRAINT "periods_times_check" CHECK ("end_time" > "start_time");
ALTER TABLE "periods"   ADD CONSTRAINT "periods_display_order_check" CHECK ("display_order" >= 0);
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_mobile_check" CHECK ("mobile" ~ '^[6-9][0-9]{9}$');

-- Block Supabase's public REST API on every new table
ALTER TABLE "grades"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "guardians"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "periods"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "timetable_entries" ENABLE ROW LEVEL SECURITY;
