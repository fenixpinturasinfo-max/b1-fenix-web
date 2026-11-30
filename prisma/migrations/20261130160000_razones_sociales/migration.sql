-- Razones sociales: la empresa (RUT) dueña de cada tienda.
--
-- Fenix opera con más de una razón social: una tienda pertenece a una empresa y las demás
-- a otra. La ficha vive aparte del Local porque varias tiendas comparten la misma, y el
-- RUT escrito dos veces termina distinto en alguna.
--
-- Local.razonSocialId nace NULL: las tiendas existentes siguen funcionando igual hasta que
-- alguien les asigne su empresa en Configuración › Locales. Boletas, facturas y órdenes de
-- compra muestran los datos legales solo cuando la tienda ya tiene razón social.

CREATE TABLE "RazonSocial" (
    "id" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "rut" TEXT NOT NULL,
    "giro" TEXT,
    "direccion" TEXT,
    "comuna" TEXT,
    "representanteNombre" TEXT,
    "representanteRut" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RazonSocial_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RazonSocial_rut_key" ON "RazonSocial"("rut");

ALTER TABLE "Local" ADD COLUMN "razonSocialId" TEXT;
CREATE INDEX "Local_razonSocialId_idx" ON "Local"("razonSocialId");
ALTER TABLE "Local" ADD CONSTRAINT "Local_razonSocialId_fkey"
    FOREIGN KEY ("razonSocialId") REFERENCES "RazonSocial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Qué hacer con una transferencia de stock entre tiendas de distinta razón social
-- (legalmente una venta entre empresas). Se elige en Configuración › General.
CREATE TYPE "PoliticaTransferencia" AS ENUM ('PERMITIR', 'AVISAR', 'BLOQUEAR');
ALTER TABLE "ConfiguracionGeneral"
    ADD COLUMN "transferenciasEntreEmpresas" "PoliticaTransferencia" NOT NULL DEFAULT 'AVISAR';
