-- AlterTable
ALTER TABLE "Receipt" ADD COLUMN     "appointmentId" UUID;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
