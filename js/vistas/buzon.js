import { escapar as esc, avisar, comprobarGuardado, ICONO } from '../ui.js';
import { estado, guardar } from '../datos/almacen.js';
import { previsualizar, recibir } from '../nucleo/recibir.js';
import { fmtKg, fmtUnidades, fmtEuros, milesimasATexto, aMilesimas } from '../nucleo/numeros.js';
import { fechaCorta } from '../nucleo/fechas.js';

const cantidad=(u,q)=>u==='kg'?fmtKg(q):fmtUnidades(q);
import {solicitar, abrir, BUZON} from '../nucleo/enlace.js';
import {validarParte} from '../nucleo/reparto.js';

const llave='cdm.reparto.temporal';
let pendiente=null;
let error='';
function limpiar(p){
  if(!Number.isSafeInteger(p?.revision)||p.revision<1)throw Error('Versión no válida.');
  return {...validarParte(p),revision:p.revision};
}
export async function leerRetorno(){
  if(!location.hash.startsWith('#reparto='))return null;
  const sobre=location.hash.slice(9);
  history.replaceState(null,'',location.pathname);
  try{
    const sesion=JSON.parse(sessionStorage.getItem(llave));
    sessionStorage.removeItem(llave);
    const datos=await abrir(sesion,sobre);
    pendiente={fecha:datos.fecha,parte:datos.parte?limpiar(datos.parte):null};
    return datos.fecha;
  }catch{error='No se ha podido abrir el envío en esta pestaña. Vuelve a recibirlo o usa Otros métodos.';return null}
}

function listado(lineas){
  return lineas.map(l=>'<div class="rp-linea"><b>'+esc(l.producto)+'</b><span>'+cantidad(l.unidad,Math.round(l.cantidad*1000))+'</span><strong>'+fmtEuros(Math.round(l.pvp*100))+'/'+l.unidad+'</strong></div>').join('');
}
export function pintarBuzon(el,fecha,alRecibir,hayError){
  if(!el)return;
  const recibido=estado.ajustes?.recepciones?.[fecha];
  const titulo='<div class="rp-top"><span>'+ICONO.microfono+' Reparto de Pillín</span></div>';
  const alternativas='<details><summary>Otros métodos</summary><p>Si la conexión directa falla, descarga el reparto del <a target="_blank" rel="noopener noreferrer" href="'+BUZON+'?dia='+fecha+'">buzón privado</a> e impórtalo aquí.</p><input aria-label="Importar reparto de Doña Mencía" type="file" accept=".json,application/json"></details>';
  function mostrar(parte){
    if(!el.isConnected)return;
    if(recibido&&(!parte||recibido.revision===parte.revision)){
      el.innerHTML='<details><summary>Reparto incorporado · Versión '+recibido.revision+'</summary><p>Solo lo enviado. El inicio suma el sobrante confirmado.</p>'+listado(recibido.detalles.map(l=>({...l,producto:l.nombre,cantidad:l.enviado/1000,pvp:l.pvp/100})))+'</details>';
      return;
    }
    if(!parte){
      el.innerHTML=titulo+'<p>'+(error?esc(error):pendiente?.fecha===fecha?'Aún no hay reparto. Pídele a Pillín que lo prepare.':'Trae el género y los precios del '+esc(fechaCorta(fecha))+'.')+'</p><button class="btn primario" data-rp="leer">Recibir de Pillín</button>'+alternativas;
      return;
    }
    const cabecera=titulo+'<button class="rp-link" data-rp="leer">Actualizar reparto</button>';
    let filas;
    try{filas=previsualizar(estado,parte,fecha)}
    catch(e){el.innerHTML=cabecera+'<p role="alert">'+esc(e.message)+'</p><details><summary>Ver reparto recibido</summary>'+listado(parte.lineas)+'</details>';return}
    const kg=filas.filter(f=>f.ficha.unidad==='kg').reduce((s,f)=>s+f.envio,0);
    const ud=filas.filter(f=>f.ficha.unidad==='ud').reduce((s,f)=>s+f.envio,0);
    const tieneFresco=filas.some(f=>f.ficha.tipo!=='congelado');
    const previos=filas.some(f=>f.previo>0);
    const resto=filas.map(({ficha:p,previo},i)=>p.tipo==='congelado'?'':'<label>'+esc(p.nombre)+' ('+p.unidad+')<input data-resto="'+i+'" inputmode="decimal" type="text" placeholder="Sin sobrante" value="'+(previo>0?milesimasATexto(previo):'')+'"></label>').join('');
    const texto=filas.map(f=>({...f.ficha,producto:f.ficha.nombre,cantidad:f.envio/1000,pvp:f.pvp/100}));
    el.innerHTML=cabecera+'<small>Para '+esc(fechaCorta(fecha))+' · Versión '+parte.revision+'</small><h2>'+[kg&&fmtKg(kg),ud&&fmtUnidades(ud)].filter(Boolean).join(' y ')+' en camino</h2>'+
      listado(texto)+'<p>Precio de venta por kg o unidad. Revisa lo que ha llegado antes de confirmar.</p>'+
      (filas.some(f=>f.nueva)?'<p>Se añadirán al catálogo las fichas nuevas del reparto.</p>':'')+
      (tieneFresco?'<details '+(previos?'open':'')+'><summary>'+(previos?'Revisar el sobrante anterior':'¿Quedaba género de estos productos?')+'</summary><p>Solo lo anterior al reparto. Confirma los pesos reales. En blanco significa que no queda nada al confirmar.</p>'+resto+'</details><p>Si sobra otro producto, apúntalo en Género. El congelado conserva su stock.</p>':'')+
      '<div class="rp-error" role="alert"></div><button class="btn primario" data-rp="recibir">Confirmar recepción</button><p class="rp-foot">Si cambiaste algo con Pillín, actualiza el reparto antes de aceptar.</p>';
    const aceptar=el.querySelector('[data-rp=recibir]');
    aceptar.onclick=async()=>{
      if(hayError())return;
      aceptar.disabled=true;
      const alerta=el.querySelector('.rp-error');
      try{
        if(pendiente?.parte!==parte||!el.isConnected)return;
        const restos=filas.map(({ficha:p},i)=>{
          if(p.tipo==='congelado')return null;
          const valor=el.querySelector('[data-resto="'+i+'"]').value.trim();
          if(!valor)return 0;
          if(!/^\d{1,5}([.,]\d{1,3})?$/.test(valor))throw Error('Comprueba el sobrante de '+p.nombre+'.');
          return aMilesimas(valor);
        });
        const nuevo=recibir(estado,parte,fecha,restos,new Date().toISOString());
        const antes={...estado};
        Object.assign(estado,nuevo);
        if(!guardar()){Object.assign(estado,antes);comprobarGuardado(false);return}
        pendiente=null;alRecibir();avisar('Reparto incorporado a esta jornada.');
      }catch(e){alerta.textContent=e.name==='TypeError'?'No se pudo verificar el reparto. Vuelve a intentarlo.':e.message}
      finally{aceptar.disabled=false}
    };
  }
  el.onclick=async e=>{
    const boton=e.target.closest('button');
    if(boton?.dataset.rp!=='leer'||hayError())return;
    boton.disabled=true;
    try{
      const s=await solicitar(fecha);
      if(!el.isConnected)return;
      sessionStorage.setItem(llave,JSON.stringify(s));
      location.assign(BUZON+'?dia='+fecha+'&recibir='+s.publica);
    }catch{error='No se pudo abrir la conexión segura. Utiliza Otros métodos.';mostrar(null)}
    finally{boton.disabled=false}
  };
  el.onchange=async e=>{
    const archivo=e.target.files?.[0];
    if(!archivo||hayError())return;
    try{
      if(archivo.size>64000)throw Error();
      const parte=limpiar(JSON.parse(await archivo.text()));
      if(parte.fecha!==fecha||!el.isConnected)throw Error();
      pendiente={fecha,parte};error='';mostrar(parte);
    }catch{error='El archivo no corresponde a esta tienda y fecha, o contiene datos incorrectos.';mostrar(null)}
  };
  mostrar(pendiente?.fecha===fecha?pendiente.parte:null);
}
