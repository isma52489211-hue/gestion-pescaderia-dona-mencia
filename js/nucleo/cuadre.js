// Cálculo del cuadre: lo que debería haber en caja según el género, frente a lo cobrado.
// Funciones puras (sin pantalla ni base de datos) para poder probarlas automáticamente.
// Dinero en céntimos enteros y cantidades en milésimas enteras (ver numeros.js).

import { importe } from './numeros.js';

export const TOLERANCIA_INICIAL = { fijo: 300, porcentaje: 1 }; // 3 € o el 1 % de lo vendido, lo que sea mayor

// ---------- Orden de las salidas respecto a los cambios de precio ----------
// Cada retirada o merma y cada cambio de precio llevan su hora («10:00») y, si coinciden en el
// mismo minuto, su orden dentro del minuto (1, 2, 3…; sin orden cuenta como 1). Igual que en Luque.

export const ORDEN_MAXIMO = 99;
export const horaValida = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(h ?? ''));
export const ordenValido = (o) => Number.isInteger(o) && o >= 1 && o <= ORDEN_MAXIMO;

// ¿Pasó «a» antes (-1) o después (1) que «b»? 0 = no se puede saber (falta la hora o coinciden hora y orden).
export function compararMomento(a, b) {
  if (!horaValida(a.hora) || !horaValida(b.hora)) return 0;
  if (a.hora !== b.hora) return a.hora < b.hora ? -1 : 1;
  const oa = a.orden ?? 1;
  const ob = b.orden ?? 1;
  return oa === ob ? 0 : oa < ob ? -1 : 1;
}

// Las salidas que no se sabe si fueron antes o después de algún cambio de precio.
// Sin cambios de precio el orden da igual: nunca hay dudas.
export function salidasDudosas(cambios = [], salidas = []) {
  if (!cambios.length) return [];
  return salidas.filter((s) => cambios.some((c) => compararMomento(s, c) === 0));
}

// Lo vendido de un producto en un día.
//
//   inicio   cantidad con la que empieza el día
//   sobra    cantidad que queda al cerrar. null = todavía sin contar (¡no es lo mismo que 0!)
//   salidas  retiradas y mermas: género que sale sin venderse.
//            Lista [{ cantidad, hora, orden }]: cada una resta del tramo de precio en que ocurrió.
//            Un número (forma antigua) = todas al final del día, después del último cambio de precio:
//            es la regla con la que se cerraron los días antes de diciembre de 2026.
//   mermaPct % que se pierde al limpiar (salmón, atún): se vende menos peso del que sale
//   pvp      precio de venta al empezar el día
//   coste    precio de compra, para la ganancia (null = no se sabe)
//   cambios  cambios de precio durante el día: [{ quedaban, pvp, hora, orden }] en orden.
//            «quedaban» es lo que había en el mostrador en el momento del cambio.
//
// Si hay cambios de precio y no se sabe el orden de alguna salida, no se da importe (null) y
// se avisa con 'orden-dudoso': no se inventa.
export function ventaProducto({ inicio, sobra = null, salidas = 0, mermaPct = 0, pvp = null, coste = null, cambios = [] }) {
  const avisos = [];
  const sinImporte = (extra = {}) => ({ contado: false, vendido: null, neto: null, importe: null, costeVendido: null, tramos: [], avisos, ...extra });
  if (sobra == null) return sinImporte();

  const lista = Array.isArray(salidas) ? salidas : (salidas ? [{ cantidad: salidas, alFinal: true }] : []);
  const totalSalidas = lista.reduce((s, x) => s + x.cantidad, 0);

  // En qué tramo de precio cae cada salida: tantos cambios como hubo antes de ella
  const porTramo = new Array(cambios.length + 1).fill(0);
  if (cambios.length) {
    const dudosas = salidasDudosas(cambios, lista.filter((s) => !s.alFinal));
    if (dudosas.length) {
      avisos.push('orden-dudoso');
      return sinImporte({ contado: true, ordenDudoso: true });
    }
  }
  for (const s of lista) {
    const tramo = s.alFinal ? cambios.length : cambios.filter((c) => compararMomento(c, s) < 0).length;
    porTramo[tramo] += s.cantidad;
  }
  const todasAlFinal = porTramo.slice(0, -1).every((x) => x === 0);

  const precios = [pvp, ...cambios.map((c) => c.pvp)];
  const cantidades = []; // lo vendido en cada tramo
  if (todasAlFinal) {
    // Todo lo que sale sin venderse, después del último cambio (o no hay cambios)
    let fin = sobra + totalSalidas;
    if (fin > inicio) {
      avisos.push('sobra-mas-que-inicio');
      fin = inicio;
    }
    // Puntos de control: inicio → cada cambio de precio → final. Nunca puede haber más que antes.
    const puntos = [inicio];
    for (const c of cambios) {
      let q = c.quedaban;
      const anterior = puntos[puntos.length - 1];
      if (q > anterior || q < fin) {
        avisos.push('cambio-de-precio-incoherente');
        q = Math.min(anterior, Math.max(fin, q));
      }
      puntos.push(q);
    }
    puntos.push(fin);
    for (let i = 0; i < precios.length; i++) cantidades.push(puntos[i] - puntos[i + 1]);
  } else {
    // Cada tramo: lo que había al empezarlo − lo que salió sin venderse en él − lo que había al acabarlo
    if (sobra + totalSalidas > inicio) avisos.push('sobra-mas-que-inicio');
    const puntos = [inicio, ...cambios.map((c) => c.quedaban), sobra];
    for (let i = 0; i < precios.length; i++) {
      const cantidad = puntos[i] - porTramo[i] - puntos[i + 1];
      if (cantidad < 0) avisos.push('cambio-de-precio-incoherente');
      cantidades.push(Math.max(0, cantidad));
    }
  }

  const factor = 1 - mermaPct / 100;
  const tramos = [];
  let vendido = 0;
  let neto = 0;
  let total = 0;
  for (let i = 0; i < precios.length; i++) {
    const cantidad = cantidades[i];
    if (cantidad <= 0) continue;
    const cantidadNeta = Math.round(cantidad * factor);
    if (precios[i] == null) avisos.push('sin-precio');
    const euros = precios[i] == null ? 0 : importe(cantidadNeta, precios[i]);
    tramos.push({ cantidad, neto: cantidadNeta, pvp: precios[i], importe: euros });
    vendido += cantidad;
    neto += cantidadNeta;
    total += euros;
  }

  return {
    contado: true,
    vendido,
    neto,
    importe: total,
    costeVendido: coste == null ? null : importe(vendido, coste),
    tramos,
    avisos: [...new Set(avisos)],
  };
}

// Lo cobrado en el día.
//   contado     efectivo que hay en el cajón al cerrar (null = sin contar)
//   fondo       efectivo con el que se abrió
//   movimientos dinero que ha salido del cajón durante el día: [{ tipo: 'gasto' | 'retirada', importe, concepto }]
export function cobradoEnCaja({ contado = null, fondo = 0, tarjeta = 0, bizum = 0, movimientos = [] }) {
  const gastos = movimientos.filter((m) => m.tipo === 'gasto').reduce((s, m) => s + m.importe, 0);
  const retiradas = movimientos.filter((m) => m.tipo === 'retirada').reduce((s, m) => s + m.importe, 0);
  if (contado == null) {
    return { contada: false, efectivoVendido: null, cobrado: null, gastos, retiradas };
  }
  // Lo que salió del cajón también se cobró: hay que sumarlo de vuelta
  const efectivoVendido = contado - fondo + gastos + retiradas;
  return { contada: true, efectivoVendido, cobrado: efectivoVendido + (tarjeta || 0) + (bizum || 0), gastos, retiradas };
}

// Compara lo que debería haber con lo cobrado. Pesando género nunca sale al céntimo:
// dentro del margen se considera que cuadra, pero la diferencia exacta se enseña siempre.
export function compararCaja(teorico, cobrado, tolerancia = TOLERANCIA_INICIAL) {
  const diferencia = cobrado - teorico;
  const margen = Math.max(tolerancia.fijo, Math.round((teorico * tolerancia.porcentaje) / 100));
  const estado = Math.abs(diferencia) <= margen ? 'cuadra' : diferencia < 0 ? 'falta' : 'sobra';
  return { diferencia, margen, estado };
}

// El día completo. «productos» es una lista de { id, nombre, ...datos de ventaProducto }.
export function cuadreDelDia({ productos = [], caja = {}, tolerancia = TOLERANCIA_INICIAL }) {
  const lineas = productos
    .filter((p) => p.inicio > 0)
    .map((p) => ({ id: p.id, nombre: p.nombre, inicio: p.inicio, ...ventaProducto(p) }));

  const sinContar = lineas.filter((l) => !l.contado);
  const contadas = lineas.filter((l) => l.contado);
  const teorico = contadas.reduce((s, l) => s + (l.importe ?? 0), 0);
  const cobro = cobradoEnCaja(caja);

  // La ganancia solo es fiable si se sabe el coste de todo lo vendido
  const conCoste = contadas.filter((l) => l.costeVendido != null);
  const ganancia = conCoste.reduce((s, l) => s + l.importe - l.costeVendido, 0);

  // Sin precio, lo vendido contaría como 0 € y el cuadre saldría mal
  const sinPrecio = contadas.filter((l) => l.avisos.includes('sin-precio'));

  // Sin saber si una retirada o merma fue antes o después de una rebaja, la línea no tiene importe
  const ordenDudoso = contadas.filter((l) => l.ordenDudoso);

  // El cuadre solo se da por bueno si no queda nada sin contar, sin precio ni con el orden dudoso
  const completo = sinContar.length === 0 && sinPrecio.length === 0 && ordenDudoso.length === 0 && cobro.contada && lineas.length > 0;

  return {
    lineas,
    sinContar: sinContar.map((l) => l.nombre),
    sinPrecio: sinPrecio.map((l) => l.nombre),
    ordenDudoso: ordenDudoso.map((l) => l.nombre),
    teorico,
    caja: cobro,
    ganancia,
    gananciaCompleta: conCoste.length === contadas.length,
    completo,
    resultado: completo ? compararCaja(teorico, cobro.cobrado, tolerancia) : null,
  };
}
