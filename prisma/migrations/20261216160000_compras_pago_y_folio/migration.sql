-- AlterTable
ALTER TABLE "FacturaCompra" ADD COLUMN     "pagadaEn" TIMESTAMP(3),
ADD COLUMN     "pagadaPorId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FacturaCompra_proveedorId_numero_key" ON "FacturaCompra"("proveedorId", "numero");

-- AddForeignKey
ALTER TABLE "FacturaCompra" ADD CONSTRAINT "FacturaCompra_pagadaPorId_fkey" FOREIGN KEY ("pagadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

