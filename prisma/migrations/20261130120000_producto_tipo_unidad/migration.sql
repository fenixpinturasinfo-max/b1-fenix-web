-- Catálogo de producción: el listado final de artículos clasifica cada producto por
-- Marca, Categoría (línea, ej. "ULTRA 7000 - BASE POLIESTER") y Tipo (ej. "Perlas",
-- "Metalicos", "Primers"), y trae su Unidad de Medida (GLN, BOTELLA, SPRAY...).
--
-- Ambas columnas son opcionales: los productos existentes quedan en NULL y el código
-- ya desplegado sigue funcionando mientras se publica la versión nueva.

ALTER TABLE "Producto" ADD COLUMN "unidad" TEXT;
ALTER TABLE "Producto" ADD COLUMN "tipo" TEXT;

CREATE INDEX "Producto_tipo_idx" ON "Producto"("tipo");
