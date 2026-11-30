/**
 * Crea dos razones sociales FICTICIAS y las asigna a las tiendas, para poder probar el
 * sistema antes de tener los datos reales de las empresas.
 *
 *   npm run empresas:demo
 *
 * - "Comercial Fenix Uno SpA (ficticia)"  → todas las tiendas menos Buin
 * - "Comercial Fenix Buin SpA (ficticia)" → la tienda de Buin (código BU)
 *
 * Es idempotente: se puede correr las veces que sea. Solo asigna tiendas que aún no tienen
 * razón social; nunca cambia una que ya fue asignada a mano. Los RUT son inventados: cuando
 * lleguen los datos reales se editan en Configuración › Razones sociales (no hace falta
 * borrar nada ni reasignar las tiendas).
 *
 * Actúa sobre la base que diga DATABASE_URL en .env y requiere la migración
 * `razones_sociales` (npm run db:deploy).
 */
import "dotenv/config";
import { PrismaClient } from "../lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const CODIGO_BUIN = "BU";

const EMPRESAS = {
  principal: {
    rut: "76000001-1",
    razonSocial: "Comercial Fenix Uno SpA (ficticia)",
    giro: "Venta de pinturas e insumos automotrices",
    direccion: "Dirección por definir 100",
    comuna: "San Bernardo",
    representanteNombre: "Representante Ficticio Uno",
    representanteRut: "11111111-1",
  },
  buin: {
    rut: "77000002-2",
    razonSocial: "Comercial Fenix Buin SpA (ficticia)",
    giro: "Venta de pinturas e insumos automotrices",
    direccion: "Dirección por definir 200",
    comuna: "Buin",
    representanteNombre: "Representante Ficticio Dos",
    representanteRut: "22222222-2",
  },
};

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL en .env.");
  const destino = new URL(url);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    console.log(`\nBase de datos : ${destino.hostname}${destino.pathname}\n`);

    // Si ya existe (por RUT) no se pisan sus datos: alguien pudo haberlos corregido.
    const [principal, buin] = await Promise.all(
      [EMPRESAS.principal, EMPRESAS.buin].map((e) =>
        prisma.razonSocial.upsert({ where: { rut: e.rut }, update: {}, create: e }),
      ),
    );

    const locales = await prisma.local.findMany({ orderBy: { creadoEn: "asc" } });
    for (const l of locales) {
      if (l.razonSocialId) {
        console.log(`  · ${l.nombre} (${l.codigo}): ya tenía razón social, no se toca.`);
        continue;
      }
      const empresa = l.codigo === CODIGO_BUIN ? buin : principal;
      await prisma.local.update({ where: { id: l.id }, data: { razonSocialId: empresa.id } });
      console.log(`  · ${l.nombre} (${l.codigo}) → ${empresa.razonSocial}`);
    }

    console.log("\n✅ Razones sociales ficticias listas.");
    console.log("   Los cambios se ven en el sistema en unos 10 minutos, o al instante si editas");
    console.log("   y guardas cualquier tienda en Configuración › Locales.");
    console.log("   Reemplaza los datos por los reales en Configuración › Razones sociales.\n");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`\n❌ ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
