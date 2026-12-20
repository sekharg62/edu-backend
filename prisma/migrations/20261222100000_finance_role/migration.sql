-- New role: fees only (collect, receipts, dues, fee setup).
-- Users keep their roles; FINANCE can be combined with TEACHER or SCHOOL_ADMIN.
ALTER TYPE "Role" ADD VALUE 'FINANCE';
