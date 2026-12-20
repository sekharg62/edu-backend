-- CreateEnum
CREATE TYPE "ExamKind" AS ENUM ('SCHOOL_EXAM', 'CLASS_TEST');

-- CreateEnum
CREATE TYPE "ExamStatus" AS ENUM ('DRAFT', 'OPEN', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "MarkSheetStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'SENT_BACK', 'APPROVED');

-- DropForeignKey
ALTER TABLE "exams" DROP CONSTRAINT "exams_academic_year_id_fkey";

-- DropForeignKey
ALTER TABLE "marks" DROP CONSTRAINT "marks_exam_id_fkey";

-- DropForeignKey
ALTER TABLE "marks" DROP CONSTRAINT "marks_student_id_fkey";

-- DropForeignKey
ALTER TABLE "marks" DROP CONSTRAINT "marks_subject_id_fkey";

-- DropIndex
DROP INDEX "exams_academic_year_id_name_key";

-- DropIndex
DROP INDEX "exams_school_id_academic_year_id_idx";

-- DropIndex
DROP INDEX "marks_exam_id_student_id_subject_id_key";

-- AlterTable
ALTER TABLE "exams" DROP COLUMN "is_published",
ADD COLUMN     "calendar_event_id" UUID,
ADD COLUMN     "counts_in_result" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "kind" "ExamKind" NOT NULL,
ADD COLUMN     "pass_percent" INTEGER NOT NULL DEFAULT 33,
ADD COLUMN     "published_at" TIMESTAMP(3),
ADD COLUMN     "status" "ExamStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "marks" DROP COLUMN "created_at",
DROP COLUMN "exam_id",
DROP COLUMN "marks_obtained",
DROP COLUMN "max_marks",
DROP COLUMN "remarks",
DROP COLUMN "subject_id",
ADD COLUMN     "practical" DECIMAL(5,1),
ADD COLUMN     "sheet_id" UUID NOT NULL,
ADD COLUMN     "theory" DECIMAL(5,1);

-- CreateTable
CREATE TABLE "exam_papers" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "theory_max" DECIMAL(5,1) NOT NULL,
    "practical_max" DECIMAL(5,1),
    "date" DATE,

    CONSTRAINT "exam_papers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mark_sheets" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "status" "MarkSheetStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMP(3),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mark_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_remarks" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "remark" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_remarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grade_bands" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "min_percent" INTEGER NOT NULL,

    CONSTRAINT "grade_bands_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exam_papers_exam_id_grade_id_subject_id_key" ON "exam_papers"("exam_id", "grade_id", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_papers_school_id_id_key" ON "exam_papers"("school_id", "id");

-- CreateIndex
CREATE INDEX "mark_sheets_school_id_exam_id_class_id_idx" ON "mark_sheets"("school_id", "exam_id", "class_id");

-- CreateIndex
CREATE UNIQUE INDEX "mark_sheets_paper_id_class_id_key" ON "mark_sheets"("paper_id", "class_id");

-- CreateIndex
CREATE UNIQUE INDEX "mark_sheets_school_id_id_key" ON "mark_sheets"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_remarks_exam_id_student_id_key" ON "exam_remarks"("exam_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "grade_bands_school_id_label_key" ON "grade_bands"("school_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "grade_bands_school_id_min_percent_key" ON "grade_bands"("school_id", "min_percent");

-- CreateIndex
CREATE UNIQUE INDEX "exams_calendar_event_id_key" ON "exams"("calendar_event_id");

-- CreateIndex
CREATE INDEX "exams_school_id_academic_year_id_status_idx" ON "exams"("school_id", "academic_year_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "exams_school_id_id_key" ON "exams"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "marks_sheet_id_student_id_key" ON "marks"("sheet_id", "student_id");

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "exams"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_school_id_grade_id_fkey" FOREIGN KEY ("school_id", "grade_id") REFERENCES "grades"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "exams"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_school_id_paper_id_fkey" FOREIGN KEY ("school_id", "paper_id") REFERENCES "exam_papers"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marks" ADD CONSTRAINT "marks_school_id_sheet_id_fkey" FOREIGN KEY ("school_id", "sheet_id") REFERENCES "mark_sheets"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marks" ADD CONSTRAINT "marks_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_remarks" ADD CONSTRAINT "exam_remarks_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_remarks" ADD CONSTRAINT "exam_remarks_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "exams"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_remarks" ADD CONSTRAINT "exam_remarks_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grade_bands" ADD CONSTRAINT "grade_bands_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── Hand-written rules ─────────────
-- (the old marks_range_check went away with the columns it checked)
ALTER TABLE "exams" ADD CONSTRAINT "exams_name_check" CHECK (length(btrim("name")) > 0);
ALTER TABLE "exams" ADD CONSTRAINT "exams_pass_percent_check" CHECK ("pass_percent" BETWEEN 0 AND 100);
ALTER TABLE "exams" ADD CONSTRAINT "exams_published_check" CHECK (("status" = 'PUBLISHED') = ("published_at" IS NOT NULL));

ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_max_check" CHECK (
  "theory_max" > 0 AND ("practical_max" IS NULL OR "practical_max" > 0)
);

ALTER TABLE "mark_sheets" ADD CONSTRAINT "mark_sheets_submitted_check" CHECK (
  "status" = 'DRAFT' OR "submitted_at" IS NOT NULL
);

-- Marks can't be negative; an absent student has no marks.
-- (marks ≤ the paper's maximum is checked by the API, which knows the paper)
ALTER TABLE "marks" ADD CONSTRAINT "marks_range_check" CHECK (
  ("theory" IS NULL OR "theory" >= 0)
  AND ("practical" IS NULL OR "practical" >= 0)
  AND (NOT "is_absent" OR ("theory" IS NULL AND "practical" IS NULL))
);

ALTER TABLE "exam_remarks" ADD CONSTRAINT "exam_remarks_remark_check" CHECK (length(btrim("remark")) > 0);
ALTER TABLE "grade_bands" ADD CONSTRAINT "grade_bands_check" CHECK (
  length(btrim("label")) > 0 AND "min_percent" BETWEEN 0 AND 100
);

-- Block Supabase's public REST API on the new tables
ALTER TABLE "exam_papers"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mark_sheets"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exam_remarks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "grade_bands"  ENABLE ROW LEVEL SECURITY;
