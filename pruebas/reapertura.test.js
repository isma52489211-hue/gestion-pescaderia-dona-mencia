// Pruebas de la revisión antes de la reapertura (diciembre de 2026).
// Cada bloque reproduce un fallo encontrado en la auditoría: estas pruebas fallaban antes de corregirlo.
// Datos ficticios.

import test from 'node:test';
import assert from 'node:assert/strict';
import { ponerDato, ponerFondo, ponerCambio, borrarDia } from '../js/nucleo/dia.js';
import {
  ponerSobra, ponerSalida, cambiarMomentoSalida, ponerCaja, estadoCierre, terminarCierre, reabrirCierre, cuadreDeUnDia,
  completarCierres,
} from '../js/nucleo/cierre.js';
import { ventaProducto } from '../js/nucleo/cuadre.js';
import { ponerStockPartida, ponerQueda, lineaCongelado } from '../js/nucleo/congelado.js';
import { revisarProducto } from '../js/nucleo/productos.js';
import { APP, revisarCopia, diferenciasCopia } from '../js/nucleo/copia.js';
import { resumenPeriodo } from '../js/nucleo/resumen.js';

const DIA = '2026-12-09';
const boqueron = { id: 'boqueron', nombre: 'Boquerón', tipo: 'fresco', unidad: 'kg', pvp: 800, coste: 400, mermaPct: 0 };

// Boquerón: 5 kg a 8 €/kg. Rebaja a 6 €/kg a las 10:00 pesando 3 kg. Traslado de 1 kg a Baena. Sobra 1 kg.
// Caja: fondo 150 €, tarjeta 15 €, Bizum 5 € y el efectivo que haga falta para «cobrado».
function boqueronDelDia(traslado, cobrado = 2000) {
  const dias = {};
  ponerDato(dias, boqueron, DIA, 'inicio', 5000);
  ponerFondo(dias, DIA, 15000);
  ponerCambio(dias, boqueron, DIA, { quedaban: 3000, pvp: 600, hora: '10:00', orden: 2 });
  ponerSalida(dias, [boqueron], DIA, { producto: 'boqueron', tipo: 'retirada', cantidad: 1000, motivo: 'a Baena', ...traslado });
  ponerSobra(dias, boqueron, DIA, 1000);
  ponerCaja(dias, DIA, 'contado', 15000 + cobrado - 2000);
  ponerCaja(dias, DIA, 'tarjeta', 1500);
  ponerCaja(dias, DIA, 'bizum', 500);
  return dias;
}
const teorico = (dias) => cuadreDeUnDia(dias, [boqueron], DIA).teorico;

// ---------- 1. Traslados y rebajas: cada salida en su tramo de precio ----------

test('boquerón: traslado antes de la rebaja (mismo minuto, orden 1) → 20 €', () => {
  const dias = boqueronDelDia({ hora: '10:00', orden: 1 });
  const r = cuadreDeUnDia(dias, [boqueron], DIA);
  assert.equal(r.teorico, 2000);
  assert.deepEqual(r.lineas[0].tramos.map((t) => [t.cantidad, t.pvp]), [[1000, 800], [2000, 600]]);
});

test('boquerón: traslado después de la rebaja (mismo minuto, orden 3) → 22 €', () => {
  assert.equal(teorico(boqueronDelDia({ hora: '10:00', orden: 3 })), 2200);
});

test('boquerón: mismo minuto y mismo orden → sin cuadre y cierre bloqueado', () => {
  const dias = boqueronDelDia({ hora: '10:00', orden: 2 });
  const r = cuadreDeUnDia(dias, [boqueron], DIA);
  assert.equal(r.lineas[0].importe, null);
  assert.equal(r.completo, false);
  assert.equal(r.resultado, null);
  assert.deepEqual(r.ordenDudoso, ['Boquerón']);
  const e = estadoCierre(dias, [boqueron], DIA);
  assert.equal(e.listo, false);
  assert.deepEqual(e.faltan.find((f) => f.tipo === 'orden-dudoso')?.productos, ['Boquerón']);
  assert.equal(terminarCierre(dias, [boqueron], DIA, '13:40').error, 'faltan-datos');
});

test('boquerón: sin decir el orden, en el mismo minuto que la rebaja, también se bloquea', () => {
  const dias = boqueronDelDia({ hora: '10:00' });
  // rebaja sin orden: los dos cuentan como 1
  delete dias[DIA].genero.boqueron.cambios[0].orden;
  assert.equal(teorico(dias), 0); // nada sumado: la única línea está sin importe
  assert.equal(cuadreDeUnDia(dias, [boqueron], DIA).completo, false);
});

test('boquerón: apuntado tarde con su hora real (09:59) → 20 €; a las 10:01 → 22 €', () => {
  assert.equal(teorico(boqueronDelDia({ hora: '09:59' })), 2000);
  assert.equal(teorico(boqueronDelDia({ hora: '10:01' })), 2200);
});

test('boquerón: traslado sin hora con una rebaja ese día → bloqueado (no se inventa el orden)', () => {
  const dias = boqueronDelDia({});
  assert.equal(cuadreDeUnDia(dias, [boqueron], DIA).completo, false);
  assert.equal(estadoCierre(dias, [boqueron], DIA).listo, false);
  // Al poner la hora, se puede cerrar
  assert.deepEqual(cambiarMomentoSalida(dias, DIA, 0, { hora: '09:30' }), {});
  assert.equal(estadoCierre(dias, [boqueron], DIA).listo, true);
  assert.equal(teorico(dias), 2000);
});

test('boquerón: traslado antes y cobrados 20 € → cuadra al céntimo; cobrados 22 € → sobran 2 €', () => {
  const bien = cuadreDeUnDia(boqueronDelDia({ hora: '09:59' }, 2000), [boqueron], DIA);
  assert.deepEqual([bien.resultado.diferencia, bien.resultado.estado], [0, 'cuadra']);
  const de_mas = cuadreDeUnDia(boqueronDelDia({ hora: '09:59' }, 2200), [boqueron], DIA);
  assert.equal(de_mas.resultado.diferencia, 200);
});

test('merma antes o después de una rebaja: va a su tramo', () => {
  const base = { inicio: 5000, sobra: 1000, pvp: 800, cambios: [{ quedaban: 3000, pvp: 600, hora: '11:00' }] };
  assert.equal(ventaProducto({ ...base, salidas: [{ cantidad: 1000, hora: '10:30' }] }).importe, 2000);
  assert.equal(ventaProducto({ ...base, salidas: [{ cantidad: 1000, hora: '12:00' }] }).importe, 2200);
});

test('varias rebajas con salidas entre medias', () => {
  // 10 kg a 10 €. Merma 1 kg a las 9. Rebaja a 8 € (quedaban 6) a las 10. Traslado 1 kg a las 11.
  // Rebaja a 5 € (quedaban 3) a las 12. Sobra 1.
  const r = ventaProducto({
    inicio: 10000, sobra: 1000, pvp: 1000,
    cambios: [{ quedaban: 6000, pvp: 800, hora: '10:00' }, { quedaban: 3000, pvp: 500, hora: '12:00' }],
    salidas: [{ cantidad: 1000, hora: '09:00' }, { cantidad: 1000, hora: '11:00' }],
  });
  // 10 − 1 − 6 = 3 kg × 10 = 30; 6 − 1 − 3 = 2 kg × 8 = 16; 3 − 1 = 2 kg × 5 = 10
  assert.deepEqual(r.tramos.map((t) => t.cantidad), [3000, 2000, 2000]);
  assert.equal(r.importe, 5600);
});

test('sin rebajas no hace falta la hora de las salidas', () => {
  const r = ventaProducto({ inicio: 5000, sobra: 1000, pvp: 800, salidas: [{ cantidad: 1000 }] });
  assert.equal(r.importe, 2400);
});

test('la hora y el orden se revisan al apuntar una salida', () => {
  const dias = {};
  ponerDato(dias, boqueron, DIA, 'inicio', 5000);
  const salida = { producto: 'boqueron', tipo: 'retirada', cantidad: 1000 };
  assert.equal(ponerSalida(dias, [boqueron], DIA, { ...salida, hora: '25:00' }).error, 'hora-mal');
  assert.equal(ponerSalida(dias, [boqueron], DIA, { ...salida, hora: '10:00', orden: 0 }).error, 'orden-mal');
  assert.equal(ponerSalida(dias, [boqueron], DIA, { ...salida, hora: '10:00', orden: 100 }).error, 'orden-mal');
  assert.deepEqual(ponerSalida(dias, [boqueron], DIA, { ...salida, hora: '10:00', orden: 2 }), {});
  assert.deepEqual(dias[DIA].salidas[0], { ...salida, hora: '10:00', orden: 2 });
});

// ---------- 2. Los días cerrados no cambian en silencio ----------

test('al cerrar se guarda la firma del cuadre y la regla con la que se calculó', () => {
  const dias = boqueronDelDia({ hora: '09:59' });
  assert.deepEqual(terminarCierre(dias, [boqueron], DIA, '13:40'), {});
  const c = dias[DIA].cerrado;
  assert.equal(c.regla, 2);
  assert.deepEqual(c.firma, { teorico: 2000, cobrado: 2000, diferencia: 0, estado: 'cuadra', ganancia: 800 }); // 20 € − 3 kg × 4 €
  const r = cuadreDeUnDia(dias, [boqueron], DIA);
  assert.equal(r.cambiadoDesdeCierre, false);
});

test('día cerrado con la regla anterior: conserva su cifra (22 €) y queda marcado, no se recalcula', () => {
  const dias = boqueronDelDia({}); // traslado sin hora: hoy estaría bloqueado
  dias[DIA].cerrado = { hora: '13:40' }; // cerrado con la versión anterior (sin «regla»)
  const r = cuadreDeUnDia(dias, [boqueron], DIA);
  assert.equal(r.teorico, 2200);
  assert.equal(r.completo, true);
  assert.equal(r.reglaAnterior, true);
  assert.equal(r.lineas[0].reglaAnterior, true);
  // Y sigue contando en el resumen como antes
  assert.equal(resumenPeriodo(dias, [boqueron], DIA, DIA).totales.teorico, 2200);
});

test('F1: el precio del catálogo cambia después de cerrar → el día cerrado no se mueve', () => {
  const merluza = { id: 'merluza', nombre: 'Merluza', tipo: 'fresco', unidad: 'kg', pvp: null, coste: null, mermaPct: 0 };
  const dias = {};
  ponerDato(dias, merluza, DIA, 'inicio', 5000); // sin precio en el catálogo todavía
  merluza.pvp = 1000; merluza.coste = 600; // se pone después en el catálogo
  ponerFondo(dias, DIA, 5000);
  ponerSobra(dias, merluza, DIA, 1000);
  ponerCaja(dias, DIA, 'contado', 9000); ponerCaja(dias, DIA, 'tarjeta', 0); ponerCaja(dias, DIA, 'bizum', 0);
  assert.deepEqual(terminarCierre(dias, [merluza], DIA, '13:40'), {});
  const antes = cuadreDeUnDia(dias, [merluza], DIA);
  assert.equal(antes.teorico, 4000);
  merluza.pvp = 1290; merluza.coste = 900;
  const despues = cuadreDeUnDia(dias, [merluza], DIA);
  assert.equal(despues.teorico, 4000);
  assert.equal(despues.ganancia, antes.ganancia);
  assert.equal(despues.resultado.estado, 'cuadra');
});

test('F1c: corregir el precio de un día anterior abierto no mueve un día cerrado', () => {
  const merluza = { id: 'merluza', nombre: 'Merluza', tipo: 'fresco', unidad: 'kg', pvp: null, coste: null, mermaPct: 0 };
  const dias = {};
  ponerDato(dias, merluza, '2026-12-08', 'inicio', 3000);
  ponerDato(dias, merluza, '2026-12-08', 'pvp', 1000);
  ponerDato(dias, merluza, DIA, 'inicio', 5000);
  // El día 9 hereda el precio del 8 (propuesto) pero no lo tiene guardado
  delete dias[DIA].genero.merluza.pvp;
  ponerFondo(dias, DIA, 5000);
  ponerSobra(dias, merluza, DIA, 1000);
  ponerCaja(dias, DIA, 'contado', 9000); ponerCaja(dias, DIA, 'tarjeta', 0); ponerCaja(dias, DIA, 'bizum', 0);
  assert.deepEqual(terminarCierre(dias, [merluza], DIA, '13:40'), {});
  ponerDato(dias, merluza, '2026-12-08', 'pvp', 1250);
  assert.equal(cuadreDeUnDia(dias, [merluza], DIA).teorico, 4000);
});

const gamba = { id: 'cong-gamba', nombre: 'Gamba pelada', tipo: 'congelado', unidad: 'ud', pvp: 800, coste: 500, mermaPct: 0 };

function congeladoDosDias() {
  const g = { ...gamba };
  const dias = {};
  ponerStockPartida(g, '2026-12-08', 10000);
  // Día 8: algo de fresco para poder cerrar; quedan 8 de gamba
  ponerDato(dias, boqueron, '2026-12-08', 'inicio', 1000);
  ponerQueda(dias, g, '2026-12-08', 8000);
  // Día 9: quedan 5 → vende 3 (24 €)
  ponerDato(dias, boqueron, DIA, 'inicio', 1000);
  ponerSobra(dias, boqueron, DIA, 1000);
  ponerFondo(dias, DIA, 5000);
  ponerQueda(dias, g, DIA, 5000);
  ponerCaja(dias, DIA, 'contado', 7400); ponerCaja(dias, DIA, 'tarjeta', 0); ponerCaja(dias, DIA, 'bizum', 0);
  return { dias, g };
}

test('F2: corregir el congelado de un día anterior no mueve un día cerrado', () => {
  const { dias, g } = congeladoDosDias();
  assert.deepEqual(terminarCierre(dias, [boqueron, g], DIA, '13:40'), {});
  assert.equal(cuadreDeUnDia(dias, [boqueron, g], DIA).resultado.estado, 'cuadra');
  ponerQueda(dias, g, '2026-12-08', 9000); // el día 8 sigue abierto y se corrige
  const r = cuadreDeUnDia(dias, [boqueron, g], DIA);
  assert.equal(lineaCongelado(dias, g, DIA).habia, 8000);
  assert.equal(r.teorico, 2400);
  assert.equal(r.resultado.estado, 'cuadra');
});

test('F2: un día cerrado no se puede borrar sin reabrirlo', () => {
  const { dias, g } = congeladoDosDias();
  terminarCierre(dias, [boqueron, g], DIA, '13:40');
  assert.equal(borrarDia(dias, DIA), false);
  assert.ok(dias[DIA]);
  reabrirCierre(dias, DIA);
  assert.equal(borrarDia(dias, DIA), true);
});

test('F2: reabrir un día suelta el stock fijado, para que se pueda corregir', () => {
  const { dias, g } = congeladoDosDias();
  terminarCierre(dias, [boqueron, g], DIA, '13:40');
  reabrirCierre(dias, DIA);
  ponerQueda(dias, g, '2026-12-08', 9000);
  assert.equal(lineaCongelado(dias, g, DIA).habia, 9000);
});

test('F3: no se puede pasar un producto con días apuntados de congelado a fresco (ni al revés)', () => {
  const { dias, g } = congeladoDosDias();
  const catalogo = [boqueron, g];
  const r = revisarProducto({ ...g, tipo: 'fresco' }, catalogo, g.id, dias);
  assert.ok(r.errores.tipo);
  const r2 = revisarProducto({ ...boqueron, tipo: 'congelado' }, catalogo, boqueron.id, dias);
  assert.ok(r2.errores.tipo);
  // Entre fresco, gordo y marisco sí se puede
  assert.equal(revisarProducto({ ...boqueron, tipo: 'gordo' }, catalogo, boqueron.id, dias).errores.tipo, undefined);
  // Un producto sin nada apuntado sí puede cambiar de tipo
  assert.equal(revisarProducto({ ...boqueron, tipo: 'congelado' }, catalogo, boqueron.id, {}).errores.tipo, undefined);
});

test('días cerrados con la versión anterior: al cargar se fijan precio, coste y stock tal como se ven ahora', () => {
  const merluza = { id: 'merluza', nombre: 'Merluza', tipo: 'fresco', unidad: 'kg', pvp: 1000, coste: 600, mermaPct: 0 };
  const { dias, g } = congeladoDosDias();
  ponerDato(dias, merluza, DIA, 'inicio', 2000);
  delete dias[DIA].genero.merluza.pvp;
  delete dias[DIA].genero.merluza.coste;
  ponerSobra(dias, merluza, DIA, 0);
  dias[DIA].cerrado = { hora: '13:40' };
  const datos = { productos: [boqueron, merluza, g], dias };
  const antes = cuadreDeUnDia(dias, datos.productos, DIA).teorico;
  completarCierres(datos);
  assert.equal(dias[DIA].genero.merluza.pvp, 1000);
  assert.equal(dias[DIA].congelado['cong-gamba'].habia, 8000);
  assert.equal(dias[DIA].cerrado.regla, undefined); // no se cambia la regla con la que se cerró
  merluza.pvp = 1500;
  ponerQueda(dias, g, '2026-12-08', 9000);
  assert.equal(cuadreDeUnDia(dias, datos.productos, DIA).teorico, antes);
});

// ---------- 3. Copias de seguridad ----------

const copiaDe = (datos) => ({ app: APP, fecha: '2026-12-05T10:00:00.000Z', datos });

test('copia con ajustes: null se acepta y se deja como {}', () => {
  const r = revisarCopia(copiaDe({ version: 1, productos: [], dias: {}, ajustes: null }));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.datos.ajustes, {});
});

test('copia con días mal escritos o con decimales: se rechaza diciendo qué día', () => {
  assert.match(revisarCopia(copiaDe({ productos: [], dias: { hola: { genero: {} } } })).error, /hola/);
  assert.match(revisarCopia(copiaDe({ productos: [], dias: { '2026-12-05': null } })).error, /2026-12-05/);
  const decimales = { '2026-12-05': { genero: { merluza: { inicio: 5000, pvp: 8.5 } }, caja: {} } };
  assert.match(revisarCopia(copiaDe({ productos: [], dias: decimales })).error, /2026-12-05/);
  const texto = { '2026-12-05': { genero: { merluza: { inicio: '5' } }, caja: {} } };
  assert.ok(revisarCopia(copiaDe({ productos: [], dias: texto })).error);
});

test('copia antigua (sin versión ni ajustes, sin orden en salidas) se sigue aceptando', () => {
  const dias = boqueronDelDia({});
  dias[DIA].cerrado = { hora: '13:40' };
  const r = revisarCopia(copiaDe({ productos: [boqueron], dias: JSON.parse(JSON.stringify(dias)) }));
  assert.equal(r.error, undefined);
  assert.equal(cuadreDeUnDia(r.datos.dias, r.datos.productos, DIA).teorico, 2200);
});

test('antes de restaurar se avisa de los días que se perderían', () => {
  const actual = { productos: [boqueron], dias: { '2026-12-04': { cerrado: { hora: '13:00' } }, '2026-12-05': { genero: {} }, '2026-12-06': { genero: { boqueron: { inicio: 1000 } } } } };
  const copia = { productos: [boqueron], dias: { '2026-12-04': { cerrado: { hora: '13:00' } }, '2026-12-05': { genero: { boqueron: { inicio: 2000 } } } } };
  const d = diferenciasCopia(actual, copia);
  assert.deepEqual(d.perdidos, ['2026-12-06']);
  assert.deepEqual(d.distintos, ['2026-12-05']);
  assert.equal(d.copiaMasAntigua, true);
  assert.equal(d.hayPerdida, true);
  assert.equal(diferenciasCopia(copia, copia).hayPerdida, false);
});

// ---------- Segunda pasada ----------

test('un cambio de precio sin hora (día pasado) se puede completar después y desbloquea el cierre', async () => {
  const { cambiarMomentoCambio } = await import('../js/nucleo/dia.js');
  const dias = boqueronDelDia({ hora: '09:59' });
  delete dias[DIA].genero.boqueron.cambios[0].hora;
  delete dias[DIA].genero.boqueron.cambios[0].orden;
  assert.equal(estadoCierre(dias, [boqueron], DIA).listo, false);
  assert.equal(cambiarMomentoCambio(dias, boqueron, DIA, 0, { hora: '25:00' }).error, 'hora-mal');
  assert.deepEqual(cambiarMomentoCambio(dias, boqueron, DIA, 0, { hora: '10:00' }), {});
  assert.equal(estadoCierre(dias, [boqueron], DIA).listo, true);
  assert.equal(teorico(dias), 2000);
  terminarCierre(dias, [boqueron], DIA, '13:40');
  assert.equal(cambiarMomentoCambio(dias, boqueron, DIA, 0, { hora: '11:00' }).error, 'cerrado');
});

test('no se puede cambiar entre kilos y unidades un producto con días apuntados', () => {
  const dias = {};
  ponerDato(dias, boqueron, DIA, 'inicio', 2500);
  const r = revisarProducto({ ...boqueron, unidad: 'ud' }, [boqueron], boqueron.id, dias);
  assert.ok(r.errores.unidad);
  assert.equal(revisarProducto({ ...boqueron, unidad: 'ud' }, [boqueron], boqueron.id, {}).errores.unidad, undefined);
});

// ---------- Congelado: un día sin recuento queda pendiente; sus ventas no pasan al siguiente ----------

const { ponerLlegada, ponerSinVenta } = await import('../js/nucleo/congelado.js');
const A = '2026-12-08';
const B = '2026-12-09';

// A: solo congelado (llegan 3; había 5). B: fresco y recuento de congelado (quedan 3) y 1 gamba cobrada.
function congeladoSinContar() {
  const g = { ...gamba, pvp: 900 };
  const dias = {};
  ponerStockPartida(g, A, 5000);
  ponerLlegada(dias, g, A, 3000);
  ponerDato(dias, boqueron, B, 'inicio', 1000);
  ponerSobra(dias, boqueron, B, 1000);
  ponerFondo(dias, B, 0);
  ponerQueda(dias, g, B, 3000);
  ponerCaja(dias, B, 'contado', 900); ponerCaja(dias, B, 'tarjeta', 0); ponerCaja(dias, B, 'bizum', 0);
  return { dias, g, prods: [boqueron, g] };
}

test('congelado: día A sin recuento queda pendiente y no aparece como cerrado', () => {
  const { dias, prods } = congeladoSinContar();
  const e = estadoCierre(dias, prods, A);
  assert.equal(e.cerrado, null);
  assert.deepEqual(e.faltan.find((f) => f.tipo === 'congelado-sin-contar').productos, ['Gamba pelada']);
});

test('congelado: el día B no se queda las ventas de A (sin cuadre definitivo y sin poder firmar)', () => {
  const { dias, prods, g } = congeladoSinContar();
  const e = estadoCierre(dias, prods, B);
  assert.deepEqual(e.faltan.find((f) => f.tipo === 'congelado-dia-anterior'), { tipo: 'congelado-dia-anterior', productos: ['Gamba pelada'], fechas: [A] });
  assert.equal(terminarCierre(dias, prods, B, '13:40').error, 'faltan-datos');
  const r = cuadreDeUnDia(dias, prods, B);
  assert.equal(r.completo, false);
  assert.equal(r.resultado, null);
  assert.equal(r.lineas.find((l) => l.id === g.id).importe, null);
  assert.deepEqual(r.congeladoPendiente, [{ nombre: 'Gamba pelada', fechas: [A] }]);
  // Resumen: ninguno de los dos días cuenta como definitivo
  const s = resumenPeriodo(dias, prods, A, B);
  assert.deepEqual(s.dias, []);
  assert.deepEqual(s.sinCerrar, [A, B]);
  // La operativa de B sigue: se puede apuntar género y retiradas
  assert.equal(ponerDato(dias, boqueron, B, 'inicio', 2000), true);
  assert.deepEqual(ponerSalida(dias, prods, B, { producto: 'boqueron', tipo: 'merma', cantidad: 100 }), {});
});

test('congelado: un recuento explícito de 0 en A sí es un recuento', () => {
  const { dias, prods, g } = congeladoSinContar();
  ponerQueda(dias, g, A, 0);
  assert.equal(estadoCierre(dias, prods, B).faltan.find((f) => f.tipo === 'congelado-dia-anterior'), undefined);
  // B empieza con 0: quedan 3 en B no puede ser (sobra más de lo que había), pero el día ya no está bloqueado por A
  assert.deepEqual(lineaCongelado(dias, g, B).pendientesAntes, []);
});

test('congelado: al contar A más tarde, cada día se queda sus ventas', () => {
  const { dias, prods, g } = congeladoSinContar();
  ponerQueda(dias, g, A, 4000); // A: había 8, quedan 4 → vendió 4
  assert.deepEqual(terminarCierre(dias, prods, B, '13:40'), {});
  const r = cuadreDeUnDia(dias, prods, B);
  assert.equal(r.lineas.find((l) => l.id === g.id).vendido, 1000); // B: había 4, quedan 3 → 1
  assert.equal(r.resultado.estado, 'cuadra');
  assert.equal(r.resultado.diferencia, 0);
});

test('congelado: «No se ha vendido nada» en A también es un recuento', () => {
  const { dias, prods, g } = congeladoSinContar();
  ponerSinVenta(dias, g, A);
  assert.deepEqual(lineaCongelado(dias, g, B).pendientesAntes, []);
  assert.equal(lineaCongelado(dias, g, B).habia, 8000);
});

test('congelado: jornada normal con recuento diario no se bloquea', () => {
  const { dias, g } = congeladoDosDias();
  assert.deepEqual(lineaCongelado(dias, g, DIA).pendientesAntes, []);
  assert.equal(estadoCierre(dias, [boqueron, g], DIA).listo, true);
});

// ---------- Día con solo congelado ----------

test('día solo con congelado, contado y con la caja: se puede cerrar sin género fresco', () => {
  const { dias, prods, g } = congeladoSinContar();
  assert.equal(estadoCierre(dias, prods, A).faltan.some((f) => f.tipo === 'congelado-sin-contar'), true);
  ponerQueda(dias, g, A, 4000); // había 8, quedan 4 → vendió 4 (36 €)
  ponerFondo(dias, A, 0);
  ponerCaja(dias, A, 'contado', 3600); ponerCaja(dias, A, 'tarjeta', 0); ponerCaja(dias, A, 'bizum', 0);
  assert.deepEqual(estadoCierre(dias, prods, A).faltan, []);
  assert.deepEqual(terminarCierre(dias, prods, A, '13:40'), {});
  const r = cuadreDeUnDia(dias, prods, A);
  assert.equal(r.teorico, 3600);
  assert.equal(r.resultado.diferencia, 0);
  // Y B, después, se queda solo lo suyo
  assert.deepEqual(terminarCierre(dias, prods, B, '13:45'), {});
  assert.equal(cuadreDeUnDia(dias, prods, B).teorico, 900);
  const s = resumenPeriodo(dias, prods, A, B);
  assert.deepEqual(s.dias.map((d) => [d.fecha, d.teorico, d.cobrado]), [[A, 3600, 3600], [B, 900, 900]]);
  assert.equal(s.totales.teorico, 4500);
});

test('día solo con congelado sin contar: no se puede cerrar; un 0 escrito sí es recuento', () => {
  const { dias, prods, g } = congeladoSinContar();
  ponerFondo(dias, A, 0);
  ponerCaja(dias, A, 'contado', 0); ponerCaja(dias, A, 'tarjeta', 0); ponerCaja(dias, A, 'bizum', 0);
  assert.deepEqual(estadoCierre(dias, prods, A).faltan.map((f) => f.tipo), ['congelado-sin-contar']);
  ponerQueda(dias, g, A, 0); // se vendió todo: 8 × 9 € = 72 €
  assert.deepEqual(estadoCierre(dias, prods, A).faltan, []);
});

test('un día vacío (solo con congelado en la tienda, sin nada apuntado) no se puede cerrar', () => {
  const g = { ...gamba };
  ponerStockPartida(g, A, 5000);
  const dias = {};
  ponerFondo(dias, B, 0);
  ponerCaja(dias, B, 'contado', 0); ponerCaja(dias, B, 'tarjeta', 0); ponerCaja(dias, B, 'bizum', 0);
  assert.equal(estadoCierre(dias, [g], B).faltan.some((f) => f.tipo === 'sin-genero'), true);
  assert.equal(terminarCierre(dias, [g], B, '13:40').error, 'faltan-datos');
});
