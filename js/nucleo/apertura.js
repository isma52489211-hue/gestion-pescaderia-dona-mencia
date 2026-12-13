import { normalizar, crearProducto } from './productos.js';
import { comprobar } from './inventario.js';
import { lineaCongelado } from './congelado.js';
import { diaVacio } from './dia.js';
import { esFecha } from './fechas.js';

export function validarLista(lista,tipo){
  if(lista?.tienda!=='DM'||lista.tipo!==tipo||!Number.isSafeInteger(lista.revision)||lista.revision<0||
    !Array.isArray(lista.lineas)||lista.lineas.length>250||(!lista.revision&&lista.lineas.length))throw Error('Lista incorrecta.');
  const mapa=new Map();
  for(const l of lista.lineas){
    comprobar(l);
    const k=normalizar(l.producto);
    if(mapa.has(k)||tipo==='apertura'&&l.cantidad==null)throw Error('Revisa el recuento de '+l.producto);
    mapa.set(k,l);
  }
  return mapa;
}

export function yaContando(d){
  return !!(d?.cerrado||d?.salidas?.length||d?.caja?.movimientos?.length||
    ['contado','tarjeta','bizum'].some(k=>d?.caja?.[k]!=null)||
    Object.values(d?.genero||{}).some(g=>g.sobra!=null||g.cambios?.length)||
    Object.values(d?.congelado||{}).some(g=>g.queda!=null||g.sinVenta));
}

// Un recuento tras reponer sustituye el inicio de ESA fecha. Nunca es una llegada.
export function aplicarApertura(estado,lista,apertura,fecha){
  if(!esFecha(fecha)||apertura?.fecha!==fecha)throw Error('La fecha de apertura no coincide.');
  const catalogo=validarLista(lista,'inventario_inicial'),totales=validarLista(apertura,'apertura');
  if(yaContando(estado.dias[fecha])||Object.keys(estado.dias).some(f=>f>fecha))throw Error('Ya hay movimientos, recuentos o cierres. Se mantienen los datos guardados.');
  const copia=structuredClone(estado),aj=copia.ajustes;
  const anterior=aj.inicioPillin;
  if((anterior?.revision??0)>lista.revision||(anterior?.fecha===fecha&&anterior.diaria>apertura.revision)||
     (aj.inventarioInicial?.revision??0)>lista.revision)throw Error('La versión recibida es anterior a la guardada.');
  for(const [k,l] of totales)if(catalogo.get(k)?.unidad!==l.unidad)throw Error('Revisa el formato de '+l.producto);
  const avisos=[];
  for(const [k,l] of catalogo){
    const t=totales.get(k),unidad=l.unidad==='kg'?'kg':'ud';
    const fichas=copia.productos.filter(p=>normalizar(p.nombre)===k);
    let p=fichas[0];
    if(fichas.length>1||p&&(p.archivado||p.tipo!=='congelado'||p.unidad!==unidad)){
      avisos.push(l.producto+' · Revisa el nombre y la unidad en Productos.');continue;
    }
    const inicial=p?.stockPartida;
    if(inicial?.fecha>fecha)throw Error('Hay una fecha de partida posterior.');
    const total=t?.cantidad??(!inicial?l.cantidad:null);
    if(!p&&total==null)continue;
    if(!p){
      p=crearProducto({nombre:l.producto,tipo:'congelado',unidad,formato:l.unidad==='bolsa'?'bolsa':''},copia.productos);
      copia.productos.push(p);
    }
    if(l.pvp!=null&&p.pvp==null)p.pvp=Math.round(l.pvp*100);
    if(l.objetivo!=null&&p.stockIdeal==null)p.stockIdeal=Math.round(l.objetivo*1000);
    if(l.pvp!=null&&p.pvp!==Math.round(l.pvp*100))avisos.push(p.nombre+' · Precio distinto. Se conserva el de la ficha.');
    if(total==null)continue;
    const n=Math.round(total*1000);
    if(!inicial)p.stockPartida={fecha,cantidad:n};
    if(!t)continue;
    const d=copia.dias[fecha]??=diaVacio();
    const c=((d.congelado??={})[p.id]??={});
    if(c.llega!=null)throw Error('Ya hay una llegada de '+p.nombre+'. Se conserva sin duplicarla.');
    const anteriorReal=c.antesDeReponer??(inicial&&c.aperturaReal==null?lineaCongelado(copia.dias,p,fecha).inicio:null);
    if(anteriorReal!=null)c.antesDeReponer=anteriorReal;
    if(anteriorReal!=null&&n<anteriorReal)avisos.push(p.nombre+' · Hay menos que al cierre anterior. Revisa la diferencia antes de vender.');
    c.aperturaReal=n;
    c.versionApertura=apertura.revision;
  }
  aj.inicioPillin={fecha,revision:lista.revision,diaria:apertura.revision,lineas:lista.lineas,avisos};
  return copia;
}

export function filasApertura(estado,fecha){
  const res=new Map();
  const a=estado.ajustes.inicioPillin;
  if(a&&a.fecha<=fecha&&!estado.dias[fecha]?.cerrado){
    for(const l of a.lineas)res.set(normalizar(l.producto),{nombre:l.producto,unidad:l.unidad,valor:null,origen:'Sin recuento'});
  }
  for(const p of estado.productos.filter(p=>p.tipo==='congelado')){
    if(p.stockPartida?.fecha>fecha)continue;
    const l=lineaCongelado(estado.dias,p,fecha);
    if(p.archivado&&!l.habia)continue;
    const c=estado.dias[fecha]?.congelado?.[p.id];
    const valor=l.pendientesAntes.length?null:l.habia;
    const origen=l.pendientesAntes.length?'Cierre pendiente':valor==null?'Sin recuento':l.llega?'Incluye llegada':c?.aperturaReal!=null?'Tras reponer':p.stockPartida?.fecha===fecha?'Inicial':'Del cierre';
    res.set(normalizar(p.nombre),{nombre:p.nombre,unidad:p.unidad,valor,origen,sinPrecio:!l.pvp});
  }
  return [...res.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
}

// Solo lo dictado para la fecha. Sin existencias locales, objetivos ni arrastres.
export function filasPrevias(lista,parte,fecha){
  if(!esFecha(fecha)||new Date(fecha).toISOString().slice(0,10)!==fecha||parte?.fecha!==fecha)throw Error('Fecha incorrecta.');
  const catalogo=validarLista(lista,'inventario_inicial'),totales=validarLista(parte,'apertura');
  for(const [k,l] of totales)if(catalogo.get(k)?.unidad!==l.unidad)throw Error('Revisa el formato de '+l.producto);
  return [...catalogo].map(([k,l])=>{
    const t=totales.get(k);
    return {nombre:l.producto,unidad:l.unidad,valor:t?Math.round(t.cantidad*1000):null,origen:t?'Tras reponer':'Sin recuento'};
  }).sort((a,b)=>Number(a.valor==null)-Number(b.valor==null)||a.nombre.localeCompare(b.nombre,'es'));
}
