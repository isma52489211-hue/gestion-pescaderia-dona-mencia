import { normalizar, crearProducto } from './productos.js';

export function comprobar(l) {
  if(typeof l?.producto!=='string'||!/^[\p{L}\p{N} ()+.,%/'-]{2,80}$/u.test(l.producto)||!/\p{L}/u.test(l.producto)||!['kg','ud','bolsa'].includes(l.unidad))throw Error('Producto o unidad incorrectos.');
  for(const k of ['cantidad','objetivo','pvp']){
    if(!(k in l))continue;
    const x=l[k],dec=k==='pvp'?2:l.unidad==='kg'?3:0;
    if(!Number.isFinite(x)||x<0||x>=100000||(k!=='cantidad'&&x===0)||Number(x.toFixed(dec))!==x)throw Error('Revisa '+k+' de '+l.producto+'.');
  }
}

// La lista es un inventario inicial acumulativo, nunca una suma de entradas.
export function prepararInventario(estado,lista,fecha){
  const previo=estado.ajustes.inventarioInicial;
  if(lista?.tienda!=='DM'||lista.tipo!=='inventario_inicial'||!Number.isSafeInteger(lista.revision)||lista.revision<1||!Array.isArray(lista.lineas)||!lista.lineas.length||lista.lineas.length>250)throw Error('Lista de congelado no válida.');
  if(previo?.revision>lista.revision)throw Error('Hay una versión posterior en este móvil.');
  const copia=structuredClone(estado),vistos=new Set(),filas=[],aplicadas=[];
  for(const l of lista.lineas){
    comprobar(l);
    const clave=normalizar(l.producto);
    if(vistos.has(clave))throw Error('Producto repetido: '+l.producto);
    vistos.add(clave);
    const anterior=previo?.aplicadas?.find(x=>x.clave===clave);
    const unidad=l.unidad==='kg'?'kg':'ud';
    const cantidad=l.cantidad==null?null:Math.round(l.cantidad*1000);
    const precio=l.pvp==null?null:Math.round(l.pvp*100);
    const ideal=l.objetivo==null?null:Math.round(l.objetivo*1000);
    const registro={clave,cantidad,precio,ideal,unidad:l.unidad};
    const igual=anterior&&['cantidad','precio','ideal','unidad'].every(k=>registro[k]===anterior[k]);
    if(igual){aplicadas.push(anterior);continue}
    const opciones=copia.productos.filter(p=>normalizar(p.nombre)===clave);
    const p=opciones[0];
    const fila={producto:l.producto,unidad:l.unidad,cantidad:l.cantidad,objetivo:l.objetivo,pvp:l.pvp};
    filas.push(fila);
    const saltar=motivo=>{fila.motivo=motivo;if(anterior)aplicadas.push(anterior)};
    if(opciones.length>1||p&&(p.archivado||p.tipo!=='congelado'||p.unidad!==unidad)||anterior&&anterior.id!==p?.id){
      saltar('Revisa nombre, ficha y formato');continue;
    }
    const importe=precio??p?.pvp,meta=ideal??p?.stockIdeal;
    const faltan=[cantidad==null?'cantidad':'',!importe?'precio':'',!meta?'objetivo':''].filter(Boolean);
    if(faltan.length){saltar('Falta '+faltan.join(', '));continue}
    const ficha=p??crearProducto({nombre:l.producto,tipo:'congelado',unidad,formato:l.unidad==='bolsa'?'bolsa':''},copia.productos);
    const usado=Object.entries(estado.dias).some(([f,d])=>d.congelado?.[ficha.id]||d.salidas?.some(s=>s.producto===ficha.id)||
      (f>=(p?.stockPartida?.fecha??fecha)&&(d.cerrado||d.caja?.contado!=null||Object.values(d.genero??{}).some(g=>g.sobra!=null||g.cambios?.length)||Object.values(d.congelado??{}).some(g=>g.queda!=null||g.sinVenta)||d.salidas?.length||d.caja?.tarjeta!=null||d.caja?.bizum!=null)));
    if(usado){saltar('Hay movimientos o recuentos. Revisa antes de otra apertura');continue}
    if(p?.stockPartida&&(!anterior||p.stockPartida.cantidad!==anterior.cantidad||p.stockPartida.fecha!==anterior.fecha)){
      saltar('Se conserva el stock ya registrado');continue;
    }
    if(p&&((p.pvp!=null&&p.pvp!==importe&&p.pvp!==anterior?.importe)||(p.stockIdeal!=null&&p.stockIdeal!==meta&&p.stockIdeal!==anterior?.meta))){
      saltar('Se conserva el precio u objetivo del catálogo');continue;
    }
    if(!p)copia.productos.push(ficha);
    ficha.pvp=importe;ficha.stockIdeal=meta;
    ficha.stockPartida={fecha:p?.stockPartida?.fecha??fecha,cantidad};
    Object.assign(fila,{pvp:importe/100,objetivo:meta/1000,accion:p?'Actualizar':'Añadir'});
    aplicadas.push({...registro,id:ficha.id,fecha:ficha.stockPartida.fecha,importe,meta});
  }
  if(previo?.aplicadas?.some(x=>!vistos.has(x.clave)))throw Error('Faltan productos de la lista anterior. Vuelve a recibirla.');
  copia.ajustes.inventarioInicial={revision:lista.revision,aplicadas};
  return {copia,filas,listas:filas.filter(f=>f.accion).length};
}
