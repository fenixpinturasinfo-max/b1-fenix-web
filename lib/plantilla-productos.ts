/**
 * Contrato entre la plantilla de productos (descarga) y la importación (carga).
 * Sin dependencias de servidor: lo usan la ruta que arma el Excel y la Server Action que lo lee.
 */

/** Hoja oculta donde la plantilla anota para qué tienda se descargó. */
export const HOJA_TIENDA = "Tienda";

/** Encabezados de las columnas de stock por tienda (se buscan por nombre, no por posición). */
export const COL_STOCK = {
  stockMin: "Stock mínimo",
  stockMax: "Stock máximo",
  ubicacion: "Ubicación",
} as const;

export const LARGO_UBICACION = 80;

/** Tope de filas por importación (el catálogo tiene ~600 productos). */
export const MAX_FILAS_IMPORT = 2000;
