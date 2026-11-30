-- Configuración general del sistema: una sola fila (id = 'general').
--
-- Primera opción: publicar u ocultar el catálogo en la web. Mientras se afina la lista de
-- precios, la tienda pública no muestra artículos ni permite comprar; el POS y el
-- inventario siguen operando igual.
--
-- Sin fila el catálogo se considera publicado: aplicar esta migración no cambia lo que
-- ve el público hasta que alguien apague la opción en Configuración › General.

CREATE TABLE "ConfiguracionGeneral" (
    "id" TEXT NOT NULL DEFAULT 'general',
    "catalogoWebPublicado" BOOLEAN NOT NULL DEFAULT true,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    "actualizadoPor" TEXT,

    CONSTRAINT "ConfiguracionGeneral_pkey" PRIMARY KEY ("id")
);
