import { requireSeccionConNivel } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { getConfiguracionGeneral } from "@/lib/configuracion";
import { PublicacionCatalogo } from "@/features/configuracion/components/PublicacionCatalogo";
import { PermitirOfertas } from "@/features/configuracion/components/PermitirOfertas";
import { TransferenciasEntreEmpresas } from "@/features/configuracion/components/TransferenciasEntreEmpresas";

const fechaHora = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export default async function ConfiguracionGeneralPage() {
  const { escribe } = await requireSeccionConNivel("config.general");

  const [config, productosActivos, productosConOferta, empresasConTiendas] = await Promise.all([
    getConfiguracionGeneral(),
    prisma.producto.count({ where: { activo: true } }),
    prisma.producto.count({ where: { precioAnterior: { not: null } } }),
    prisma.razonSocial.count({ where: { locales: { some: { activo: true } } } }),
  ]);

  const actualizado = config.actualizadoEn
    ? `${fechaHora.format(config.actualizadoEn)}${config.actualizadoPor ? ` · ${config.actualizadoPor}` : ""}`
    : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black text-navy-950">Configuración general</h1>
        <p className="mt-1 text-slate-500">Opciones que rigen para todo el sistema y la tienda web.</p>
      </div>

      <PublicacionCatalogo
        publicado={config.catalogoWebPublicado}
        productosActivos={productosActivos}
        actualizado={actualizado}
        puedeEditar={escribe}
      />

      <PermitirOfertas
        habilitadas={config.ofertasHabilitadas}
        productosConOferta={productosConOferta}
        puedeEditar={escribe}
      />

      <TransferenciasEntreEmpresas
        politica={config.transferenciasEntreEmpresas}
        hayVariasEmpresas={empresasConTiendas >= 2}
        puedeEditar={escribe}
      />
    </div>
  );
}
