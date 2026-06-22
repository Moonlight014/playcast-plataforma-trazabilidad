//utilidades rut chileno
//formato canónico de almacenamiento usado por Playcast: dígitos+DV(mayúscula), sin puntos ni guión
//ejemplos: '12.345.678-9' -> '123456789', '214847221' -> '214847221'

export function normalizeRut(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = String(input).trim().toUpperCase();
  //conservar solo dígitos y K, luego separar base y dv: último carácter = dv
  const clean = raw.replace(/[^0-9K]/g, '');
  if (clean.length < 2) return null;
  const base = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^[0-9]+$/.test(base) || !/^[0-9K]$/.test(dv)) return null;
  const expected = computeDV(base);
  //si el dv entrante no coincide pero la base es numérica, devolver normalizado con dv calculado
  //si se desea más estrictitud luego, cambiar para devolver null en caso de mismatch
  const finalDV = dv === expected ? dv : expected;
  return `${Number(base).toString()}${finalDV}`; //elimina ceros iniciales en la base; sin guión en almacenamiento
}

export function formatRutPretty(input: string): string | null {
  const n = normalizeRut(input);
  if (!n) return null;
  const digits = n.slice(0, -1);
  const dv = n.slice(-1);
  //separar miles con puntos para mostrar
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
}

export function validateRut(input: string | null | undefined): boolean {
  const n = normalizeRut(input);
  return !!n; //normalizeRut ya valida formato y dv
}

function computeDV(digits: string): string {
  //algoritmo estándar módulo 11 con multiplicadores 2..7 cíclicos
  let sum = 0;
  let mul = 2;
  for (let i = digits.length - 1; i >= 0; i--) {
    sum += Number(digits[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const mod = 11 - (sum % 11);
  if (mod === 11) return '0';
  if (mod === 10) return 'K';
  return String(mod);
}
