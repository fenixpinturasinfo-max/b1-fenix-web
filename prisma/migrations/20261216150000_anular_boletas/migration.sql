-- AlterTable
ALTER TABLE "Venta" ADD COLUMN     "anuladaEn" TIMESTAMP(3),
ADD COLUMN     "anuladaPorId" TEXT,
ADD COLUMN     "motivoAnulacion" TEXT;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_anuladaPorId_fkey" FOREIGN KEY ("anuladaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Permiso inicial para anular boletas del mismo día: Encargado de Local y Gerente.
-- (El Administrador lo tiene siempre, sin fila.) Editable después en Configuración › Perfiles.
INSERT INTO "PermisoPerfil" ("id", "rol", "seccion", "nivel")
VALUES
  (gen_random_uuid()::text, 'JEFE_LOCAL', 'ventas.anular', 'TOTAL'),
  (gen_random_uuid()::text, 'GERENTE', 'ventas.anular', 'TOTAL')
ON CONFLICT ("rol", "seccion") DO NOTHING;
