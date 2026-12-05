// Números de la app.
// Regla de oro: nunca se guardan decimales.
//   · Dinero   → céntimos enteros   (12,90 € = 1290)
//   · Cantidad → milésimas enteras  (2,5 kg = 2500; 3 bolsas = 3000)
// Así las sumas son exactas y no aparecen errores de redondeo.

// Convierte lo que escribe una persona («12,90», «1.250,5», «3.2», « 4 kg ») en un número.
// Devuelve null si está vacío o no es un número válido. No admite negativos.
export function aNumero(texto) {
  if (texto == null) return null;
  let t = String(texto).trim().replace(/\s|€|kg|uds?/gi, '');
  if (!t) return null;
  // Con coma, los puntos son separadores de miles; sin coma, el punto es el decimal
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// ---------- Dinero ----------
// En euros no se adivina lo que se quiso escribir:
//   «1250», «1250,50», «1.250,50», «12.50», «12,50»  → valen
//   «1.250» o «1,250» (un solo separador y 3 cifras detrás) → AMBIGUO: ¿mil doscientos cincuenta
//   o uno con veinticinco? No se guarda; hay que escribirlo sin dudas.
//   más de dos decimales, separadores mal puestos, negativos → mal escrito (ni se redondea ni vale 0)
// (Los kilos no cambian: «1,250» sigue siendo 1,25 kg.)

export const MENSAJE_AMBIGUO = 'Importe ambiguo. Si querías poner mil doscientos cincuenta euros, escribe 1250 o 1250,00';

// Devuelve { valor } (céntimos, o null si está vacío) o { error: 'ambiguo' | 'mal' }
export function revisarImporte(texto) {
  const t = String(texto ?? '').trim().replace(/\s|€/g, '');
  if (!t) return { valor: null };
  let entero;
  let decimales = '';
  if (/^\d+$/.test(t)) entero = t;
  else if (/^\d+[.,]\d{3}$/.test(t)) return { error: 'ambiguo' };
  else if (/^\d*[.,]\d{0,2}$/.test(t) && /\d/.test(t)) [entero, decimales] = t.split(/[.,]/);
  else if (/^\d{1,3}(\.\d{3})+,\d{0,2}$/.test(t)) [entero, decimales] = [t.split(',')[0].replace(/\./g, ''), t.split(',')[1]];
  else return { error: 'mal' };
  return { valor: Number(entero || '0') * 100 + Number((decimales + '00').slice(0, 2)) };
}

// El texto de error para una casilla de dinero mal escrita
export const textoErrorImporte = (texto) => (revisarImporte(texto).error === 'ambiguo'
  ? MENSAJE_AMBIGUO
  : 'Escribe solo un número, por ejemplo 150 o 12,50 (como mucho dos decimales).');

export function aCentimos(texto) {
  const r = revisarImporte(texto);
  return r.error ? null : r.valor;
}

export function aMilesimas(texto) {
  const n = aNumero(texto);
  return n == null ? null : Math.round(n * 1000);
}

// Para productos que se cuentan por unidades enteras (bolsas, cajas)
export function aUnidades(texto) {
  const n = aNumero(texto);
  return n == null || !Number.isInteger(n) ? null : n * 1000;
}

const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const decimales = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 });

export const fmtEuros = (centimos) => euros.format((centimos || 0) / 100);
export const fmtKg = (milesimas) => `${decimales.format((milesimas || 0) / 1000)} kg`;
export const fmtUnidades = (milesimas) => {
  const n = (milesimas || 0) / 1000;
  return `${decimales.format(n)} ${n === 1 ? 'ud' : 'uds'}`;
};

// Para volver a enseñar un valor dentro de una casilla
export const centimosATexto = (c) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
export const milesimasATexto = (m) => (m == null ? '' : String(m / 1000).replace('.', ','));

// Importe de una cantidad a un precio por kilo o por unidad
export const importe = (milesimas, centimosPorUnidad) => Math.round((milesimas * centimosPorUnidad) / 1000);
