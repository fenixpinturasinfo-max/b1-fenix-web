-- Límite de intentos (fuerza bruta en login y descuentos, abuso del checkout web).
CREATE TABLE "IntentoAcceso" (
    "id" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntentoAcceso_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IntentoAcceso_clave_creadoEn_idx" ON "IntentoAcceso"("clave", "creadoEn");
CREATE INDEX "IntentoAcceso_creadoEn_idx" ON "IntentoAcceso"("creadoEn");
