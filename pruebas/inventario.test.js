import test from 'node:test';
import assert from 'node:assert/strict';
import {prepararInventario} from '../js/nucleo/inventario.js';
import {datosVacios} from '../js/nucleo/copia.js';
import {reposicion} from '../js/nucleo/congelado.js';
const azul={producto:'Prueba azul',unidad:'bolsa',cantidad:2,pvp:4.85,objetivo:5};
const rojo={producto:'Prueba roja',unidad:'kg',cantidad:1.25,pvp:5.15,objetivo:2};
const dia='2027-01-15';
const plan=(s=datosVacios(),v=1,...lineas)=>prepararInventario(s,{tienda:'DM',tipo:'inventario_inicial',revision:v,lineas:lineas.length?lineas:[azul]},dia);
test('vista previa sin mutación ni movimientos, reposición por formato',()=>{
 const s=datosVacios();const {copia}=plan(s,1,azul,rojo);
 assert.deepEqual(s,datosVacios());assert.deepEqual(copia.dias,{});
 assert.equal(copia.productos[0].pvp,485);assert.equal(copia.productos[0].unidad,'ud');
 assert.deepEqual(reposicion(copia.dias,copia.productos,dia).map(l=>l.falta),[3000,750]);
});
test('repetir, corregir y añadir sin sumar dos veces',()=>{
 const s=plan().copia;assert.equal(plan(s).listas,0);
 const mod=plan(s,2,{...azul,cantidad:0},rojo).copia;
 assert.equal(mod.productos.length,2);assert.equal(mod.productos[0].stockPartida.cantidad,0);
 assert.throws(()=>plan(mod));assert.throws(()=>plan(mod,3,rojo));
});
test('los incompletos no impiden guardar el resto y se pueden completar después',()=>{
 const s=plan(datosVacios(),1,azul,{producto:rojo.producto,unidad:'kg',objetivo:2});
 assert.equal(s.listas,1);assert.equal(s.copia.productos.length,1);
 assert.equal(plan(s.copia,2,azul,rojo).listas,1);
});
test('no altera cierres ni datos manuales ni convierte entregas en entradas',()=>{
 const s=plan().copia;s.dias[dia]={cerrado:{},congelado:{[s.productos[0].id]:{queda:1000}}};
 const mod=plan(s,2,{...azul,cantidad:3});assert.equal(mod.listas,0);assert.deepEqual(mod.copia.productos,s.productos);
 assert.deepEqual(mod.copia.dias,s.dias);
 const anterior=plan().copia;anterior.ajustes={};assert.equal(plan(anterior).listas,0);
});
test('rechaza duplicados, fracciones de bolsa y unidades desconocidas',()=>{
 for(const r of [[azul,azul],[{...azul,cantidad:1.1}],[{...azul,unidad:'caja'}]])assert.throws(()=>plan(datosVacios(),1,...r));
});
test('admite alta después del fresco, protege la jornada con sobrantes',()=>{
 const s=datosVacios();s.dias[dia]={genero:{prueba:{inicio:5000}},caja:{fondo:15000}};
 assert.equal(plan(s).listas,1);
 s.dias[dia].genero.prueba.sobra=0;
 assert.equal(plan(s).listas,0);
});
test('un nombre sin recuento ni objetivo queda pendiente, incluso con precio',()=>{
 const s=plan(datosVacios(),1,{producto:'Ejemplo',unidad:'bolsa',pvp:7});
 assert.equal(s.listas,0);assert.match(s.filas[0].motivo,/cantidad, objetivo/);assert.equal(s.copia.productos.length,0);
});
