import ExcelJS from "exceljs";
import { puedeVer } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { ofertasHabilitadas } from "@/lib/configuracion";

/** Cuántas filas de la plantilla llevan los desplegables (categoría, marca, unidad, tipo, destacado). */
const FILAS_CON_VALIDACION = 1000;

/** Descarga la plantilla .xlsx para cargar productos de forma masiva. */
export async function GET() {
  const session = await getSession();
  if (!session || !(await puedeVer(session.rol, "inventario.productos"))) {
    return new Response("No autorizado", { status: 401 });
  }

  const [categorias, marcasProductos, tiposProductos, unidadesProductos] = await Promise.all([
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
    prisma.producto.findMany({
      distinct: ["marca"],
      select: { marca: true },
      orderBy: { marca: "asc" },
    }),
    prisma.producto.findMany({
      where: { tipo: { not: null } },
      distinct: ["tipo"],
      select: { tipo: true },
      orderBy: { tipo: "asc" },
    }),
    prisma.producto.findMany({
      where: { unidad: { not: null } },
      distinct: ["unidad"],
      select: { unidad: true },
      orderBy: { unidad: "asc" },
    }),
  ]);
  // Ofertas apagadas (Configuración › General): la plantilla no trae la columna de oferta.
  const conOfertas = await ofertasHabilitadas();
  const nombresCategorias = categorias.map((c) => c.nombre);
  const nombresMarcas = marcasProductos.map((m) => m.marca).slice(0, 80);
  const nombresTipos = tiposProductos.map((t) => t.tipo as string);
  const nombresUnidades = unidadesProductos.map((u) => u.unidad as string);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Pinturas Fenix";
  workbook.created = new Date();

  // ── Hoja de instrucciones ──
  const instrucciones = workbook.addWorksheet("Instrucciones");
  instrucciones.columns = [{ width: 95 }];
  const lineas = [
    "Carga masiva de productos — Pinturas Fenix",
    "",
    "1. Completa la hoja \"Productos\" (una fila por producto). Borra la fila de ejemplo antes de subir el archivo.",
    "2. Columnas obligatorias: Nombre, Marca, Categoría, Precio venta. Unidad de Medida y Tipo son opcionales.",
    "3. SKU: déjalo vacío para que el sistema lo genere automáticamente.",
    "4. Categoría: elige una opción del desplegable de la columna E. Si escribes una categoría que no existe, esa fila quedará marcada como error al importar.",
    "5. Si el SKU que escribes ya existe en el catálogo, esa fila actualiza el producto en vez de crear uno nuevo.",
    conOfertas
      ? "6. Precio anterior: complétalo solo si quieres mostrar una oferta (debe ser mayor al precio de venta). Los precios se guardan en pesos, sin decimales."
      : "6. Los precios se guardan en pesos, sin decimales.",
    "7. El stock por local no se carga aquí: se ingresa después con una Entrada de inventario, por local.",
    "8. Imagen (URL): pega el link \"Compartir\" de la foto en la carpeta Inventario de Google Drive (clic derecho → Compartir → Copiar enlace). La carpeta debe estar compartida como \"Cualquier persona con el enlace\". También puedes subir la foto después desde la ficha del producto con el botón \"Subir foto\".",
    "9. Guarda el archivo en formato .xlsx (no lo conviertas a CSV) y súbelo en \"Importar productos\".",
    "10. Unidad de Medida (GLN, BOTELLA, SPRAY, UNID...) y Tipo (Perlas, Metalicos, Primers...): usa los valores de la hoja \"Listas\" para no crear variantes del mismo nombre.",
    "11. Línea: Automotriz o Decorativa. Ordena la tienda web en \"¿Qué vas a pintar?\". Vacía conserva la del producto; un producto nuevo sin línea queda Automotriz.",
  ];
  lineas.forEach((l, i) => {
    const row = instrucciones.getRow(i + 1);
    row.getCell(1).value = l;
    if (i === 0) row.getCell(1).font = { bold: true, size: 14, color: { argb: "FF0B3B66" } };
  });

  // ── Hoja de productos ──
  const hoja = workbook.addWorksheet("Productos");
  hoja.columns = [
    { header: "SKU", key: "sku", width: 16 },
    { header: "Código de barra", key: "codigoBarra", width: 18 },
    { header: "Nombre", key: "nombre", width: 34 },
    { header: "Marca", key: "marca", width: 18 },
    { header: "Categoría", key: "categoria", width: 20 },
    { header: "Unidad de Medida", key: "unidad", width: 18 },
    { header: "Tipo", key: "tipo", width: 24 },
    { header: "Precio costo", key: "precioCosto", width: 14 },
    { header: "Precio venta", key: "precioVenta", width: 14 },
    ...(conOfertas ? [{ header: "Precio anterior (oferta)", key: "precioAnterior", width: 22 }] : []),
    { header: "Imagen (URL)", key: "imagen", width: 32 },
    { header: "Destacado (Sí/No)", key: "destacado", width: 18 },
    { header: "Línea", key: "linea", width: 16 },
  ];
  const header = hoja.getRow(1);
  header.font = { bold: true, color: { argb: "FF0B3B66" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7EEF7" } };
  hoja.views = [{ state: "frozen", ySplit: 1 }];

  // Fila de ejemplo (el usuario la borra antes de subir el archivo)
  hoja.addRow({
    sku: "",
    codigoBarra: "",
    nombre: "Laca HS 1Lt Kit",
    marca: nombresMarcas[0] ?? "Sikkens",
    categoria: nombresCategorias[0] ?? "",
    unidad: nombresUnidades[0] ?? "UNID",
    tipo: nombresTipos[0] ?? "",
    precioCosto: 18000,
    precioVenta: 27500,
    precioAnterior: "",
    imagen: "",
    destacado: "No",
    linea: "Automotriz",
  });

  // ── Hoja de listas ──
  // Los desplegables apuntan a rangos de esta hoja: una lista escrita dentro de la
  // validación tiene tope de 255 caracteres y las categorías de producción no caben.
  const listas = workbook.addWorksheet("Listas");
  listas.columns = [
    { header: "Categorías", width: 44 },
    { header: "Marcas", width: 24 },
    { header: "Unidades", width: 14 },
    { header: "Tipos", width: 30 },
  ];
  listas.getRow(1).font = { bold: true, color: { argb: "FF0B3B66" } };
  const volcar = (columna: number, valores: string[]) =>
    valores.forEach((v, i) => {
      listas.getCell(i + 2, columna).value = v;
    });
  volcar(1, nombresCategorias);
  volcar(2, nombresMarcas);
  volcar(3, nombresUnidades);
  volcar(4, nombresTipos);
  const rango = (letra: string, n: number) => `Listas!$${letra}$2:$${letra}$${n + 1}`;

  for (let r = 2; r <= FILAS_CON_VALIDACION + 1; r++) {
    // Categoría (columna E): estricta, debe existir tal cual en el catálogo.
    if (nombresCategorias.length > 0) {
      hoja.getCell(`E${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [rango("A", nombresCategorias.length)],
        showErrorMessage: true,
        errorStyle: "stop",
        errorTitle: "Categoría no válida",
        error: "Elige una categoría de la lista. Si necesitas una nueva, pide que la creen antes de importar.",
      };
    }
    // Marca (D), Unidad (F) y Tipo (G): sugeridas, no bloquean valores nuevos.
    if (nombresMarcas.length > 0) {
      hoja.getCell(`D${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [rango("B", nombresMarcas.length)],
        showErrorMessage: false,
      };
    }
    if (nombresUnidades.length > 0) {
      hoja.getCell(`F${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [rango("C", nombresUnidades.length)],
        showErrorMessage: false,
      };
    }
    if (nombresTipos.length > 0) {
      hoja.getCell(`G${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [rango("D", nombresTipos.length)],
        showErrorMessage: false,
      };
    }
    // Línea: estricta, dos valores fijos. Va al final, después de Destacado.
    hoja.getCell(`${conOfertas ? "M" : "L"}${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Automotriz,Decorativa"'],
      showErrorMessage: true,
      errorStyle: "stop",
      errorTitle: "Línea no válida",
      error: "Elige Automotriz o Decorativa.",
    };
    // Destacado: estricta. Su columna se corre una a la izquierda si no hay columna de oferta.
    hoja.getCell(`${conOfertas ? "L" : "K"}${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Sí,No"'],
      showErrorMessage: true,
      errorStyle: "stop",
      errorTitle: "Valor no válido",
      error: "Usa Sí o No.",
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const hoy = new Date().toISOString().slice(0, 10);
  return new Response(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="plantilla-productos-fenix-${hoy}.xlsx"`,
    },
  });
}
