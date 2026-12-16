/**
 * Shape alineado al futuro modelo Prisma `Product` del sistema POS.
 * Al conectar la BD, este tipo se reemplaza por el tipo generado por Prisma.
 */
export interface Product {
  sku: string;
  slug: string;
  nombre: string;
  marca: string;
  /** Slug de la categoría. En la BD son libres (líneas de producto); el mock usa `CategoryId`. */
  categoria: string;
  /** Nombre visible de la categoría, tal como está en el catálogo. */
  categoriaNombre?: string;
  /** Clasificación dentro de la categoría: "Perlas", "Metalicos", "Primers"… */
  tipo?: string;
  /** Unidad de medida de venta: "GLN", "BOTELLA", "SPRAY"… */
  unidad?: string;
  /** Línea de la tienda. Sin línea, no aparece en "¿Qué vas a pintar?". */
  linea?: "AUTOMOTRIZ" | "DECORATIVA";
  precioVenta: number;
  precioAnterior?: number;
  imagen?: string;
  destacado?: boolean;
  /** Unidades disponibles por local (mock → luego StockLocal de Prisma). */
  stock?: Record<string, number>;
}

export type CategoryId =
  | "pinturas-lacas"
  | "primers"
  | "pulido-detailing"
  | "lijas-abrasivos"
  | "accesorios"
  | "kits";

export interface Category {
  id: CategoryId;
  nombre: string;
  descripcion: string;
}
