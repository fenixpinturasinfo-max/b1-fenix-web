-- Permisos iniciales del Encargado de Bodega. Editables después en Configuración › Perfiles.
INSERT INTO "PermisoPerfil" ("id", "rol", "seccion", "nivel")
VALUES
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'inventario.productos', 'TOTAL'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'inventario.toma', 'TOTAL'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'inventario.movimientos', 'LECTURA'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'compras.solicitudes', 'TOTAL'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'compras.ordenes', 'LECTURA'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'compras.entradas', 'LECTURA'),
  (gen_random_uuid()::text, 'ENCARGADO_BODEGA', 'compras.partidas', 'LECTURA')
ON CONFLICT ("rol", "seccion") DO NOTHING;
