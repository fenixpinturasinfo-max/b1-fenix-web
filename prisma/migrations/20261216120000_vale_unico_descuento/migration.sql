-- Una aprobación de descuento por correo entrega un solo vale al POS.
ALTER TABLE "SolicitudDescuento" ADD COLUMN "valeEmitidoEn" TIMESTAMP(3);
