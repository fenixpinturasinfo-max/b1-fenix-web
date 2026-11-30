/**
 * Reemplaza el catálogo completo (categorías + productos) por el listado de producción.
 *
 *   npm run catalogo:reemplazar                  ← SIMULACIÓN: muestra qué haría, no toca nada
 *   npm run catalogo:reemplazar -- --aplicar     ← borra el catálogo actual y carga el nuevo
 *   npm run catalogo:reemplazar -- otro.xlsx     ← usa otro archivo (por defecto scripts/datos/catalogo-produccion.xlsx)
 *
 * Qué borra: Producto y Categoria, más lo que cuelga solo del producto (StockLocal y
 * PrecioCompraProveedor). Si algún producto ya tiene historia —ventas, movimientos de
 * inventario, compras, pedidos, tomas— el script se detiene sin borrar nada: ese historial
 * no se puede reconstruir y hay que decidir a mano qué hacer con él.
 *
 * Puesta en marcha (los datos existentes son de prueba):
 *
 *   npm run catalogo:reemplazar -- --borrar-historial              ← simulación
 *   npm run catalogo:reemplazar -- --borrar-historial --aplicar    ← deja el sistema en cero
 *
 * Con --borrar-historial se vacían TODAS las tablas operativas (ventas, cajas, compras,
 * pedidos, tomas, movimientos, solicitudes...) además del catálogo. Se conservan usuarios,
 * locales, razones sociales, socios de negocio, perfiles, topes de descuento y configuración. No tiene
 * vuelta atrás salvo por el respaldo JSON que deja en respaldos/.
 *
 * Todo ocurre en UNA transacción: o queda el catálogo nuevo completo, o queda el anterior
 * intacto. Antes de borrar guarda el catálogo anterior en respaldos/ (JSON).
 *
 * Actúa sobre la base que diga DATABASE_URL en .env: revisa el host que imprime al partir.
 * Requiere la migración `producto_tipo_unidad` (npm run db:deploy).
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { PrismaClient } from "../lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const ARCHIVO_POR_DEFECTO = "scripts/datos/catalogo-produccion.xlsx";

/** Tablas que cuelgan del producto y se pueden borrar con él: no son historia, son su ficha. */
const BORRABLES = new Set(["StockLocal", "PrecioCompraProveedor"]);

/** Lo que sobrevive a --borrar-historial: quién usa el sistema, dónde y con qué reglas. */
const CONSERVAR = new Set([
  "Usuario",
  "Local",
  "RazonSocial",
  "SocioNegocio",
  "PermisoPerfil",
  "TopeDescuento",
  "ConfiguracionGeneral",
  "_prisma_migrations",
]);

const args = process.argv.slice(2);
const aplicar = args.includes("--aplicar");
const borrarHistorial = args.includes("--borrar-historial");
const archivo = args.find((a) => !a.startsWith("--")) ?? ARCHIVO_POR_DEFECTO;

interface FilaCatalogo {
  fila: number;
  sku: string;
  codigoBarra: string | null;
  nombre: string;
  marca: string;
  categoria: string;
  unidad: string | null;
  tipo: string | null;
  precioCosto: number;
  precioVenta: number;
  precioAnterior: number | null;
  imagen: string | null;
  destacado: boolean;
  activo: boolean;
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

function texto(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return texto(o.result);
    if ("text" in o) return String(o.text ?? "").trim();
    if ("richText" in o) return (o.richText as { text: string }[]).map((p) => p.text).join("").trim();
  }
  return String(v).replace(/\s+/g, " ").trim();
}

function precio(v: unknown): number | null {
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
}

const esSi = (v: string) => ["sí", "si", "s", "true", "x"].includes(v.toLowerCase());

async function leerArchivo(ruta: string): Promise<FilaCatalogo[]> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  const hoja = libro.getWorksheet("Productos") ?? libro.worksheets[0];
  if (!hoja) throw new Error(`${ruta} no tiene hoja de productos.`);

  const col: Record<string, number> = {};
  hoja.getRow(1).eachCell((c, n) => {
    col[texto(c.value)] = n;
  });
  for (const obligatoria of ["SKU", "Nombre", "Marca", "Categoría", "Precio venta"]) {
    if (!col[obligatoria]) throw new Error(`Falta la columna "${obligatoria}" en ${ruta}.`);
  }
  const celda = (row: ExcelJS.Row, nombre: string) => (col[nombre] ? row.getCell(col[nombre]).value : null);

  const filas: FilaCatalogo[] = [];
  const errores: string[] = [];
  const skus = new Map<string, number>();
  const codigos = new Map<string, number>();

  hoja.eachRow((row, n) => {
    if (n === 1) return;
    const sku = texto(celda(row, "SKU")).toUpperCase();
    const nombre = texto(celda(row, "Nombre"));
    const marca = texto(celda(row, "Marca"));
    const categoria = texto(celda(row, "Categoría"));
    const precioVenta = precio(celda(row, "Precio venta"));
    if (!sku && !nombre && !marca && !categoria && precioVenta === null) return; // fila en blanco

    if (!sku || !nombre || !marca || !categoria || precioVenta === null || precioVenta <= 0) {
      errores.push(`Fila ${n}: faltan datos obligatorios (SKU, Nombre, Marca, Categoría, Precio venta > 0).`);
      return;
    }
    if (skus.has(sku)) {
      errores.push(`Fila ${n}: el SKU ${sku} ya aparece en la fila ${skus.get(sku)}.`);
      return;
    }
    skus.set(sku, n);
    const codigoBarra = texto(celda(row, "Código de barra")) || null;
    if (codigoBarra) {
      if (codigos.has(codigoBarra)) {
        errores.push(`Fila ${n}: el código de barra ${codigoBarra} ya aparece en la fila ${codigos.get(codigoBarra)}.`);
        return;
      }
      codigos.set(codigoBarra, n);
    }
    const precioAnterior = precio(celda(row, "Precio anterior (oferta)"));
    if (precioAnterior !== null && precioAnterior <= precioVenta) {
      errores.push(`Fila ${n}: el precio anterior debe ser mayor al precio de venta.`);
      return;
    }
    const activoRaw = texto(celda(row, "Activo (Sí/No)"));
    filas.push({
      fila: n,
      sku,
      codigoBarra,
      nombre,
      marca,
      categoria,
      unidad: texto(celda(row, "Unidad de Medida")).toUpperCase() || null,
      tipo: texto(celda(row, "Tipo")) || null,
      precioCosto: precio(celda(row, "Precio costo")) ?? 0,
      precioVenta,
      precioAnterior,
      imagen: texto(celda(row, "Imagen (URL)")) || null,
      destacado: esSi(texto(celda(row, "Destacado (Sí/No)"))),
      activo: activoRaw === "" ? true : esSi(activoRaw), // sin columna o en blanco = activo
    });
  });

  if (errores.length > 0) {
    throw new Error(`El archivo tiene ${errores.length} fila(s) con error:\n  ${errores.slice(0, 30).join("\n  ")}`);
  }
  if (filas.length === 0) throw new Error("El archivo no tiene filas con datos.");
  return filas;
}

function contar<T>(items: T[], clave: (x: T) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const x of items) m.set(clave(x), (m.get(clave(x)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

async function main() {
  const filas = await leerArchivo(archivo);

  // Para una transacción larga conviene la conexión directa; si no existe, la pooled.
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL en .env.");
  const destino = new URL(url);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    console.log(`\nBase de datos : ${destino.hostname}${destino.pathname}`);
    console.log(`Archivo       : ${archivo} (${filas.length} productos)`);
    console.log(`Modo          : ${aplicar ? "APLICAR (borra y carga)" : "SIMULACIÓN (no modifica nada)"}`);
    if (borrarHistorial) console.log("Alcance       : CATÁLOGO + TODO EL HISTORIAL OPERATIVO (--borrar-historial)");
    console.log("");

    // ── La migración de tipo/unidad debe estar aplicada ──
    const columnas = await prisma.$queryRawUnsafe<{ column_name: string }[]>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'Producto' AND column_name IN ('tipo', 'unidad')`,
    );
    if (columnas.length < 2) {
      throw new Error('La tabla Producto aún no tiene las columnas "tipo" y "unidad". Corre primero: npm run db:deploy');
    }

    // ── Qué hay hoy ──
    const [productosHoy, categoriasHoy] = await Promise.all([prisma.producto.count(), prisma.categoria.count()]);
    console.log(`Catálogo actual: ${productosHoy} productos en ${categoriasHoy} categorías.`);

    // Todas las tablas que apuntan a Producto (leídas de la BD: no se desactualiza con el esquema)
    const dependientes = await prisma.$queryRawUnsafe<{ tabla: string; columna: string }[]>(
      `SELECT DISTINCT tc.table_name AS tabla, kcu.column_name AS columna
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
       WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'Producto'
         AND tc.table_schema = current_schema()
       ORDER BY 1`,
    );
    const bloqueos: [string, number][] = [];
    const seBorran: [string, number][] = [];
    for (const d of dependientes) {
      const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${d.tabla}"`);
      if (n === 0) continue;
      (BORRABLES.has(d.tabla) ? seBorran : bloqueos).push([d.tabla, n]);
    }
    const [{ con_stock, unidades }] = await prisma.$queryRawUnsafe<{ con_stock: number; unidades: number }[]>(
      `SELECT count(*) FILTER (WHERE cantidad <> 0)::int AS con_stock, coalesce(sum(cantidad), 0)::int AS unidades FROM "StockLocal"`,
    );

    if (seBorran.length > 0) {
      console.log("Junto con los productos se borra:");
      for (const [t, n] of seBorran) console.log(`  · ${t}: ${n} registros`);
      if (con_stock > 0) {
        console.log(`  ⚠ ${con_stock} registros de stock tienen cantidad distinta de cero (${unidades} unidades en total).`);
        console.log("    Ese stock se pierde: después hay que ingresarlo con Entradas de inventario.");
      }
    }
    if (bloqueos.length > 0 && !borrarHistorial) {
      console.log("\n✋ NO SE PUEDE REEMPLAZAR: hay historia que referencia a los productos actuales:");
      for (const [t, n] of bloqueos) console.log(`  · ${t}: ${n} registros`);
      console.log("\nNo se borró nada. Si todo eso son datos de prueba, simula el borrado completo con:");
      console.log("  npm run catalogo:reemplazar -- --borrar-historial\n");
      process.exitCode = 1;
      return;
    }

    // ── Puesta en marcha: vaciar todas las tablas operativas ──
    // La lista sale de la base (todo lo que no está en CONSERVAR), así una tabla nueva
    // no queda olvidada con datos de prueba adentro.
    let vaciar: string[] = [];
    if (borrarHistorial) {
      const tablas = await prisma.$queryRawUnsafe<{ tabla: string }[]>(
        `SELECT table_name AS tabla FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY 1`,
      );
      vaciar = tablas.map((t) => t.tabla).filter((t) => !CONSERVAR.has(t));
      // Si falta una tabla de negocio que debería quedar, el esquema no es el esperado.
      const faltan = [...CONSERVAR].filter((t) => !t.startsWith("_") && !tablas.some((x) => x.tabla === t));
      if (faltan.length > 0) {
        throw new Error(`No encuentro en la base estas tablas que debo conservar: ${faltan.join(", ")}. No sigo.`);
      }

      console.log("\n⚠ SE BORRA TODO EL HISTORIAL OPERATIVO. Registros por tabla:");
      let totalRegistros = 0;
      for (const t of vaciar) {
        const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${t}"`);
        totalRegistros += n;
        if (n > 0) console.log(`  · ${t}: ${n}`);
      }
      console.log(`  Total: ${totalRegistros} registros en ${vaciar.length} tablas.`);

      const [v] = await prisma.$queryRawUnsafe<{ n: number; total: number; desde: Date | null; hasta: Date | null }[]>(
        `SELECT count(*)::int AS n, coalesce(sum(total), 0)::float AS total, min("creadoEn") AS desde, max("creadoEn") AS hasta FROM "Venta"`,
      );
      if (v.n > 0) {
        const f = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "?");
        console.log(`  Ventas: ${v.n}, por $${Math.round(v.total).toLocaleString("es-CL")}, entre ${f(v.desde)} y ${f(v.hasta)}.`);
      }
      const [{ n: cajasAbiertas }] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM "CajaSesion" WHERE estado::text = 'ABIERTA'`,
      );
      if (cajasAbiertas > 0) console.log(`  ⚠ Hay ${cajasAbiertas} caja(s) abierta(s): también se borran.`);

      console.log("\nSe conserva: " + [...CONSERVAR].filter((t) => !t.startsWith("_")).join(", ") + ".");
      for (const t of CONSERVAR) {
        if (t.startsWith("_")) continue;
        const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${t}"`);
        console.log(`  · ${t}: ${n}`);
      }
    }

    // ── Qué quedaría ──
    const categorias = [...new Set(filas.map((f) => f.categoria))].sort((a, b) => a.localeCompare(b, "es"));
    const slugsCat = new Map<string, string>();
    for (const c of categorias) {
      const slug = slugify(c);
      const choca = [...slugsCat].find(([, s]) => s === slug);
      if (!slug || choca) {
        throw new Error(`Las categorías "${c}" y "${choca?.[0] ?? ""}" generan el mismo identificador (${slug}).`);
      }
      slugsCat.set(c, slug);
    }
    console.log(`\nCatálogo nuevo: ${filas.length} productos en ${categorias.length} categorías.`);
    console.log("  Por marca    : " + contar(filas, (f) => f.marca).map(([k, n]) => `${k} ${n}`).join(" · "));
    console.log("  Por unidad   : " + contar(filas, (f) => f.unidad ?? "(sin unidad)").map(([k, n]) => `${k} ${n}`).join(" · "));
    console.log(`  Tipos        : ${new Set(filas.map((f) => f.tipo).filter(Boolean)).size}`);
    console.log(`  Inactivos    : ${filas.filter((f) => !f.activo).length} (ocultos en POS y tienda)`);
    console.log("  Por categoría:");
    for (const [k, n] of contar(filas, (f) => f.categoria)) console.log(`    ${String(n).padStart(4)}  ${k}`);

    if (!aplicar) {
      const flags = borrarHistorial ? "--borrar-historial --aplicar" : "--aplicar";
      console.log(`\nSIMULACIÓN: no se modificó nada. Para ejecutar: npm run catalogo:reemplazar -- ${flags}\n`);
      return;
    }

    // ── Respaldo de todo lo que se va a borrar ──
    mkdirSync("respaldos", { recursive: true });
    const sello = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const aRespaldar = borrarHistorial ? vaciar : ["Categoria", "Producto", "StockLocal", "PrecioCompraProveedor"];
    const respaldo: Record<string, unknown[]> = {};
    for (const t of aRespaldar) {
      const filasTabla = await prisma.$queryRawUnsafe<unknown[]>(`SELECT * FROM "${t}"`);
      if (filasTabla.length > 0) respaldo[t] = filasTabla;
    }
    const rutaRespaldo = path.join(
      "respaldos",
      `${borrarHistorial ? "sistema-anterior" : "catalogo-anterior"}-${sello}.json`,
    );
    writeFileSync(
      rutaRespaldo,
      JSON.stringify(respaldo, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2),
    );
    console.log(`\nRespaldo de lo que se borra: ${rutaRespaldo}`);

    // ── Reemplazo atómico ──
    const slugsUsados = new Set<string>();
    const resultado = await prisma.$transaction(
      async (tx) => {
        let borrados: { count: number };
        if (borrarHistorial) {
          borrados = { count: await tx.producto.count() };
          // Sin CASCADE a propósito: si alguna tabla que se conserva apuntara a una de
          // estas, Postgres rechaza el TRUNCATE y la transacción entera se deshace.
          await tx.$executeRawUnsafe(`TRUNCATE TABLE ${vaciar.map((t) => `"${t}"`).join(", ")}`);
        } else {
          await tx.stockLocal.deleteMany();
          await tx.precioCompraProveedor.deleteMany();
          borrados = await tx.producto.deleteMany();
          await tx.categoria.deleteMany();
        }

        await tx.categoria.createMany({
          data: categorias.map((nombre) => ({ nombre, slug: slugsCat.get(nombre)! })),
        });
        const idCategoria = new Map((await tx.categoria.findMany()).map((c) => [c.nombre, c.id]));

        const datos = filas.map((f) => {
          let slug = slugify(f.nombre);
          if (!slug || slugsUsados.has(slug)) slug = `${slug || "producto"}-${slugify(f.sku)}`;
          slugsUsados.add(slug);
          return {
            sku: f.sku,
            codigoBarra: f.codigoBarra,
            slug,
            nombre: f.nombre,
            marca: f.marca,
            categoriaId: idCategoria.get(f.categoria)!,
            tipo: f.tipo,
            unidad: f.unidad,
            precioCosto: f.precioCosto,
            precioVenta: f.precioVenta,
            precioAnterior: f.precioAnterior,
            imagen: f.imagen,
            destacado: f.destacado,
            activo: f.activo,
          };
        });
        let creados = 0;
        for (let i = 0; i < datos.length; i += 200) {
          creados += (await tx.producto.createMany({ data: datos.slice(i, i + 200) })).count;
        }
        if (creados !== filas.length) throw new Error(`Se esperaban ${filas.length} productos y se crearon ${creados}.`);
        return { borrados: borrados.count, creados };
      },
      { timeout: 120_000, maxWait: 20_000 },
    );

    const [total, activos] = await Promise.all([
      prisma.producto.count(),
      prisma.producto.count({ where: { activo: true } }),
    ]);
    console.log(`\n✅ Catálogo reemplazado: ${resultado.borrados} productos borrados, ${resultado.creados} creados.`);
    if (borrarHistorial) console.log("   Historial operativo borrado: ventas, cajas, compras, pedidos, tomas y movimientos parten en cero.");
    console.log(`   En la base ahora: ${total} productos (${activos} activos) en ${await prisma.categoria.count()} categorías.`);
    console.log("   La tienda y el dashboard cachean el catálogo: se actualizan solos en unos 10 minutos,");
    console.log("   o de inmediato al publicar una nueva versión en Vercel.\n");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`\n❌ ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
