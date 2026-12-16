-- Tienda web: línea por producto (Automotriz / Decorativa) y banners administrables.

-- CreateEnum
CREATE TYPE "LineaProducto" AS ENUM ('AUTOMOTRIZ', 'DECORATIVA');

-- CreateEnum
CREATE TYPE "TipoBanner" AS ENUM ('LINEA', 'PRODUCTO', 'PROMOCION');

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "linea" "LineaProducto";

-- El catálogo cargado hasta hoy es automotriz: se parte así y los productos decorativos
-- se marcan desde Inventario (ficha o importación Excel, columna "Línea").
UPDATE "Producto" SET "linea" = 'AUTOMOTRIZ';

-- CreateTable
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "tipo" "TipoBanner" NOT NULL,
    "etiqueta" TEXT,
    "titulo" TEXT,
    "bajada" TEXT,
    "imagen" TEXT,
    "imagenMovil" TEXT,
    "linea" "LineaProducto",
    "productoId" TEXT,
    "ctaTexto" TEXT,
    "ctaUrl" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "desde" TIMESTAMP(3),
    "hasta" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creadoPorId" TEXT NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    "actualizadoPorId" TEXT,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Banner_activo_orden_idx" ON "Banner"("activo", "orden");

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_actualizadoPorId_fkey" FOREIGN KEY ("actualizadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permiso de fábrica: el Gerente administra los banners (el Administrador siempre puede).
INSERT INTO "PermisoPerfil" ("id", "rol", "seccion", "nivel") VALUES
  (gen_random_uuid()::text, 'GERENTE', 'config.banners', 'TOTAL')
ON CONFLICT ("rol", "seccion") DO NOTHING;
