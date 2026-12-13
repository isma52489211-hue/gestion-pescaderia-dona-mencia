// Un parte completo de mercancía ENVIADA. No implica recepción ni venta.
export function validarParte(entrada) {
  const fallar = motivo => { throw new Error(motivo); };
  if (!entrada || entrada.tienda !== 'DM') fallar('Falta el destino Doña Mencía (DM).');
  const fecha = entrada.fecha;
  if (typeof fecha !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(fecha) ||
      !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0,10) !== fecha)
    fallar('Indica la fecha de venta en formato AAAA-MM-DD.');
  if (!Array.isArray(entrada.lineas) || !entrada.lineas.length || entrada.lineas.length > 150)
    fallar('Se necesita un reparto de 1 a 150 productos.');
  const usados = new Set();
  function cantidad(x, n, campo, decimales) {
    if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0 || x >= 100000 ||
        Number(x.toFixed(decimales)) !== x) fallar('Línea '+n+' · Revisa '+campo+'.');
    return x;
  }
  const lineas = entrada.lineas.map((l,i) => {
    const n=i+1;
    if (!l || typeof l.producto !== 'string' || !/^[\p{L}\p{N} ()+.,%/'-]{2,80}$/u.test(l.producto)
       || !/\p{L}/u.test(l.producto) || l.producto.trim().length<2) fallar('Revisa el nombre del producto en la línea '+n+'.');
    const producto=l.producto.trim().replace(/ +/g,' ');
    const clave=producto.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if (usados.has(clave)) fallar('Se repite '+producto+'. Confirma su total o distingue los formatos.');
    usados.add(clave);
    if (!['fresco','marisco','gordo','congelado'].includes(l.tipo)) fallar('Falta la familia de '+producto+'.');
    if (!['kg','ud'].includes(l.unidad)) fallar(producto+' necesita kg medidos o unidades de venta. No conviertas cajas sin confirmar.');
    if (Object.keys(l).some(k=>!['producto','tipo','cantidad','unidad','pvp'].includes(k)))
      fallar('Indica solo nombre, tipo, cantidad, unidad y precio de venta.');
    return {producto,tipo:l.tipo,cantidad:cantidad(l.cantidad,n,'la cantidad en '+l.unidad,l.unidad==='kg'?3:0),unidad:l.unidad,
      pvp:cantidad(l.pvp,n,'el precio de venta en euros por '+l.unidad,2)};
  });
  return {tienda:'DM',fecha,lineas};
}
