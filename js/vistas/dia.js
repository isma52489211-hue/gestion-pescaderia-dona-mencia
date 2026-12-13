import { pintarApertura, pedirApertura } from './apertura.js';
import { pintarBuzon } from './buzon.js';
// Sección «Día»: el género con el que se empieza, el cierre y el cuadre.

import { $, ICONO, escapar, avisar, comprobarGuardado } from '../ui.js';
import { estado, guardar } from '../datos/almacen.js';
import { TIPOS, crearProducto, normalizar } from '../nucleo/productos.js';
import { HABITUALES, buscarHabitual } from '../nucleo/habituales.js';
import {
  lineaGenero, tieneGenero, ponerDato, ponerFondo, avisosLinea, ventaPosible, resumenGenero, esHabitual, borrarDia,
  precioActual, revisarCambio, ponerCambio, quitarCambio, cambiarMomentoCambio,
} from '../nucleo/dia.js';
import { aCentimos, textoErrorImporte, aMilesimas, aUnidades, fmtEuros, fmtKg, fmtUnidades, centimosATexto, milesimasATexto } from '../nucleo/numeros.js';
import { hoyISO, sumarDias, esFecha, fechaLarga, fechaCorta, abreEseDia } from '../nucleo/fechas.js';
import { estadoCierre } from '../nucleo/cierre.js';
import { esCongelado, lineaCongelado, ponerLlegada } from '../nucleo/congelado.js';
import { pintarCierre, prepararCierre, actualizarCierre } from './cierre.js';
import { panelCuadre, resultadoDelDia, textoResultado } from './cuadre.js';
import { botonesRapido, prepararRapido } from './rapido.js';

// El congelado lleva su propio control de stock (sección «Congelado»)
const TIPOS_GENERO = ['fresco', 'gordo', 'marisco'];

let fecha = hoyISO();
let paso = 1;

const producto = (id) => estado.productos.find((p) => p.id === id);
const porUnidades = (p) => p.unidad === 'ud';

// Los productos de la lista: los que están en uso y, además, los archivados que tengan género ese día
const delGenero = () => estado.productos.filter((p) => TIPOS_GENERO.includes(p.tipo) && (!p.archivado || tieneGenero(estado.dias, p, fecha)));

export function irAlDia(f = hoyISO(), p = 1) {
  fecha = f;
  paso = p;
}

// ---------- Textos ----------

function textoAviso(a) {
  return {
    'sin-precio': 'Falta el precio de venta',
    'sin-coste': 'Falta el coste',
    'sin-ganancia': 'Con este precio no se gana dinero',
    'precio-muy-distinto': `Precio muy distinto al del último día (${fmtEuros(a.antes)})`,
    'coste-muy-distinto': `Coste muy distinto al del último día (${fmtEuros(a.antes)})`,
    'cambio-con-mas-que-inicio': 'Hay un cambio de precio con más género del que había al empezar: revisa los kilos o quita ese cambio',
  }[a.tipo];
}

function textoErrorCambio(error, p, l) {
  const u = porUnidades(p) ? 'las unidades que quedan' : 'lo que queda';
  return {
    'sin-genero': 'Primero apunta con cuánto empieza el día este producto.',
    'falta-cantidad': `Escribe ${u} en el mostrador. Sin ese dato no se sabe qué se vendió a cada precio.`,
    'falta-precio': 'Escribe el precio nuevo.',
    'no-queda': 'Si no queda nada, no hace falta cambiar el precio.',
    'mas-que-inicio': `No puede quedar más de lo que había al empezar (${cantidad(p, l.inicio)}).`,
    'mismo-precio': 'Es el mismo precio que ya tenía.',
    'hora-mal': 'La hora está mal escrita.',
    'orden-mal': 'El orden tiene que ser un número del 1 al 99.',
  }[error];
}

const cantidad = (p, m) => (porUnidades(p) ? fmtUnidades(m) : fmtKg(m));
const porUnidad = (p) => (porUnidades(p) ? 'ud' : 'kg');

function horaAhora() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function cantidades(r) {
  return [r.kilos ? fmtKg(r.kilos) : '', r.unidades ? fmtUnidades(r.unidades) : ''].filter(Boolean).join(' y ') || '0 kg';
}

// ---------- Partes que se actualizan mientras se escribe ----------

// La portada operativa solo lee el día seleccionado; nunca crea un día ni cambia un cierre.
function pintarEstadoOperativo(e) {
  const d = estado.dias[fecha];
  const iniciado = !e.faltan.some((a) => a.tipo === 'sin-genero') || d?.caja?.fondo != null;
  const contando = e.contados + e.congeladosContados > 0;
  const pendientes = e.sinContar.length + e.congSinContar.length;
  const aviso = e.cerrado ? `Cierre terminado a las ${e.cerrado.hora}`
    : e.congPendiente.length ? 'Hay un recuento de congelado pendiente de un día anterior.'
    : iniciado && pendientes ? `${pendientes} ${pendientes === 1 ? 'producto por contar' : 'productos por contar'}.`
    : contando ? 'Recuento hecho. Revisa la caja para cerrar.'
    : iniciado ? 'El cierre todavía no está terminado.'
    : 'Nada que contar todavía.';
  $('dia-estado').textContent = e.cerrado ? 'Cerrado' : iniciado ? 'En marcha' : 'Sin empezar';
  $('dia-estado-aviso').textContent = aviso;
  const boton = $('dia-accion');
  boton.textContent = e.cerrado ? 'Ver cierre' : iniciado ? 'Continuar el día' : 'Añadir género';
  boton.dataset.destino = e.cerrado ? '3' : contando ? '2' : '1';
  boton.dataset.enfocar = e.cerrado || contando ? 'panel' : iniciado ? 'genero' : 'habituales';
}

// Lo que dice cada botón de paso: cuántos productos, cuántos contados, si está terminado
function pintarEstadoPasos() {
  const n = resumenGenero(estado.dias, estado.productos, fecha).productos;
  const e = estadoCierre(estado.dias, estado.productos, fecha);
  const poner = (paso, texto, hecho) => {
    $(`estado-paso-${paso}`).textContent = texto;
    document.querySelector(`.pasos [data-paso="${paso}"]`).classList.toggle('hecho', hecho);
  };
  poner(1, n ? `${n} ${n === 1 ? 'producto' : 'productos'}` : 'Pendiente', n > 0);
  const congPendiente = !e.cerrado && e.congelados > e.congeladosContados;
  poner(2, e.cerrado ? `Terminado ${e.cerrado.hora}` : n ? `${e.contados + e.congeladosContados} de ${e.productos + e.congelados} contados` : congPendiente ? 'Falta congelado' : 'Pendiente', !!e.cerrado);
  const r = e.cerrado ? resultadoDelDia(fecha) : null;
  poner(3, e.cerrado ? textoResultado(r?.resultado) : 'Tras el cierre', !!r?.resultado);
  pintarEstadoOperativo(e);
}

function pintarCifras() {
  const r = resumenGenero(estado.dias, estado.productos, fecha);
  const cifras = [
    ['Productos', r.productos],
    ['Género', cantidades(r)],
    ['Coste del género', r.sinCoste.length ? `${fmtEuros(r.coste)} <small>faltan ${r.sinCoste.length}</small>` : fmtEuros(r.coste)],
    ['Venta posible', r.sinPrecio.length ? `${fmtEuros(r.venta)} <small>faltan ${r.sinPrecio.length}</small>` : fmtEuros(r.venta)],
    ['Ganancia posible', r.gananciaPosible == null ? '—' : fmtEuros(r.gananciaPosible)],
    ['Cambios de precio', r.cambios],
  ];
  $('dia-cifras').innerHTML = cifras.map(([k, v]) => `<div class="cifra"><small>${k}</small><strong>${v}</strong></div>`).join('');

  $('dia-total').hidden = !r.productos;
  $('dia-total').innerHTML = r.productos
    ? `<strong>${r.productos} ${r.productos === 1 ? 'producto' : 'productos'}</strong> · ${cantidades(r)} · Venta fresco <strong>${fmtEuros(r.venta)}</strong>`
    : 'Todavía no hay género apuntado';

  const faltan = [];
  if (r.sinPrecio.length) faltan.push(`<strong>Falta el precio de venta</strong> de ${escapar(r.sinPrecio.join(', '))}. Sin precio no cuentan en el cuadre.`);
  if (r.sinCoste.length) faltan.push(`<strong>Falta el coste</strong> de ${escapar(r.sinCoste.join(', '))}. Sin coste no se puede calcular la ganancia.`);
  $('dia-faltan').innerHTML = faltan.length
    ? `<div class="aviso">${ICONO.alerta}<div>${faltan.map((t) => `<p>${t}</p>`).join('')}</div></div>`
    : '';

  pintarEstadoPasos();

  for (const tipo of TIPOS_GENERO) {
    const hueco = document.querySelector(`[data-conteo="${tipo}"]`);
    if (hueco) hueco.textContent = `${delGenero().filter((p) => p.tipo === tipo && tieneGenero(estado.dias, p, fecha)).length} con género`;
  }
}

function actualizarFila(fila) {
  const p = producto(fila.dataset.id);
  const l = lineaGenero(estado.dias, p, fecha);
  const con = l.inicio > 0;
  fila.classList.toggle('con-dato', con);

  const nota = fila.querySelector('.fg-nota');
  const mal = fila.querySelector('[aria-invalid="true"]');
  const avisos = avisosLinea(estado.dias, p, fecha);
  if (mal) {
    nota.className = 'fg-nota mal';
    nota.textContent = mal.dataset.campo && mal.dataset.campo !== 'inicio'
      ? `${textoErrorImporte(mal.value)} Ese dato no se ha guardado.`
      : 'Hay un número mal escrito: ese dato no se ha guardado. Escribe solo números, por ejemplo 12,90.';
  } else if (avisos.length) {
    nota.className = 'fg-nota ojo';
    nota.textContent = avisos.map(textoAviso).join(' · ');
  } else if (con) {
    nota.className = 'fg-nota';
    const ahora = l.cambios.length && precioActual(l) != null ? ` · Ahora a ${fmtEuros(precioActual(l))}/${porUnidad(p)}` : '';
    nota.textContent = `Venta posible ${fmtEuros(ventaPosible(p, l))}${ahora}`;
  } else {
    nota.className = 'fg-nota';
    nota.textContent = '';
  }

  // Solo se puede cambiar el precio de lo que se ha traído
  const abrir = fila.querySelector('[data-abrir-cambio]');
  const form = fila.querySelector('.form-cambio');
  if (!con) form.hidden = true;
  abrir.hidden = !con || !form.hidden;
}

// ---------- Cambios de precio ----------

function bloqueCambios(p) {
  const l = lineaGenero(estado.dias, p, fecha);
  const u = porUnidad(p);
  const nombre = escapar(p.nombre);
  const lista = l.cambios.map((c, i) => `<li>
      <span>${c.hora ? `<strong>${escapar(c.hora)}</strong>${c.orden != null ? ` (orden ${c.orden})` : ''} · ` : ''}quedaban <span class="importe">${cantidad(p, c.quedaban)}</span> → <span class="importe">${fmtEuros(c.pvp)}/${u}</span>
        <span class="fc-campos">
          <label class="fg-campo">Hora <input type="time" data-cambio-hora="${i}" value="${escapar(c.hora || '')}" aria-label="Hora del cambio a ${fmtEuros(c.pvp)} de ${nombre}"></label>
          <label class="fg-campo">Orden <input type="text" class="num" inputmode="numeric" maxlength="2" data-cambio-orden="${i}" value="${c.orden ?? ''}" placeholder="1" autocomplete="off" aria-label="Orden en ese minuto del cambio a ${fmtEuros(c.pvp)} de ${nombre}"></label>
        </span></span>
      <button type="button" class="btn secundario" data-quitar-cambio="${i}" aria-label="Quitar el cambio de precio${c.hora ? ` de las ${escapar(c.hora)}` : ''} de ${nombre}">Quitar</button>
    </li>`).join('');
  return `${l.cambios.length ? `<p class="fc-titulo">Cambios de precio</p><ul class="lista-cambios">${lista}</ul>` : ''}
    <button type="button" class="btn secundario btn-cambio" data-abrir-cambio>Cambiar precio</button>
    <form class="form-cambio" hidden novalidate>
      <p class="fc-titulo">Cambio de precio de ${nombre}</p>
      <p class="ayuda">${porUnidades(p) ? 'Cuenta las unidades' : 'Pesa lo'} que queda en el mostrador ahora: lo vendido hasta ahora cuenta al precio de antes y lo que queda, al nuevo.</p>
      <div class="fc-campos">
        <label class="fg-campo">${porUnidades(p) ? 'Unidades que quedan' : 'Kilos que quedan'}
          <input type="text" class="num" inputmode="${porUnidades(p) ? 'numeric' : 'decimal'}" data-cambio="quedaban" placeholder="0" autocomplete="off">
        </label>
        <label class="fg-campo">Precio nuevo €/${u}
          <input type="text" class="num" inputmode="decimal" data-cambio="pvp" placeholder="0,00" autocomplete="off">
        </label>
        <label class="fg-campo">Hora
          <input type="time" data-cambio="hora">
        </label>
        <label class="fg-campo">Orden en ese minuto <small class="ayuda-campo">(solo si en ese mismo minuto hubo una retirada o merma: 1 = primero)</small>
          <input type="text" class="num" inputmode="numeric" data-cambio="orden" placeholder="1" autocomplete="off" maxlength="2">
        </label>
      </div>
      <p class="error" role="alert" hidden></p>
      <div class="botones">
        <button type="submit" class="btn primario">Guardar cambio</button>
        <button type="button" class="btn secundario" data-cerrar-cambio>Cancelar</button>
      </div>
    </form>`;
}

function repintarCambios(fila) {
  fila.querySelector('.fg-cambios').innerHTML = bloqueCambios(producto(fila.dataset.id));
  actualizarFila(fila);
  pintarCifras();
}

function abrirCambio(fila) {
  const form = fila.querySelector('.form-cambio');
  form.reset();
  form.querySelector('.error').hidden = true;
  form.querySelector('[data-cambio="hora"]').value = fecha === hoyISO() ? horaAhora() : '';
  form.hidden = false;
  fila.querySelector('[data-abrir-cambio]').hidden = true;
  form.querySelector('[data-cambio="quedaban"]').focus();
}

function cerrarCambio(fila) {
  fila.querySelector('.form-cambio').hidden = true;
  actualizarFila(fila);
  fila.querySelector('[data-abrir-cambio]').focus();
}

function guardarCambio(form) {
  const fila = form.closest('.fila-genero');
  const p = producto(fila.dataset.id);
  const l = lineaGenero(estado.dias, p, fecha);
  const error = form.querySelector('.error');
  const leer = (campo) => form.querySelector(`[data-cambio="${campo}"]`).value.trim();
  const mostrar = (texto) => {
    error.textContent = texto;
    error.hidden = false;
  };

  const tq = leer('quedaban');
  const tp = leer('pvp');
  const quedaban = tq ? (porUnidades(p) ? aUnidades(tq) : aMilesimas(tq)) : null;
  const pvp = tp ? aCentimos(tp) : null;
  if (tq && quedaban == null) {
    return mostrar(porUnidades(p) ? 'Las unidades tienen que ser un número entero, por ejemplo 12.' : 'Los kilos están mal escritos. Escribe solo números, por ejemplo 4,5.');
  }
  if (tp && pvp == null) return mostrar(textoErrorImporte(tp));

  const to = leer('orden');
  const orden = to ? Number(to) : null;
  if (to && !/^\d{1,2}$/.test(to)) return mostrar('El orden tiene que ser un número del 1 al 99.');
  const cambio = { quedaban, pvp, hora: leer('hora') || null, orden };
  const revision = revisarCambio(l, cambio);
  if (revision.error) return mostrar(textoErrorCambio(revision.error, p, l));
  const raro = revision.avisos.find((a) => a.tipo === 'cambio-muy-grande');
  if (raro && !confirm(`El precio nuevo (${fmtEuros(pvp)}) es muy distinto del que tenía (${fmtEuros(raro.antes)}).\n\n¿Está bien escrito?`)) return;

  ponerCambio(estado.dias, p, fecha, cambio);
  if (!comprobarGuardado(guardar())) return;
  repintarCambios(fila);
  fila.querySelector('[data-abrir-cambio]').focus();
  avisar(`${p.nombre}: ahora a ${fmtEuros(pvp)}/${porUnidad(p)}.`);
}

// ---------- Pintar ----------

function filaGenero(p) {
  const l = lineaGenero(estado.dias, p, fecha);
  const u = porUnidades(p) ? 'ud' : 'kg';
  const nombre = escapar(p.nombre);
  const extras = [l.mermaPct ? `merma ${String(l.mermaPct).replace('.', ',')} %` : '', p.archivado ? 'archivado' : ''].filter(Boolean).join(' · ');
  return `<div class="fila-genero" data-id="${p.id}" data-nombre="${escapar(normalizar(p.nombre))}">
    <p class="fg-nombre"><strong>${nombre}</strong>${extras ? ` <small>${extras}</small>` : ''}</p>
    <label class="fg-campo">${porUnidades(p) ? 'Unidades' : 'Kilos'}
      <input type="text" class="num" inputmode="${porUnidades(p) ? 'numeric' : 'decimal'}" data-campo="inicio" value="${milesimasATexto(l.inicio)}" placeholder="0" autocomplete="off" aria-label="${porUnidades(p) ? 'Unidades' : 'Kilos'} de ${nombre}">
    </label>
    <label class="fg-campo">Venta €/${u}
      <input type="text" class="num" inputmode="decimal" data-campo="pvp" value="${centimosATexto(l.pvp)}" placeholder="0,00" autocomplete="off" aria-label="Precio de venta de ${nombre}">
    </label>
    <label class="fg-campo">Coste €/${u}
      <input type="text" class="num" inputmode="decimal" data-campo="coste" value="${centimosATexto(l.coste)}" placeholder="0,00" autocomplete="off" aria-label="Coste de ${nombre}">
    </label>
    <div class="fg-pasos" role="group" aria-label="Cambiar los ${porUnidades(p) ? 'unidades' : 'kilos'} de ${nombre}">
      <button type="button" class="btn secundario" data-mas="-1" aria-label="Quitar ${porUnidades(p) ? 'una unidad' : 'medio kilo'} de ${nombre}">− ${porUnidades(p) ? '1' : '0,5'}</button>
      <button type="button" class="btn secundario" data-mas="1" aria-label="Añadir ${porUnidades(p) ? 'una unidad' : 'medio kilo'} a ${nombre}">+ ${porUnidades(p) ? '1' : '0,5'}</button>
    </div>
    <p class="fg-nota" role="status"></p>
    <div class="fg-cambios">${bloqueCambios(p)}</div>
  </div>`;
}

// ---------- Congelado: lo que llega ----------

// Los congelados en uso y, de los archivados, los que aún tienen algo en la tienda
const congeladosLista = () => estado.productos
  .filter((p) => esCongelado(p) && (!p.archivado || (lineaCongelado(estado.dias, p, fecha).habia || 0) > 0))
  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

function textoStockCongelado(p) {
  const l = lineaCongelado(estado.dias, p, fecha);
  if (l.inicio == null) return '';
  return l.llega ? `Había ${cantidad(p, l.inicio)} + llegan ${cantidad(p, l.llega)} = ${cantidad(p, l.habia)} en la tienda` : `En la tienda: ${cantidad(p, l.inicio)}`;
}

function filaLlegada(p) {
  const l = lineaCongelado(estado.dias, p, fecha);
  const nombre = escapar(p.nombre);
  if (l.inicio == null) {
    return `<div class="fila-cierre">
      <p class="fc-nombre"><strong>${nombre}</strong>${p.formato ? ` <small>${escapar(p.formato)}</small>` : ''}</p>
      <p class="fc-estado pendiente">${ICONO.reloj} Falta saber cuánto hay. Apúntalo en la sección Congelado.</p>
    </div>`;
  }
  return `<div class="fila-cierre${l.llega ? ' con-dato' : ''}" data-llegada="${p.id}">
    <p class="fc-nombre"><strong>${nombre}</strong>${p.formato ? ` <small>${escapar(p.formato)}</small>` : ''}</p>
    <label class="fg-campo">${porUnidades(p) ? 'Unidades que llegan' : 'Kilos que llegan'}
      <input type="text" class="num" inputmode="${porUnidades(p) ? 'numeric' : 'decimal'}" data-llega value="${milesimasATexto(l.llega)}" placeholder="0" autocomplete="off" aria-label="${porUnidades(p) ? 'Unidades' : 'Kilos'} de ${nombre} que llegan">
    </label>
    <p class="fc-estado" role="status">${textoStockCongelado(p)}</p>
  </div>`;
}

function tarjetaCongelado() {
  const lista = congeladosLista();
  if (!lista.length) return '';
  return `<section class="tarjeta">
    <header class="cat-cab">
      <img src="assets/iconos/${TIPOS.congelado.icono}.svg" alt="" width="44" height="44">
      <div><h2>${TIPOS.congelado.nombre}</h2><p class="ayuda">Solo para entregas adicionales después del recuento. No repitas lo dictado a Pillín.</p></div>
    </header>
    <details class="otros">
      <summary>Lo que llega hoy (${lista.filter((p) => lineaCongelado(estado.dias, p, fecha).llega).length} con llegada)</summary>
      ${lista.map(filaLlegada).join('')}
    </details>
  </section>`;
}

function panelHabituales() {
  const familia = { fresco: 'Pescado, calamar y sepia', gordo: 'Bacalao', marisco: 'Marisco' };
  return `<details class="tarjeta otros" id="dia-habituales">
    <summary><strong>Habituales</strong> (${HABITUALES.length})</summary>
    <p class="ayuda">Toca un producto para saltar a sus kilos. Nada cuenta en el día hasta que apuntes la cantidad. Revisa el precio y el coste antes de cerrar.</p>
    ${TIPOS_GENERO.map((tipo) => `<p><strong>${familia[tipo]}</strong></p><div class="acciones">${HABITUALES.map((p, i) =>
      p.tipo === tipo ? `<button type="button" class="btn secundario" data-habitual="${i}">${escapar(p.nombre)}</button>` : '',
    ).join('')}</div>`).join('')}
  </details>`;
}

function abrirHabitual(indice) {
  const plantilla = HABITUALES[indice];
  if (!plantilla || estado.dias[fecha]?.cerrado || hayMalEscrita()) return;
  const r = buscarHabitual(plantilla, estado.productos);
  if (r.error) return avisar(r.error);
  let p = r.producto;
  if (!p) {
    p = crearProducto(plantilla, estado.productos);
    estado.productos.push(p);
    if (!comprobarGuardado(guardar())) {
      estado.productos.pop();
      return;
    }
    pintarPanel();
    $('dia-habituales').open = true;
  }
  if ($('dia-buscar').value) {
    $('dia-buscar').value = '';
    buscar('');
  }
  const fila = [...document.querySelectorAll('#dia-panel .fila-genero')].find((f) => f.dataset.id === p.id);
  if (!fila) return;
  const plegado = fila.closest('details');
  if (plegado) plegado.open = true;
  fila.querySelector('[data-campo="inicio"]').focus();
}

function panelGenero() {
  const lista = delGenero();
  const cerrado = estado.dias[fecha]?.cerrado;
  const secciones = TIPOS_GENERO.map((tipo) => {
    const deTipo = lista.filter((p) => p.tipo === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    if (!deTipo.length) return '';
    // Arriba, los que tienen género hoy o se han traído estos días; el resto, plegado
    const arriba = deTipo.filter((p) => tieneGenero(estado.dias, p, fecha) || esHabitual(estado.dias, p.id, fecha));
    const resto = deTipo.filter((p) => !arriba.includes(p));
    return `<section class="tarjeta categoria">
      <header class="cat-cab">
        <img src="assets/iconos/${TIPOS[tipo].icono}.svg" alt="" width="44" height="44">
        <div><h2>${TIPOS[tipo].nombre}</h2><p class="ayuda" data-conteo="${tipo}"></p></div>
      </header>
      ${arriba.map(filaGenero).join('')}
      ${resto.length ? `<details class="otros"${arriba.length ? '' : ' open'}>
        <summary>${arriba.length ? 'Otros productos' : 'Todos los productos'} (${resto.length})</summary>
        ${resto.map(filaGenero).join('')}
      </details>` : ''}
    </section>`;
  }).join('');

  return `${cerrado ? `<div class="aviso ok">${ICONO.ok}
      <div><strong>Cierre terminado a las ${escapar(cerrado.hora)}</strong><p>El género de este día ya no se puede cambiar. Si hay que corregir algo, reabre el cierre en el paso 2.</p></div>
      <button type="button" class="btn secundario" data-paso-ir="2">Ir al cierre</button></div>` : ''}
    <div id="inicio-congelado">${pintarApertura(fecha)}</div>
    ${cerrado ? '' : '<section class="tarjeta rp" id="buzon" aria-label="Reparto de Pillín"></section>'}
    <section class="tarjeta">
      <h2>Para empezar el día</h2>
      <div class="rejilla">
        <label>Fondo de caja al empezar (€)
          <input type="text" class="num" inputmode="decimal" id="dia-fondo"${cerrado ? ' disabled' : ''} value="${centimosATexto(estado.dias[fecha]?.caja?.fondo)}" placeholder="0,00" autocomplete="off" aria-describedby="e-fondo">
          <small class="error" id="e-fondo" hidden>Escribe solo un número, por ejemplo 150.</small>
        </label>
        <label>Buscar producto
          <input type="search" id="dia-buscar" placeholder="Ej.: merluza" autocomplete="off">
        </label>
      </div>
      ${cerrado ? '' : `<details class="otros"><summary>Introducir género a mano o por dictado</summary><p class="ayuda">También puedes copiar otro día. Comprueba los precios y costes propuestos antes del cierre.</p>${botonesRapido()}</details>`}
    </section>
    <div id="rapido"></div>
    ${cerrado ? '' : panelHabituales()}
    <fieldset class="sin-marco"${cerrado ? ' disabled' : ''}>${secciones}${tarjetaCongelado()}</fieldset>
    <p class="ayuda" id="dia-sin-resultados" hidden>Ningún producto coincide con la búsqueda.</p>
    <div class="barra-total" id="dia-total" role="status"></div>
    <h2>Resumen del fresco</h2>
    <div class="cifras" id="dia-cifras"></div>
    <div id="dia-faltan"></div>
    <div class="acciones">
      <button type="button" class="btn peligro" id="dia-borrar"${cerrado ? ' disabled' : ''}>Borrar este día</button>
      ${cerrado ? '<p class="ayuda">Un día con el cierre terminado no se puede borrar: primero hay que reabrir el cierre.</p>' : ''}
    </div>`;
}

export function pintarDia() {
  const hoy = hoyISO();
  const anterior = fecha === hoy ? Object.keys(estado.dias).filter((f) =>
    f < hoy && f >= sumarDias(hoy, -7) && !estado.dias[f]?.cerrado).sort().find((f) =>
    !estadoCierre(estado.dias, estado.productos, f).faltan.some((a) => a.tipo === 'sin-genero')) : null;
  const cierreAnterior = anterior ? `<div class="aviso">${ICONO.alerta}
    <div><strong>Cierre pendiente: ${fechaCorta(anterior)}</strong></div>
    <button type="button" class="btn secundario" id="dia-cierre-anterior" data-fecha="${anterior}">Revisar cierre anterior</button></div>` : '';
  const otroDia = fecha === hoy ? '' : `<div class="aviso">${ICONO.alerta}
      <div><strong>Estás viendo otro día, no hoy</strong><p>Lo que apuntes aquí se guarda en el ${fechaCorta(fecha)}.</p></div>
      <button type="button" class="btn secundario" id="dia-hoy-aviso">Ir a hoy</button></div>`;
  const cerrada = abreEseDia(fecha) || estado.dias[fecha] ? '' : `<div class="aviso">${ICONO.reloj}
      <div><strong>Este día la tienda no abre</strong><p>La tienda abre de martes a sábado. Si aun así se ha abierto, se puede apuntar igual.</p></div></div>`;

  $('vista-dia').innerHTML = `<div class="barra-fecha">
      <button type="button" class="btn-icono" id="dia-anterior" aria-label="Día anterior">‹</button>
      <input type="date" id="dia-fecha" aria-label="Fecha" value="${fecha}">
      <button type="button" class="btn-icono" id="dia-siguiente" aria-label="Día siguiente">›</button>
      <button type="button" class="btn secundario" id="dia-hoy"${fecha === hoy ? ' disabled' : ''}>Hoy</button>
    </div>
    <h1 class="h1-fecha">${fechaLarga(fecha)}</h1>
    ${otroDia}
    <section class="dia-operativo" aria-label="Estado del día">
      <div><strong id="dia-estado"></strong><p id="dia-estado-aviso"></p></div>
      <button type="button" class="btn primario" id="dia-accion"></button>
    </section>
    ${cerrada}${cierreAnterior}
    <ol class="pasos" aria-label="Pasos del día">
      <li><button type="button" data-paso="1"><span class="paso-num">1</span><span class="paso-txt"><strong>Género</strong><small id="estado-paso-1"></small></span></button></li>
      <li><button type="button" data-paso="2"><span class="paso-num">2</span><span class="paso-txt"><strong>Cierre</strong><small id="estado-paso-2"></small></span></button></li>
      <li><button type="button" data-paso="3"><span class="paso-num">3</span><span class="paso-txt"><strong>Cuadre</strong><small id="estado-paso-3"></small></span></button></li>
    </ol>
    <div id="dia-panel" tabindex="-1"></div>`;
  pintarPanel();
}

function pintarPanel() {
  document.querySelectorAll('.pasos button').forEach((b) => {
    if (+b.dataset.paso === paso) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });

  if (paso === 2) {
    pintarCierre($('dia-panel'), fecha);
    pintarEstadoPasos();
    return;
  }
  if (paso === 3) {
    $('dia-panel').innerHTML = panelCuadre(fecha);
    pintarEstadoPasos();
    return;
  }

  $('dia-panel').innerHTML = panelGenero();
  if (!estado.dias[fecha]?.cerrado) pintarBuzon($('buzon'),fecha,()=>{pintarDia();window.scrollTo(0,0)},hayMalEscrita);
  if (!$('dia-cifras')) {
    pintarEstadoPasos();
    return;
  }
  document.querySelectorAll('#dia-panel .fila-genero').forEach(actualizarFila);
  pintarCifras();
}

// Una casilla mal escrita no se ha guardado (se queda el último valor bueno). Al repintar se perdería
// el aviso y se vería ese valor como bueno: no se cambia de paso ni de día hasta corregirla.
function hayMalEscrita() {
  const mal = document.querySelector('#vista-dia [aria-invalid="true"]');
  if (!mal) return false;
  avisar('Hay una casilla mal escrita: corrígela o vacíala antes de seguir.');
  mal.focus();
  return true;
}

function cambiarFecha(f) {
  if (!esFecha(f)) return;
  if (hayMalEscrita()) {
    const campo = $('dia-fecha');
    if (campo) campo.value = fecha;
    return;
  }
  fecha = f;
  paso = 1;
  pintarDia();
  window.scrollTo(0, 0);
}

function buscar(texto) {
  const q = normalizar(texto);
  let visibles = 0;
  document.querySelectorAll('#dia-panel .fila-genero').forEach((fila) => {
    const coincide = !q || fila.dataset.nombre.includes(q);
    fila.hidden = !coincide;
    if (coincide) visibles++;
  });
  document.querySelectorAll('#dia-panel .categoria').forEach((s) => {
    s.hidden = !s.querySelector('.fila-genero:not([hidden])');
    if (q) s.querySelectorAll('details').forEach((d) => { d.open = true; });
  });
  $('dia-sin-resultados').hidden = visibles > 0;
}

// ---------- Eventos ----------

export function prepararDia() {
  const vista = $('vista-dia');
  prepararRapido(vista, () => fecha, () => pintarPanel());
  prepararCierre(vista, () => fecha, pintarEstadoPasos, (pasoNuevo) => {
    if (pasoNuevo) paso = pasoNuevo;
    pintarDia();
    window.scrollTo(0, 0);
  });

  vista.addEventListener('click', (e) => {
    const id = e.target.closest('button')?.id;
    if(id==='ap-leer'){
      if(hayMalEscrita())return;
      const b=$('ap-leer');b.disabled=true;
      pedirApertura().catch(()=>{b.disabled=false;avisar('No se pudo conectar con Pillín. Revisa la conexión.')});return;
    }
    if(id==='ap-parar'){
      estado.ajustes.aperturaDiaria=false;
      if(comprobarGuardado(guardar()))pintarPanel();else estado.ajustes.aperturaDiaria=true;
      return;
    }
    if (id === 'dia-anterior') return cambiarFecha(sumarDias(fecha, -1));
    if (id === 'dia-siguiente') return cambiarFecha(sumarDias(fecha, 1));
    if (id === 'dia-hoy' || id === 'dia-hoy-aviso') return cambiarFecha(hoyISO());

    if (id === 'dia-cierre-anterior') {
      if (hayMalEscrita()) return;
      irAlDia($(id).dataset.fecha, 2);
      pintarDia();
      window.scrollTo(0, 0);
      return;
    }
    if (id === 'dia-accion') {
      if (hayMalEscrita()) return;
      const { destino, enfocar } = $(id).dataset;
      if (paso !== +destino) {
        paso = +destino;
        pintarPanel();
      }
      if (enfocar === 'habituales' && $('dia-habituales')) {
        $('dia-habituales').open = true;
        $('dia-habituales').querySelector('summary').focus();
      } else {
        const objetivo = enfocar === 'genero' ? $('dia-buscar') : $('dia-panel');
        objetivo?.focus();
      }
      return;
    }

    const boton = e.target.closest('.pasos button, [data-paso-ir]');
    if (boton) {
      if (hayMalEscrita()) return;
      paso = +(boton.dataset.paso || boton.dataset.pasoIr);
      pintarPanel();
      window.scrollTo(0, 0);
      return;
    }

    const habitual = e.target.closest('[data-habitual]');
    if (habitual) return abrirHabitual(Number(habitual.dataset.habitual));

    const fila = e.target.closest('.fila-genero');
    const mas = e.target.closest('[data-mas]');
    if (fila && mas) {
      const p = producto(fila.dataset.id);
      const salto = porUnidades(p) ? 1000 : 500;
      const ahora = lineaGenero(estado.dias, p, fecha).inicio || 0;
      const nuevo = Math.max(0, ahora + Number(mas.dataset.mas) * salto);
      if (!ponerDato(estado.dias, p, fecha, 'inicio', nuevo || null)) return;
      if (!comprobarGuardado(guardar())) return;
      const input = fila.querySelector('[data-campo="inicio"]');
      input.value = milesimasATexto(nuevo || null);
      input.removeAttribute('aria-invalid');
      // Los precios propuestos quedan fijados al poner kilos: se enseñan en sus casillas
      const l = lineaGenero(estado.dias, p, fecha);
      fila.querySelector('[data-campo="pvp"]').value = centimosATexto(l.pvp);
      fila.querySelector('[data-campo="coste"]').value = centimosATexto(l.coste);
      actualizarFila(fila);
      pintarCifras();
      return;
    }
    if (fila && e.target.closest('[data-abrir-cambio]')) return abrirCambio(fila);
    if (fila && e.target.closest('[data-cerrar-cambio]')) return cerrarCambio(fila);
    const quitar = e.target.closest('[data-quitar-cambio]');
    if (fila && quitar) {
      const p = producto(fila.dataset.id);
      const indice = +quitar.dataset.quitarCambio;
      const c = lineaGenero(estado.dias, p, fecha).cambios[indice];
      if (!c || !confirm(`¿Quitar el cambio a ${fmtEuros(c.pvp)}/${porUnidad(p)}${c.hora ? ` de las ${c.hora}` : ''}?\n\nLo que se vendió después volverá a contar al precio anterior.`)) return;
      quitarCambio(estado.dias, p, fecha, indice);
      if (comprobarGuardado(guardar())) {
        repintarCambios(fila);
        fila.querySelector('[data-abrir-cambio]').focus();
        avisar('Cambio de precio quitado.');
      }
      return;
    }

    if (id === 'dia-borrar') {
      if (!estado.dias[fecha]) return avisar('Este día no tiene nada apuntado.');
      if (!confirm(`¿Borrar todo lo apuntado el ${fechaCorta(fecha)}?\n\nNo se puede deshacer.`)) return;
      if (!borrarDia(estado.dias, fecha)) return avisar('Este día tiene el cierre terminado: reábrelo antes de borrarlo.');
      if(estado.ajustes.recepciones) delete estado.ajustes.recepciones[fecha];
      if (comprobarGuardado(guardar())) {
        pintarDia();
        avisar('Día borrado.');
      }
    }
  });

  vista.addEventListener('submit', (e) => {
    if (!e.target.matches('.form-cambio')) return;
    e.preventDefault();
    guardarCambio(e.target);
  });

  vista.addEventListener('input', (e) => {
    const i = e.target;
    if (i.dataset.cambio) {
      i.closest('.form-cambio').querySelector('.error').hidden = true;
      return;
    }

    if (i.id === 'dia-buscar') return buscar(i.value);

    if (i.id === 'dia-fondo') {
      const texto = i.value.trim();
      const valor = texto ? aCentimos(texto) : null;
      const mal = !!texto && valor == null;
      $('e-fondo').hidden = !mal;
      if (mal) $('e-fondo').textContent = textoErrorImporte(texto);
      if (mal) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      if (mal) {
        if (paso === 2) actualizarCierre(fecha);
        return;
      }
      ponerFondo(estado.dias, fecha, valor);
      comprobarGuardado(guardar());
      if (paso === 2) actualizarCierre(fecha);
      return;
    }

    if (i.hasAttribute('data-llega')) {
      const fila = i.closest('[data-llegada]');
      const p = producto(fila.dataset.llegada);
      const texto = i.value.trim();
      const valor = texto ? (porUnidades(p) ? aUnidades(texto) : aMilesimas(texto)) : null;
      if (texto && valor == null) {
        i.setAttribute('aria-invalid', 'true');
        fila.querySelector('.fc-estado').textContent = porUnidades(p) ? 'Escribe un número entero de unidades.' : 'Número mal escrito: no se ha guardado.';
        return;
      }
      i.removeAttribute('aria-invalid');
      ponerLlegada(estado.dias, p, fecha, valor);
      comprobarGuardado(guardar());
      fila.classList.toggle('con-dato', !!valor);
      fila.querySelector('.fc-estado').textContent = textoStockCongelado(p);
      $('inicio-congelado').innerHTML=pintarApertura(fecha);
      return;
    }

    if (!i.dataset.campo) return;
    const fila = i.closest('.fila-genero');
    const p = producto(fila.dataset.id);
    const campo = i.dataset.campo;
    const texto = i.value.trim();
    const convertir = campo !== 'inicio' ? aCentimos : porUnidades(p) ? aUnidades : aMilesimas;
    const valor = texto ? convertir(texto) : null;
    const mal = !!texto && valor == null;
    if (mal) i.setAttribute('aria-invalid', 'true');
    else i.removeAttribute('aria-invalid');
    if (!mal) {
      ponerDato(estado.dias, p, fecha, campo, valor);
      comprobarGuardado(guardar());
    }
    actualizarFila(fila);
    pintarCifras();
  });

  // Al salir de una casilla: si el precio o el coste se dejan vacíos, vuelve el propuesto
  vista.addEventListener('change', (e) => {
    const i = e.target;
    if (i.id === 'dia-fecha') return cambiarFecha(i.value);
    // Hora u orden de un cambio de precio ya apuntado (por ejemplo, de un día pasado que no la tenía)
    const n = i.dataset.cambioHora ?? i.dataset.cambioOrden;
    if (n != null) {
      const fila = i.closest('.fila-genero');
      const p = producto(fila.dataset.id);
      const hora = fila.querySelector(`[data-cambio-hora="${n}"]`).value || null;
      const to = fila.querySelector(`[data-cambio-orden="${n}"]`).value.trim();
      if (to && !/^\d{1,2}$/.test(to)) return avisar('El orden tiene que ser un número del 1 al 99.');
      const r = cambiarMomentoCambio(estado.dias, p, fecha, +n, { hora, orden: to ? Number(to) : null });
      if (r.error) return avisar(textoErrorCambio(r.error, p, lineaGenero(estado.dias, p, fecha)) || 'No se ha podido cambiar.');
      if (!comprobarGuardado(guardar())) return;
      repintarCambios(fila);
      avisar('Hora del cambio guardada.');
      return;
    }
    if (!i.dataset.campo || i.dataset.campo === 'inicio' || i.value.trim()) return;
    const p = producto(i.closest('.fila-genero').dataset.id);
    i.value = centimosATexto(lineaGenero(estado.dias, p, fecha)[i.dataset.campo]);
  });
}
