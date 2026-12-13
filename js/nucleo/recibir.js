import { validarParte } from './reparto.js';
import { normalizar, crearProducto } from './productos.js';
import { HABITUALES } from './habituales.js';
import { lineaCongelado, ponerLlegada } from './congelado.js';
import { diaVacio } from './dia.js';

export function previsualizar(estado, parte, fecha) {
  const {lineas}=validarParte(parte);
  if (parte.fecha!==fecha || !Number.isSafeInteger(parte.revision) || parte.revision<1) throw Error('Fecha o revisión incorrecta.');
  const d=estado.dias[fecha];
  if(d?.cerrado) throw Error('Jornada cerrada. Se conserva el cierre.');
  const recibido=estado.ajustes?.recepciones?.[fecha];
  if(recibido)throw Error(recibido.revision===parte.revision?'Ya has incorporado este reparto.':'Hay una revisión posterior a la recepción. Contrástala con el género del día, sin sumarla otra vez.');
  if(d?.salidas?.length||['contado','tarjeta','bizum'].some(k=>d?.caja?.[k]!=null)||d?.caja?.movimientos?.length||Object.values(d?.genero||{}).some(g=>g.sobra!=null||g.cambios?.length)||Object.values(d?.congelado||{}).some(g=>g.queda!=null||g.sinVenta))throw Error('Ya hay movimientos o recuentos en esta jornada. Revisa el reparto por separado.');
  const anterior=Object.keys(estado.dias).filter(f=>f<fecha).sort().at(-1);
  const usados=new Set(), catalogo=[...estado.productos];
  return lineas.map(l=>{
    const nombre=normalizar(l.producto);
    const plantilla=HABITUALES.find(t=>[t.nombre,...t.alias].map(normalizar).includes(nombre));
    const nombres=new Set(plantilla?[plantilla.nombre,...plantilla.alias].map(normalizar):[nombre]);
    const exactos=catalogo.filter(p=>normalizar(p.nombre)===nombre);
    const candidatos=exactos.length ? exactos : catalogo.filter(p=>nombres.has(normalizar(p.nombre)));
    const p=candidatos[0]??crearProducto({nombre:l.producto,tipo:l.tipo,unidad:l.unidad},catalogo);
    if(p.id in Object.prototype||candidatos.length>1||p.archivado||p.unidad!==l.unidad||p.tipo!==l.tipo)
      throw Error(l.producto+' · No coincide con una única ficha activa del mismo tipo y unidad.');
    if(usados.has(p.id))throw Error(l.producto+' aparece dos veces. Revisa el nombre y la variedad.');
    usados.add(p.id);
    if(!candidatos.length)catalogo.push(p);
    if(d?.genero?.[p.id]||d?.congelado?.[p.id])throw Error(p.nombre+' ya tiene datos de hoy. Se conservan sin sumar ni sustituir.');
    if(p.tipo==='congelado'){
      const cong=lineaCongelado(estado.dias,p,fecha);
      if(cong.inicio==null||cong.pendientesAntes.length)throw Error(p.nombre+' · Confirma antes el stock inicial y los recuentos en Congelado.');
    }
    const previo=anterior&&estado.dias[anterior].cerrado?estado.dias[anterior].genero?.[p.id]?.sobra:null;
    return {ficha:p,nueva:!candidatos.length,envio:Math.round(l.cantidad*1000),pvp:Math.round(l.pvp*100),previo:previo??null};
  });
}

// Solo se construye una copia tras una confirmación humana del reparto. El cierre y la caja no se escriben aquí.
export function recibir(estado,parte,fecha,restos,fechaRegistro) {
  const filas=previsualizar(estado,parte,fecha);
  const copia=structuredClone(estado);
  const d=copia.dias[fecha]??=diaVacio();
  d.genero??={};
  const detalles=[];
  for(const [i,f] of filas.entries()){
    const p=f.ficha;
    const resto=restos[i];
    if(f.nueva)copia.productos.push(structuredClone(p));
    if(p.tipo==='congelado'){
      if(resto!=null||ponerLlegada(copia.dias,p,fecha,f.envio).error) throw Error('Revisa el stock de '+p.nombre);
      d.congelado[p.id].pvp=f.pvp;
      d.congelado[p.id].desdeReparto=true;
    }else{
      if(!Number.isSafeInteger(resto)||resto<0||resto>99999999||(p.unidad==='ud'&&resto%1000))throw Error('Revisa el sobrante de '+p.nombre);
      d.genero[p.id]={inicio:f.envio+resto,pvp:f.pvp,coste:null,desdeReparto:true};
    }
    detalles.push({id:p.id,nombre:p.nombre,unidad:p.unidad,enviado:f.envio,previo:resto,pvp:f.pvp});
  }
  (copia.ajustes.recepciones??={})[fecha]={revision:parte.revision,fechaRegistro,detalles};
  return copia;
}
