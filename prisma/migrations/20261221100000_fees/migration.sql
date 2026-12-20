-- CreateEnum
CREATE TYPE "FeeSchedule" AS ENUM ('MONTHLY', 'SELECTED_MONTHS', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "FeeDueStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'WAIVED');

-- DropForeignKey
ALTER TABLE "fee_invoices" DROP CONSTRAINT "fee_invoices_academic_year_id_fkey";

-- DropForeignKey
ALTER TABLE "fee_invoices" DROP CONSTRAINT "fee_invoices_school_id_fkey";

-- DropForeignKey
ALTER TABLE "fee_invoices" DROP CONSTRAINT "fee_invoices_student_id_fkey";

-- DropForeignKey
ALTER TABLE "fee_payments" DROP CONSTRAINT "fee_payments_collected_by_id_fkey";

-- DropForeignKey
ALTER TABLE "fee_payments" DROP CONSTRAINT "fee_payments_invoice_id_fkey";

-- DropForeignKey
ALTER TABLE "fee_payments" DROP CONSTRAINT "fee_payments_school_id_fkey";

-- DropTable
DROP TABLE "fee_invoices";

-- DropTable
DROP TABLE "fee_payments";

-- DropEnum
DROP TYPE "InvoiceStatus";

-- CreateTable
CREATE TABLE "fee_heads" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "schedule" "FeeSchedule" NOT NULL,
    "months" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "due_day" INTEGER NOT NULL DEFAULT 10,
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_heads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_structures" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "fee_head_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,

    CONSTRAINT "fee_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_fee_heads" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "fee_head_id" UUID NOT NULL,
    "amount_paise" INTEGER,
    "note" VARCHAR(100),

    CONSTRAINT "student_fee_heads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_dues" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "fee_head_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "due_date" DATE NOT NULL,
    "status" "FeeDueStatus" NOT NULL DEFAULT 'UNPAID',
    "note" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_dues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_receipts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "receipt_no" TEXT NOT NULL,
    "total_paise" INTEGER NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" TEXT,
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(200),
    "idempotency_key" UUID NOT NULL,
    "collected_by_id" UUID,
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_receipt_lines" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "due_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,

    CONSTRAINT "fee_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_receipt_counters" (
    "academic_year_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "last_no" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fee_receipt_counters_pkey" PRIMARY KEY ("academic_year_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fee_heads_school_id_name_key" ON "fee_heads"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fee_heads_school_id_code_key" ON "fee_heads"("school_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "fee_heads_school_id_id_key" ON "fee_heads"("school_id", "id");

-- CreateIndex
CREATE INDEX "fee_structures_school_id_academic_year_id_idx" ON "fee_structures"("school_id", "academic_year_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_structures_academic_year_id_grade_id_fee_head_id_key" ON "fee_structures"("academic_year_id", "grade_id", "fee_head_id");

-- CreateIndex
CREATE INDEX "student_fee_heads_school_id_academic_year_id_fee_head_id_idx" ON "student_fee_heads"("school_id", "academic_year_id", "fee_head_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_fee_heads_academic_year_id_student_id_fee_head_id_key" ON "student_fee_heads"("academic_year_id", "student_id", "fee_head_id");

-- CreateIndex
CREATE INDEX "fee_dues_school_id_status_due_date_idx" ON "fee_dues"("school_id", "status", "due_date");

-- CreateIndex
CREATE INDEX "fee_dues_school_id_student_id_idx" ON "fee_dues"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_dues_student_id_fee_head_id_period_key" ON "fee_dues"("student_id", "fee_head_id", "period");

-- CreateIndex
CREATE UNIQUE INDEX "fee_dues_school_id_id_key" ON "fee_dues"("school_id", "id");

-- CreateIndex
CREATE INDEX "fee_receipts_school_id_paid_on_idx" ON "fee_receipts"("school_id", "paid_on");

-- CreateIndex
CREATE INDEX "fee_receipts_school_id_student_id_idx" ON "fee_receipts"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_receipts_school_id_receipt_no_key" ON "fee_receipts"("school_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "fee_receipts_school_id_idempotency_key_key" ON "fee_receipts"("school_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "fee_receipts_school_id_id_key" ON "fee_receipts"("school_id", "id");

-- CreateIndex
CREATE INDEX "fee_receipt_lines_due_id_idx" ON "fee_receipt_lines"("due_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_receipt_lines_receipt_id_due_id_key" ON "fee_receipt_lines"("receipt_id", "due_id");

-- AddForeignKey
ALTER TABLE "fee_heads" ADD CONSTRAINT "fee_heads_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_grade_id_fkey" FOREIGN KEY ("school_id", "grade_id") REFERENCES "grades"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_fee_head_id_fkey" FOREIGN KEY ("school_id", "fee_head_id") REFERENCES "fee_heads"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_heads" ADD CONSTRAINT "student_fee_heads_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_heads" ADD CONSTRAINT "student_fee_heads_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_heads" ADD CONSTRAINT "student_fee_heads_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_heads" ADD CONSTRAINT "student_fee_heads_school_id_fee_head_id_fkey" FOREIGN KEY ("school_id", "fee_head_id") REFERENCES "fee_heads"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_dues" ADD CONSTRAINT "fee_dues_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_dues" ADD CONSTRAINT "fee_dues_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_dues" ADD CONSTRAINT "fee_dues_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_dues" ADD CONSTRAINT "fee_dues_school_id_fee_head_id_fkey" FOREIGN KEY ("school_id", "fee_head_id") REFERENCES "fee_heads"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_collected_by_id_fkey" FOREIGN KEY ("collected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipt_lines" ADD CONSTRAINT "fee_receipt_lines_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipt_lines" ADD CONSTRAINT "fee_receipt_lines_school_id_receipt_id_fkey" FOREIGN KEY ("school_id", "receipt_id") REFERENCES "fee_receipts"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipt_lines" ADD CONSTRAINT "fee_receipt_lines_school_id_due_id_fkey" FOREIGN KEY ("school_id", "due_id") REFERENCES "fee_dues"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipt_counters" ADD CONSTRAINT "fee_receipt_counters_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_receipt_counters" ADD CONSTRAINT "fee_receipt_counters_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── Hand-written rules ─────────────
ALTER TABLE "fee_heads" ADD CONSTRAINT "fee_heads_due_day_check" CHECK ("due_day" BETWEEN 1 AND 28);
ALTER TABLE "fee_heads" ADD CONSTRAINT "fee_heads_months_check" CHECK (
  "months" <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]
  AND ("schedule" <> 'SELECTED_MONTHS' OR cardinality("months") > 0)
);
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_amount_check" CHECK ("amount_paise" > 0);
ALTER TABLE "student_fee_heads" ADD CONSTRAINT "student_fee_heads_amount_check" CHECK ("amount_paise" IS NULL OR "amount_paise" >= 0);
-- Paid never exceeds what is owed; discount never exceeds the amount
ALTER TABLE "fee_dues" ADD CONSTRAINT "fee_dues_amounts_check" CHECK (
  "amount_paise" > 0 AND "discount_paise" >= 0 AND "paid_paise" >= 0
  AND "discount_paise" <= "amount_paise"
  AND "paid_paise" <= "amount_paise" - "discount_paise"
);
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_total_check" CHECK ("total_paise" > 0);
ALTER TABLE "fee_receipts" ADD CONSTRAINT "fee_receipts_cancel_check" CHECK (("cancelled_at" IS NULL) = ("cancel_reason" IS NULL));
ALTER TABLE "fee_receipt_lines" ADD CONSTRAINT "fee_receipt_lines_amount_check" CHECK ("amount_paise" > 0);
ALTER TABLE "fee_receipt_counters" ADD CONSTRAINT "fee_receipt_counters_last_no_check" CHECK ("last_no" >= 0);

-- Block Supabase's public REST API (the backend connects as postgres and is unaffected)
ALTER TABLE "fee_heads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_structures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student_fee_heads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_dues" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_receipts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_receipt_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_receipt_counters" ENABLE ROW LEVEL SECURITY;
