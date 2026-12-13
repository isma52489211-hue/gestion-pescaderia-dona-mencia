import { solicitar, abrir, BUZON } from '../nucleo/enlace.js';
import { prepararInventario } from '../nucleo/inventario.js';
import { estado, guardar } from '../datos/almacen.js';
import { escapar as esc, avisar, comprobarGuardado, ICONO } from '../ui.js';
import { hoyISO, fechaCorta } from '../nucleo/fechas.js';
import { fmtEuros } from '../nucleo/numeros.js';

const llave='cdm.congelado.sesion';
let borrador,aviso='';
export async function leerCongelado(){
  if(!location.hash.startsWith('#congelado='))return false;
  const sobre=location.hash.slice('#congelado='.length);
  history.replaceState(null,'',location.pathname);
  try{
    const sesion=JSON.parse(sessionStorage.getItem(llave));sessionStorage.removeItem(llave);
    const datos=await abrir(sesion,sobre);
    borrador=datos.lista;
    if(borrador?.revision===0){borrador=null;aviso='Aún no hay lista. Dile a Pillín qué congelados tienes.'}
  }catch{aviso='No se ha podido abrir la lista en esta pestaña. Vuelve a recibirla o usa el archivo privado.'}
  return true;
}
const num=n=>n==null?'—':n.toLocaleString('es-ES',{maximumFractionDigits:3});
function detalle(l){
  const unidad=l.unidad==='bolsa'?'bolsas':l.unidad;
  return '<li><strong>'+esc(l.producto)+'</strong><span>'+num(l.cantidad)+' '+unidad+' · Objetivo '+num(l.objetivo)+' · '+(l.pvp?fmtEuros(Math.round(l.pvp*100)):'Sin precio')+'</span><small>'+esc(l.motivo||l.accion)+'</small></li>';
}
export function pintarInventario(el,fecha,repintar){
  let plan;
  if(borrador){
    try{plan=prepararInventario(estado,borrador,fecha)}
    catch(e){aviso=e.message;borrador=null}
  }
  const listas=plan?.filas.filter(l=>l.accion)??[],pendientes=plan?.filas.filter(l=>!l.accion)??[];
  const resumen=plan?'<p>Versión '+borrador.revision+' · '+borrador.lineas.length+' en la lista · '+listas.length+' para guardar</p>':'';
  el.innerHTML='<div class="rp-top"><span>'+ICONO.microfono+' Congelado de Pillín</span></div>'+
    (aviso?'<p role="status">'+esc(aviso)+'</p>':'')+resumen+
    (listas.length?'<p>Stock inicial del '+esc(fechaCorta(fecha))+'. Confirma solo las cantidades que hay en tienda antes de vender.</p><ul>'+listas.map(detalle).join('')+'</ul><button class="btn primario" data-inv="guardar">Confirmar '+listas.length+(listas.length===1?' producto':' productos')+'</button>':'')+
    (pendientes.length?'<details open><summary>Sin incorporar · '+pendientes.length+'</summary><p>Revisa estos productos con Pillín. Se conservan los datos que ya tuvieses en la caja.</p><ul>'+pendientes.map(detalle).join('')+'</ul></details>':'')+
    (plan&&!plan.filas.length?'<p>Ya tienes todos los productos de esta versión.</p>':'')+
    '<button class="btn '+(listas.length?'secundario':'primario')+'" data-inv="recibir">Recibir lista de Pillín</button>'+
    '<details><summary>Otras opciones</summary><p>Si falla la conexión, descarga la lista del <a target="_blank" rel="noopener noreferrer" href="'+BUZON+'?vista=congelado">buzón privado</a> e impórtala aquí.</p><input type="file" accept=".json,application/json" aria-label="Importar lista de congelado"></details>';
  el.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b?.dataset.inv)return;
    if(b.dataset.inv==='recibir'){
      b.disabled=true;
      try{
        const s=await solicitar(hoyISO());if(!el.isConnected)return;
        sessionStorage.setItem(llave,JSON.stringify(s));
        location.assign(BUZON+'?vista=congelado&dia='+s.fecha+'&recibir='+s.publica);
      }catch{b.disabled=false;avisar('Usa Otras opciones para recibir el archivo.')}
      return;
    }
    if(!listas.length||!el.isConnected)return;
    const antes={productos:estado.productos,ajustes:estado.ajustes};
    estado.productos=plan.copia.productos;estado.ajustes=plan.copia.ajustes;
    if(!guardar()){Object.assign(estado,antes);comprobarGuardado(false);return}
    aviso=listas.length===1?'Se ha guardado un producto en este dispositivo.':'Se han guardado '+listas.length+' productos en este dispositivo.';repintar();
  };
  el.onchange=async e=>{
    const f=e.target.files?.[0];if(!f)return;
    try{if(f.size>75000)throw Error();const lista=JSON.parse(await f.text());if(!el.isConnected)return;borrador=lista;aviso='';repintar()}
    catch{avisar('Revisa el archivo de congelado.')}
  };
}
