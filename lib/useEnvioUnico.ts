"use client";

import { useEffect, useRef } from "react";
import type { FormEvent } from "react";

/**
 * Corta el segundo envío de un formulario mientras el primero sigue en curso.
 *
 * `disabled={pending}` no basta: `pending` recién existe tras el siguiente render, y dos
 * clics en el mismo frame alcanzan a enviar dos veces (useActionState los encola). El
 * servidor igual valida, pero el segundo envío termina en un error confuso para el usuario.
 *
 * Uso: `const unico = useEnvioUnico(pending)` y `<form onSubmit={unico} …>`.
 */
export function useEnvioUnico(pending: boolean) {
  const enviando = useRef(false);
  useEffect(() => {
    if (!pending) enviando.current = false;
  }, [pending]);
  return (e: FormEvent<HTMLFormElement>) => {
    if (enviando.current) {
      e.preventDefault();
      return;
    }
    enviando.current = true;
  };
}
