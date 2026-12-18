-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "total_gross" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_deductions" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_net" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "processed_by_id" TEXT,
    "processed_at" TIMESTAMP(3),
    "finalized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payslips" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "payroll_run_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "salary_structure_id" TEXT NOT NULL,
    "days_in_month" INTEGER NOT NULL,
    "days_present" INTEGER NOT NULL DEFAULT 0,
    "days_absent" INTEGER NOT NULL DEFAULT 0,
    "paid_leave_days" INTEGER NOT NULL DEFAULT 0,
    "basic_salary" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "other_earnings" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "gross_earnings" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "pf_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "esi_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "professional_tax" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "tds_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "lop_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "other_deductions" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "total_deductions" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "net_salary" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "payment_mode" TEXT,
    "payment_reference" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payslips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_settings" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "pf_enabled" BOOLEAN NOT NULL DEFAULT true,
    "pf_employee_rate" DECIMAL(5,2) NOT NULL DEFAULT 12.00,
    "pf_employer_rate" DECIMAL(5,2) NOT NULL DEFAULT 12.00,
    "esi_enabled" BOOLEAN NOT NULL DEFAULT false,
    "esi_employee_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.75,
    "esi_threshold" DECIMAL(12,2) NOT NULL DEFAULT 21000.00,
    "professional_tax_slabs" JSONB NOT NULL DEFAULT '[]',
    "tds_enabled" BOOLEAN NOT NULL DEFAULT false,
    "tds_default_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payslip_delivery_logs" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "payslip_id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "provider_message_id" TEXT,
    "payslip_url" TEXT,
    "sent_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "failed_at" TIMESTAMP(3),
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payslip_delivery_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payroll_runs_store_id_idx" ON "payroll_runs"("store_id");

-- CreateIndex
CREATE INDEX "payroll_runs_status_idx" ON "payroll_runs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_store_id_month_year_key" ON "payroll_runs"("store_id", "month", "year");

-- CreateIndex
CREATE INDEX "payslips_store_id_idx" ON "payslips"("store_id");

-- CreateIndex
CREATE INDEX "payslips_payroll_run_id_idx" ON "payslips"("payroll_run_id");

-- CreateIndex
CREATE INDEX "payslips_user_id_idx" ON "payslips"("user_id");

-- CreateIndex
CREATE INDEX "payslips_status_idx" ON "payslips"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_payroll_run_id_user_id_key" ON "payslips"("payroll_run_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_settings_store_id_key" ON "payroll_settings"("store_id");

-- CreateIndex
CREATE INDEX "payslip_delivery_logs_store_id_idx" ON "payslip_delivery_logs"("store_id");

-- CreateIndex
CREATE INDEX "payslip_delivery_logs_payslip_id_idx" ON "payslip_delivery_logs"("payslip_id");

-- CreateIndex
CREATE INDEX "payslip_delivery_logs_channel_idx" ON "payslip_delivery_logs"("channel");

-- CreateIndex
CREATE INDEX "payslip_delivery_logs_status_idx" ON "payslip_delivery_logs"("status");

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_processed_by_id_fkey" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_payroll_run_id_fkey" FOREIGN KEY ("payroll_run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_salary_structure_id_fkey" FOREIGN KEY ("salary_structure_id") REFERENCES "salary_structures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslip_delivery_logs" ADD CONSTRAINT "payslip_delivery_logs_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslip_delivery_logs" ADD CONSTRAINT "payslip_delivery_logs_payslip_id_fkey" FOREIGN KEY ("payslip_id") REFERENCES "payslips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

