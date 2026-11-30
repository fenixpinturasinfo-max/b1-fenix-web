-- Configuración › General: "Permitir ofertas".
--
-- Apagada (valor por defecto), el campo de precio de oferta desaparece de los formularios
-- y de la plantilla de Excel, y ni el POS ni la tienda muestran precios tachados. Los
-- valores ya guardados en Producto.precioAnterior no se borran: vuelven a verse al
-- encender la opción.
--
-- Nace apagada a propósito: el catálogo de producción se cargó sin ofertas y el campo
-- se estaba confundiendo con el precio de venta.

ALTER TABLE "ConfiguracionGeneral" ADD COLUMN "ofertasHabilitadas" BOOLEAN NOT NULL DEFAULT false;
