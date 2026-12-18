-- Nuevo perfil: Encargado de Bodega (ve el stock de todas las tiendas).
-- Va en su propia migración: PostgreSQL no deja usar un valor de enum recién creado
-- dentro de la misma transacción, y los permisos iniciales lo usan.
ALTER TYPE "Rol" ADD VALUE IF NOT EXISTS 'ENCARGADO_BODEGA';
