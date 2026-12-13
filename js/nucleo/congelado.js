// El congelado: stock de la tienda, lo que llega, lo que queda al cerrar y lo que hay que reponer.
// Funciones puras, con pruebas automáticas.
//
// A diferencia del fresco, el congelado no se trae cada mañana: se queda en la tienda de un día para otro.
//
//   producto.stockPartida = { fecha, cantidad }   lo que había al empezar ese día, la primera vez que se apunta
//   producto.stockIdeal   cantidad que conviene tener en la tienda (para la lista de reposición)
//   dias[f].congelado[id] = { llega, queda, sinVenta, pvp, coste, habia }
//     llega     lo que llega ese día del almacén
//     queda     lo que queda al cerrar (contado a ciegas)
//     sinVenta  true = «no se ha vendido nada» (sin enseñar cuánto había)
//     pvp/coste se fijan al terminar el cierre, para que un cambio de precio no mueva los días antiguos
//     habia     lo que había (inicio + llega), fijado al terminar el cierre: corregir o borrar un día
//               anterior ya no mueve un día cerrado. Solo vale mientras el día está cerrado.
//
// Lo vendido = lo que había + lo que llega − lo que queda − retiradas y mermas.
// Cantidades en milésimas y dinero en céntimos.

import { sumarDias } from './fechas.js';

export const esCongelado = (p) => p.tipo === 'congelado';

// Retiradas y mermas de un producto en un día (las apunta el cierre)
export const salidasDe = (dias, fecha, id) => (dias[fecha]?.salidas || [])
  .filter((s) => s.producto === id)
  .reduce((suma, s) => suma + s.cantidad, 0);

const datosDia = (dias, fecha, id) => dias[fecha]?.congelado?.[id] || {};

// Lo que había fijado al cerrar (null si el día no está cerrado o no se fijó)
const habiaFijado = (dias, fecha, id) => (dias[fecha]?.cerrado ? datosDia(dias, fecha, id).habia ?? null : null);

// Lo que queda al cerrar un día: lo contado o, si «no se ha vendido nada», lo que había menos lo que salió.
// null = sin contar.
function quedaAlCerrar(c, habia, salidas) {
  if (c.queda != null) return c.queda;
  if (c.sinVenta) return Math.max(0, habia - salidas);
  return null;
}

// El congelado se recuenta a diario. Un día apuntado (está en «dias») en el que había congelado y no
// se contó queda PENDIENTE de recuento: no se sabe cuánto se vendió ese día, y por eso tampoco con
// cuánto empezó el siguiente. Sus ventas no se pasan al día siguiente ni se reparten entre los dos.
//
// Recorre los días anteriores: { stock, pendientes }.
//   stock       lo que habría al empezar el día si en los pendientes no se hubiera vendido nada
//               (solo sirve de orientación para la reposición, nunca para el cuadre)
//   pendientes  fechas anteriores sin recuento desde el último dato fiable (un recuento o un día
//               cerrado con el stock fijado). Si hay alguna, el día no puede cuadrar su congelado.
function recorrerAnteriores(dias, producto, fecha) {
  const partida = producto.stockPartida;
  if (!partida || fecha < partida.fecha) return null;
  let stock = partida.cantidad;
  let pendientes = [];
  const anteriores = Object.keys(dias).filter((f) => f >= partida.fecha && f < fecha).sort();
  for (const f of anteriores) {
    const c = datosDia(dias, f, producto.id);
    const salidas = salidasDe(dias, f, producto.id);
    const fijado = habiaFijado(dias, f, producto.id);
    if (fijado != null) pendientes = []; // un día cerrado con el stock fijado es un punto de partida fiable
    const habia = fijado ?? (c.aperturaReal ?? stock) + (c.llega || 0);
    const queda = quedaAlCerrar(c, habia, salidas);
    if (queda != null) {
      stock = queda;
      pendientes = [];
    } else {
      stock = Math.max(0, habia - salidas);
      if (habia > 0) pendientes.push(f);
    }
  }
  return { stock, pendientes };
}

// Stock al empezar un día, antes de lo que llegue. null = no se sabe (falta el stock de partida).
// Con días anteriores pendientes de recuento es solo una estimación: ver diasPendientesAntes.
export function inicioDelDia(dias, producto, fecha) {
  return datosDia(dias,fecha,producto.id).aperturaReal ?? recorrerAnteriores(dias, producto, fecha)?.stock ?? null;
}

// Días anteriores pendientes de recuento que impiden saber con cuánto empezó este día
export function diasPendientesAntes(dias, producto, fecha) {
  if (datosDia(dias,fecha,producto.id).aperturaReal != null || habiaFijado(dias, fecha, producto.id) != null) return []; // cerrado y firmado: no se recalcula
  return recorrerAnteriores(dias, producto, fecha)?.pendientes ?? [];
}

// Stock según el último recuento, contando lo que haya llegado hasta hoy
export const stockActual = (dias, producto, hoy) => inicioDelDia(dias, producto, sumarDias(hoy, 1));

// Todo lo de un producto congelado en un día
export function lineaCongelado(dias, producto, fecha) {
  const c = datosDia(dias, fecha, producto.id);
  const fijado = habiaFijado(dias, fecha, producto.id);
  const inicio = fijado != null ? fijado - (c.llega || 0) : inicioDelDia(dias, producto, fecha);
  const habia = inicio == null ? null : inicio + (c.llega || 0);
  const salidas = salidasDe(dias, fecha, producto.id);
  const queda = habia == null ? null : quedaAlCerrar(c, habia, salidas);
  return {
    inicio,
    llega: c.llega ?? null,
    habia,
    queda,
    sinVenta: !!c.sinVenta,
    contado: queda != null,
    // Días anteriores sin recuento: lo vendido hoy no se puede saber (no se usa el recuento de hoy
    // para tapar el de otro día)
    pendientesAntes: diasPendientesAntes(dias, producto, fecha),
    salidas,
    pvp: c.pvp ?? producto.pvp ?? null,
    coste: c.desdeReparto ? (c.coste ?? null) : c.coste ?? producto.coste ?? null,
  };
}

// Los congelados que cuentan en un día: los que tenían algo en la tienda (aunque estén archivados)
// En un día cerrado con el stock fijado, solo los que se fijaron al cerrar.
export const congeladosDelDia = (dias, productos, fecha) => productos
  .filter((p) => esCongelado(p) && (dias[fecha]?.cerrado?.stockFijo
    ? (datosDia(dias, fecha, p.id).habia || 0) > 0
    : (lineaCongelado(dias, p, fecha).habia || 0) > 0));

// Congelados en uso de los que todavía no se sabe cuánto hay
export const sinStockDePartida = (productos, fecha) => productos
  .filter((p) => esCongelado(p) && !p.archivado && (!p.stockPartida || p.stockPartida.fecha > fecha));

// ---------- Apuntar ----------

function guardarDato(dias, producto, fecha, cambios) {
  if (dias[fecha]?.cerrado) return { error: 'cerrado' };
  if (inicioDelDia(dias, producto, fecha) == null) return { error: 'sin-stock' };
  const dia = (dias[fecha] ||= { genero: {}, caja: {} });
  const todos = (dia.congelado ||= {});
  const c = (todos[producto.id] ||= {});
  for (const [k, v] of Object.entries(cambios)) {
    if (v == null || v === false) delete c[k];
    else c[k] = v;
  }
  if (!Object.keys(c).length) delete todos[producto.id];
  if (!Object.keys(todos).length) delete dia.congelado;
  return {};
}

// Lo que llega del almacén ese día. null o 0 = nada.
export const ponerLlegada = (dias, producto, fecha, valor) => guardarDato(dias, producto, fecha, { llega: valor || null });

// Lo que queda al cerrar. null = sin contar (no es lo mismo que 0).
export const ponerQueda = (dias, producto, fecha, valor) => guardarDato(dias, producto, fecha, { queda: valor, sinVenta: null });

export const ponerSinVenta = (dias, producto, fecha) => guardarDato(dias, producto, fecha, { queda: null, sinVenta: true });

// Al terminar el cierre se fijan el precio y el coste del día
export function fijarPreciosCongelado(dias, productos, fecha) {
  for (const p of congeladosDelDia(dias, productos, fecha)) {
    const todos = (dias[fecha].congelado ||= {});
    const c = (todos[p.id] ||= {});
    if (c.pvp == null && p.pvp != null) c.pvp = p.pvp;
    if (!c.desdeReparto && c.coste == null && p.coste != null) c.coste = p.coste;
  }
}

// Al terminar el cierre se fija lo que había de cada congelado (ver «habia» arriba).
// Se llama con el día ya marcado como cerrado o justo antes de marcarlo.
export function fijarStockCongelado(dias, productos, fecha) {
  const lista = productos.filter(esCongelado).map((p) => ({ p, habia: lineaCongelado(dias, p, fecha).habia }));
  for (const { p, habia } of lista) {
    if (!(habia > 0)) continue;
    const todos = (dias[fecha].congelado ||= {});
    const c = (todos[p.id] ||= {});
    c.habia ??= habia;
  }
}

// Al reabrir, lo fijado se suelta para que se pueda corregir
export function soltarStockCongelado(dias, fecha) {
  const todos = dias[fecha]?.congelado;
  if (!todos) return;
  for (const [id, c] of Object.entries(todos)) {
    delete c.habia;
    if (!Object.keys(c).length) delete todos[id];
  }
  if (!Object.keys(todos).length) delete dias[fecha].congelado;
}

// La primera vez: cuánto hay en la tienda al empezar ese día. Después, el stock lo llevan los cierres.
export function ponerStockPartida(producto, fecha, cantidad) {
  if (cantidad == null || cantidad < 0) return { error: 'sin-cantidad' };
  if (producto.stockPartida && producto.stockPartida.fecha <= fecha) return { error: 'ya-tiene' };
  producto.stockPartida = { fecha, cantidad };
  return {};
}

// ---------- Reposición ----------

// Lo que falta para llegar al stock ideal. Por unidades, siempre unidades enteras.
export function reposicion(dias, productos, hoy) {
  return productos
    .filter((p) => esCongelado(p) && !p.archivado && p.stockIdeal > 0)
    .map((p) => {
      const actual = stockActual(dias, p, hoy);
      let falta = actual == null ? null : Math.max(0, p.stockIdeal - actual);
      if (falta && p.unidad === 'ud') falta = Math.ceil(falta / 1000) * 1000;
      return { producto: p, actual, ideal: p.stockIdeal, falta };
    });
}

// La lista para enviar por WhatsApp. «formatear» escribe una cantidad (kg o unidades).
export function textoReposicion(lista, fechaTexto, formatear) {
  const pedir = lista.filter((x) => x.falta > 0);
  if (!pedir.length) return '';
  return [
    `Reposición de congelado · Doña Mencía · ${fechaTexto}`,
    '',
    ...pedir.map((x) => `- ${x.producto.nombre}${x.producto.formato ? ` (${x.producto.formato})` : ''}: ${formatear(x.producto, x.falta)}`),
  ].join('\n');
}
