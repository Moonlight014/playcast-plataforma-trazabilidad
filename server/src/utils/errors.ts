// Utility to convert technical DB errors into user-friendly Spanish messages

type PgLikeError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

const fieldLabels: Record<string, string> = {
  nombre: 'el nombre',
  fecha_nacimiento: 'la fecha de nacimiento',
  rut_apoderado: 'el RUT del apoderado',
  curso: 'el curso',
  genero: 'el género',
};

function labelFor(col: string): string {
  return fieldLabels[col] || col.replace(/_/g, ' ');
}

export function toUserMessage(err: any): string {
  const e: PgLikeError = err || {};
  const msg = (e.message || '').toString();
  const low = msg.toLowerCase();
  const code = (e.code || '').toString();

  // Not-null: 23502 or pattern
  const nn = msg.match(/null value in column "([^"]+)"/i);
  if (code === '23502' || nn) {
    const col = nn?.[1];
    if (col) return `Falta completar ${labelFor(col)}.`;
    return 'Faltan campos obligatorios.';
  }

  // Unique violation: 23505
  if (code === '23505' || low.includes('duplicate key value')) {
    // Try to extract column name
    const c1 = msg.match(/Key \(([^)]+)\)=/);
    const col = c1?.[1];
    return col ? `Ya existe un registro con ese valor en ${labelFor(col)}.` : 'Ya existe un registro con ese valor.';
  }

  // FK violation: 23503
  if (code === '23503' || low.includes('foreign key violation')) {
    return 'No se puede completar la acción porque hay datos relacionados.';
  }

  // Check violation: 23514
  if (code === '23514') {
    return 'Uno de los datos no cumple con las reglas requeridas.';
  }

  // Invalid input syntax / casting
  if (code === '22P02' || low.includes('invalid input')) {
    return 'Hay un dato con formato inválido. Revisa los campos e inténtalo nuevamente.';
  }

  // String too long
  if (code === '22001' || low.includes('value too long')) {
    return 'Uno de los textos es demasiado largo.';
  }

  // Permission / RLS
  if (code === '42501' || low.includes('permission denied') || low.includes('rls')) {
    return 'No tienes permisos para realizar esta acción.';
  }

  // Storage / network friendly fallbacks
  if (low.includes('fetch') || low.includes('network')) {
    return 'No se pudo conectar con el servidor. Intenta nuevamente.';
  }

  // Default
  return 'No se pudo completar la operación. Intenta nuevamente.';
}
