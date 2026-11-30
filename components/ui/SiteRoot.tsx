/**
 * Envoltorio del sitio público (portada y checkout). Es el ancla del modo oscuro:
 * `#site-root.dark` remapea los colores en app/globals.css.
 *
 * La preferencia vive en la misma cookie que usa el dashboard (`fenix-theme`), pero acá
 * NO se lee en el servidor: la portada es estática (ISR) y leer cookies la volvería
 * dinámica. En su lugar, un script en línea pone la clase antes del primer pintado, así
 * quien eligió oscuro no ve un destello blanco al cargar.
 */
const APLICAR_TEMA =
  "(function(){try{var m=document.cookie.match(/(?:^|; )fenix-theme=(dark|light)/);" +
  "if(m&&m[1]==='dark')document.getElementById('site-root').classList.add('dark')}catch(e){}})()";

export function SiteRoot({ children }: { children: React.ReactNode }) {
  return (
    // La clase `dark` la agrega el script, no React: de ahí suppressHydrationWarning.
    <div id="site-root" suppressHydrationWarning className="flex flex-1 flex-col bg-white">
      <script dangerouslySetInnerHTML={{ __html: APLICAR_TEMA }} />
      {children}
    </div>
  );
}
