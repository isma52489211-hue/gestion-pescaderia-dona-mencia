import { estado, guardar } from '../datos/almacen.js';
import { aplicarApertura, filasApertura, validarLista, yaContando } from '../nucleo/apertura.js';
import { solicitar, abrir, BUZON } from '../nucleo/enlace.js';
import { hoyISO, fechaLarga, sumarDias, abreEseDia } from '../nucleo/fechas.js';
import { fmtKg,fmtUnidades } from '../nucleo/numeros.js';
import { datosVacios } from '../nucleo/copia.js';
import { escapar as esc } from '../ui.js';

const llave='cdm.apertura.sesion';
let aviso='';
export async function pedirApertura(modo='activar'){
  if(!navigator.onLine)throw Error('Conéctate para consultar a Pillín.');
  const s=await solicitar(hoyISO());
  sessionStorage.setItem(llave,JSON.stringify({...s,modo}));
  location.replace(BUZON+'?vista=apertura&dia='+s.fecha+'&recibir='+s.publica);
}
function listado(filas){
  const uds=filas.filter(f=>f.unidad!=='kg').reduce((n,f)=>n+(f.valor||0),0);
  const kg=filas.filter(f=>f.unidad==='kg').reduce((n,f)=>n+(f.valor||0),0);
  const pendientes=filas.filter(f=>f.valor==null).length;
  return '<p class="ap-total">'+[filas.length+(filas.length===1?' producto':' productos'),uds?fmtUnidades(uds):'',kg?fmtKg(kg):'',pendientes?pendientes+' pendientes':''].filter(Boolean).join(' · ')+'</p>'+
    '<ul class="ap-filas">'+filas.map(f=>'<li><span>'+esc(f.nombre)+'<small>'+esc(f.origen)+(f.sinPrecio?' · Sin precio':'')+'</small></span><b>'+(f.valor==null?'Pendiente':f.unidad==='kg'?fmtKg(f.valor):fmtUnidades(f.valor))+'</b></li>').join('')+'</ul>';
}
function ensayo(lista){
  validarLista(lista,'inventario_inicial');
  if(!lista.lineas.length)throw Error('No hay productos para la prueba.');
  let fecha=hoyISO();while(!abreEseDia(fecha))fecha=sumarDias(fecha,1);
  const muestra={...lista,lineas:lista.lineas.map(({producto,unidad})=>({producto,unidad,pvp:1}))};
  const prueba=aplicarApertura(datosVacios(),muestra,{tienda:'DM',tipo:'apertura',fecha,revision:1,lineas:muestra.lineas.map(({producto,unidad})=>({producto,unidad,cantidad:5}))},fecha);
  const vista=document.createElement('main');vista.className='ap-demo';
  vista.innerHTML='<section class="tarjeta ap"><b class="ap-sello">SIMULACIÓN · DOÑA MENCÍA</b><h1>Inicio de jornada</h1><p>'+esc(fechaLarga(fecha))+'</p><h2>Congelado de apertura</h2><p>Solo para probar · Cinco por producto. No se guarda nada en caja.</p>'+listado(filasApertura(prueba,fecha))+'<a class="btn primario" href="./">Salir de la prueba</a></section>';
  document.body.replaceChildren(vista);
}
export async function iniciarApertura(){
  const q=new URLSearchParams(location.search);
  const hoy=hoyISO();
  let prueba=q.get('prueba')==='congelado';
  try{
    if(location.hash.startsWith('#apertura=')){
      const sobre=location.hash.slice(10);
      history.replaceState(null,'',location.pathname);
      const s=JSON.parse(sessionStorage.getItem(llave));sessionStorage.removeItem(llave);
      prueba=s?.modo==='prueba';
      const datos=await abrir(s,sobre);
      if(datos.fallo||datos.fecha!==hoy)throw Error('No se pudo comprobar la apertura de hoy.');
      if(prueba){ensayo(datos.lista);return true}
      const copia=aplicarApertura(estado,datos.lista,datos.apertura,hoy);
      copia.ajustes.aperturaDiaria=true;
      const antes={...estado};Object.assign(estado,copia);
      if(!guardar()){Object.assign(estado,antes);throw Error('No se pudo guardar. Vuelve a abrir la app.')}
      return false;
    }
    if(prueba){await pedirApertura('prueba');return true}
    if(location.hash||q.has('vista')||q.has('dia')||yaContando(estado.dias[hoy]))return false;
    if(q.get('apertura')&&q.get('apertura')!==hoy){aviso='Esta apertura es para otra fecha. Se consultará al abrir ese día.';return false}
    const auto=estado.ajustes.aperturaDiaria;
    if(auto&&(estado.ajustes.inicioPillin?.fecha!==hoy||q.get('apertura')===hoy)){
      await pedirApertura('diaria');return true;
    }
  }catch(e){
    aviso='No se actualizó el congelado. '+(e.name==='Error'?e.message:'Comprueba la conexión y vuelve a intentarlo.');
    if(prueba){
      document.body.innerHTML='<main class="ap-demo"><section class="tarjeta"><h1>Prueba de apertura</h1><p>'+esc(aviso)+'</p><a href="?prueba=congelado">Volver a probar</a></section></main>';
      return true;
    }
  }
  return false;
}
export function pintarApertura(fecha){
  const filas=filasApertura(estado,fecha),a=estado.ajustes.inicioPillin;
  const hoy=fecha===hoyISO(),activa=estado.ajustes.aperturaDiaria;
  const mensajes=hoy?[aviso,...(a?.fecha===fecha?a.avisos:[])].filter(Boolean):[];
  const controles=hoy&&!yaContando(estado.dias[fecha]);
  return '<section class="tarjeta ap"><div class="ap-cab"><img src="assets/iconos/frio.svg" width="38" height="38" alt=""><h2>Congelado de apertura</h2></div>'+
    mensajes.map(m=>'<p class="ap-alerta">'+esc(m)+'</p>').join('')+
    (filas.length?listado(filas):'<p>La lista de Pillín aparecerá aquí al conectar este móvil.</p>')+
    (controles?'<button type="button" class="btn '+(activa?'secundario':'primario')+'" id="ap-leer">'+(activa?'Actualizar con Pillín':'Activar apertura diaria con Pillín')+'</button><p class="ayuda">'+
    (activa?'Se consulta al abrir cada día. Si dictas después, pulsa Actualizar.':'Al activar, se guardan en este móvil los totales dictados para hoy. Cada día se consultará el buzón al abrir.')+'</p>'+
    (activa?'<details><summary>Opciones de apertura</summary><button class="btn secundario" id="ap-parar">Desactivar consulta diaria</button></details>':''):'')+'</section>';
}
