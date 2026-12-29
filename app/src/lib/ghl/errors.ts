export class GhlError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
    readonly path: string,
  ) {
    super(message);
    this.name = "GhlError";
  }
}

export type OnboardingErrorState =
  | "cuenta_inactiva" | "sin_autorizacion" | "cuenta_no_encontrada" | "error_desconocido";

/** Misma clasificación que el nodo "Clasificar errores" de n8n. */
export function classifyError(err: unknown): { estado: OnboardingErrorState; mensaje: string } {
  const raw = err instanceof GhlError ? `${err.status} ${JSON.stringify(err.body)}` : String(err);
  if (raw.includes("Location is not active"))
    return { estado: "cuenta_inactiva", mensaje: "Tu cuenta está pausada. Regulariza tu suscripción para continuar con la configuración." };
  if (/\b401\b|Unauthorized/i.test(raw))
    return { estado: "sin_autorizacion", mensaje: "Tu cuenta aún no tiene la integración habilitada. Contáctanos para activarla." };
  if (/\b404\b|not found/i.test(raw))
    return { estado: "cuenta_no_encontrada", mensaje: "No encontramos tu cuenta. Verifica que el enlace sea el correcto." };
  return { estado: "error_desconocido", mensaje: "No pudimos conectar con tu cuenta. Escríbenos por soporte." };
}
