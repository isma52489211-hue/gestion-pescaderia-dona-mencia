import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarApertura,filasApertura } from '../js/nucleo/apertura.js';
import { datosVacios } from '../js/nucleo/copia.js';
import { ponerQueda,lineaCongelado,ponerLlegada } from '../js/nucleo/congelado.js';
import { cuadreDeUnDia,terminarCierre } from '../js/nucleo/cierre.js';
const f='2027-01-15',g='2027-01-16',l={producto:'Producto A',unidad:'ud'},lista={tienda:'DM',tipo:'inventario_inicial',revision:1,lineas:[{...l,pvp:4,objetivo:8}]};
const parte=(fecha,n,revision=1)=>({tienda:'DM',tipo:'apertura',fecha,revision:n==null?0:revision,lineas:n==null?[]:[{...l,cantidad:n}]});
const iniciar=(s,fecha,n,v)=>aplicarApertura(s,lista,parte(fecha,n,v),fecha);
function cerrar(){
 const s=iniciar(datosVacios(),f,5);
 ponerQueda(s.dias,s.productos[0],f,2000);
 s.dias[f].caja={contado:1200,fondo:0,tarjeta:0,bizum:0};
 assert.deepEqual(terminarCierre(s.dias,s.productos,f,'13:30'),{});
 return s;
}
test('13 nombres sin cifras quedan pendientes, no se asigna el objetivo ni se inventan ventas',()=>{
 const lineas=Array.from({length:13},(_,i)=>({...l,producto:'Producto '+i,objetivo:5}));
 const s=aplicarApertura(datosVacios(),{...lista,lineas},parte(f),f);
 assert.equal(filasApertura(s,f).filter(r=>r.valor===null).length,13);
 assert.deepEqual(s.dias,{});assert.equal(s.productos.length,0);
});
test('sobran dos, se reponen hasta cinco, queda una, se venden cuatro y el cierre anterior permanece',()=>{
 const s=cerrar(),c=iniciar(s,g,5);
 assert.equal(filasApertura(c,g)[0].valor,5000);
 assert.deepEqual(s.dias[f],c.dias[f]);
 const r=iniciar(c,g,5);assert.deepEqual(r,c);
 ponerQueda(c.dias,c.productos[0],g,1000);
 assert.equal(cuadreDeUnDia(c.dias,c.productos,g).teorico,1600);
 assert.equal(cuadreDeUnDia(c.dias,c.productos,f).teorico,1200);
 assert.throws(()=>iniciar(c,g,3,2));assert.throws(()=>iniciar(s,f,4,2));
});
test('sin parte conserva lo contado aunque el objetivo sea ocho y admite cero confirmado',()=>{
 const s=cerrar();assert.equal(filasApertura(iniciar(s,g),g)[0].valor,2000);
 const c=iniciar(s,g,0);assert.equal(filasApertura(c,g)[0].valor,0);
 assert.equal(c.ajustes.inicioPillin.avisos.length,1);
});
test('corrige totales, impide una versión anterior, respeta las llegadas y la fecha',()=>{
 const s=iniciar(datosVacios(),f,5);const c=iniciar(s,f,3,2);
 assert.deepEqual(iniciar(s,f,5),s);
 assert.equal(lineaCongelado(c.dias,c.productos[0],f).habia,3000);
 assert.throws(()=>iniciar(c,f,5,1));
 assert.throws(()=>aplicarApertura(s,lista,parte(g,8),f));
 assert.throws(()=>aplicarApertura(s,lista,{...parte(f,8),tienda:'LU'},f));
 ponerLlegada(c.dias,c.productos[0],f,1000);
 assert.throws(()=>iniciar(c,f,5,3));assert.equal(filasApertura(c,f)[0].valor,4000);
});
test('cantidad sin precio se muestra sin inventar precio, el cuadre monetario queda incompleto',()=>{
 const s=aplicarApertura(datosVacios(),{...lista,lineas:[l]},parte(f,5),f);
 assert.equal(filasApertura(s,f)[0].valor,5000);assert.equal(filasApertura(s,f)[0].sinPrecio,true);
 ponerQueda(s.dias,s.productos[0],f,3000);s.dias[f].caja={contado:0,fondo:0,tarjeta:0,bizum:0};
 assert.equal(cuadreDeUnDia(s.dias,s.productos,f).completo,false);
});

import { filasPrevias } from '../js/nucleo/apertura.js';
test('la previa distingue cero, kilos y pendientes sin tomar cantidades del inventario',()=>{
  const b={producto:'Producto B',unidad:'kg'},c={...l,producto:'Producto C',cantidad:9,objetivo:10};
  const inv={...lista,lineas:[c,b,l]},a=parte(g,0);
  a.lineas.push({...b,cantidad:1.275});
  const antes=structuredClone([inv,a]);
  assert.deepEqual(filasPrevias(inv,a,g).map(x=>x.valor),[0,1275,null]);
  assert.deepEqual([inv,a],antes);
  assert.throws(()=>filasPrevias(inv,a,f));
  assert.throws(()=>filasPrevias(inv,{...a,tienda:'LU'},g));
  assert.throws(()=>filasPrevias(inv,{...a,lineas:[{...b,unidad:'ud',cantidad:1}]},g));
  assert.throws(()=>filasPrevias(inv,{...a,lineas:[...a.lineas,...a.lineas]},g));
});
