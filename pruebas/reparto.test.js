import test from 'node:test';
import assert from 'node:assert/strict';
import { validarParte } from '../js/nucleo/reparto.js';
import { previsualizar,recibir } from '../js/nucleo/recibir.js';
import { crearProducto } from '../js/nucleo/productos.js';
import { lineaGenero, fijarPreciosGenero } from '../js/nucleo/dia.js';
import { lineaCongelado } from '../js/nucleo/congelado.js';
import { datosVacios, normalizarDatos } from '../js/nucleo/copia.js';
import { solicitar,envolver,abrir } from '../js/nucleo/enlace.js';
const fecha='2027-01-15',antes='2027-01-14';
const l={producto:'Producto de prueba',tipo:'fresco',cantidad:2.25,unidad:'kg',pvp:3.47};
const p={tienda:'DM',fecha,revision:1,lineas:[l]};
const carga=(s=datosVacios(),parte=p,restos=[0])=>recibir(s,parte,fecha,restos,'2027-01-15T07:00:00Z');
test('un envío sin confirmar no toca datos, recibido conserva el fondo y separa coste y PVP',()=>{
 const s=datosVacios();s.dias[fecha]={caja:{fondo:14000},genero:{}};
 const original=structuredClone(s);previsualizar(s,p,fecha);
 const r=carga(s);assert.deepEqual(s,original);assert.deepEqual(r.dias[fecha].caja,{fondo:14000});
 const g=Object.values(r.dias[fecha].genero)[0];
 assert.equal(g.inicio,2250);assert.equal(g.pvp,347);assert.equal(g.coste,null);
 assert.equal(r.dias[fecha].cerrado,undefined);
});
test('no se suman reintentos, ni revisiones posteriores tras recargar',()=>{
 const s=normalizarDatos(JSON.parse(JSON.stringify(carga())));
 assert.throws(()=>carga(s),/Ya has/);
 assert.throws(()=>carga(s,{...p,revision:2}),/posterior/);
});
test('impide sobrescribir un cierre, recuento o mercancía manual',()=>{
 for(const d of [{cerrado:{}},{caja:{contado:0}},{genero:{'producto-de-prueba':{inicio:300}}},{salidas:[{}]}]){
 const s=datosVacios();s.dias[fecha]=d;assert.throws(()=>carga(s));}
});
test('solo suma sobrantes confirmados y no hereda costes anteriores',()=>{
 const s=datosVacios(),prod=crearProducto({nombre:l.producto,tipo:l.tipo,coste:140,pvp:800});s.productos.push(prod);
 s.dias[antes]={cerrado:{},genero:{[prod.id]:{sobra:1700,pvp:780,coste:110}}};
 assert.equal(previsualizar(s,p,fecha)[0].previo,1700);
 const r=carga(s,p,[1500]);fijarPreciosGenero(r.dias,r.productos,fecha);
 const g=lineaGenero(r.dias,prod,fecha);assert.equal(g.inicio,3750);assert.equal(g.coste,null);assert.equal(g.pvp,347);
 assert.deepEqual(s.dias[antes],r.dias[antes]);assert.equal(r.productos[0].pvp,800);
});
test('no acepta cajas, unidades fraccionadas ni precios inválidos',()=>{
 for(const m of [{unidad:'caja'},{unidad:'ud'},{cantidad:0},{cantidad:1.1234},{pvp:3.142},{pvp:-1},{pvp:null},{producto:'<script>'},{coste:15}]){
 assert.throws(()=>validarParte({...p,lineas:[{...l,...m}]}));}
});
test('rechaza otro destino, día imposible o jornada distinta',()=>{
 for(const m of [{tienda:'LU'},{fecha:antes},{fecha:'2027-02-29'}])assert.throws(()=>carga(datosVacios(),{...p,...m}));
});
test('un alias no duplica el género y una unidad no cambia de formato',()=>{
 const s=datosVacios();s.productos.push(crearProducto({nombre:'Merluza',tipo:'fresco',unidad:'kg'}));
 assert.throws(()=>carga(s,{...p,lineas:[{...l,producto:'Merluza',cantidad:2,unidad:'ud'}]}));
 assert.throws(()=>carga(s,{...p,lineas:[{...l,producto:'Caballa'},{...l,producto:'Caballas'}]},[0,0]));
 assert.throws(()=>carga(s,{...p,lineas:[l,l]},[0,0]));
});
test('congelado requiere stock confirmado, registra llegada una vez',()=>{
 const s=datosVacios(),parte={...p,lineas:[{...l,tipo:'congelado',cantidad:3,unidad:'ud'}]};
 assert.throws(()=>carga(s,parte,[null]),/stock/);
 const prod=crearProducto({nombre:l.producto,tipo:'congelado',unidad:'ud',coste:290});
 prod.stockPartida={fecha,cantidad:4000};s.productos.push(prod);
 const r=carga(s,parte,[null]),g=lineaCongelado(r.dias,prod,fecha);
 assert.equal(g.habia,7000);assert.equal(g.pvp,347);assert.equal(g.coste,null);
});
test('el envío cifrado solo se abre en su sesión y fecha',async()=>{
 const sesion=await solicitar(fecha),datos={fecha,parte:p};
 const sobre=await envolver(sesion.publica,datos);
 assert.equal(sesion.publica.length,87);assert.ok(!sobre.includes(l.producto));
 assert.deepEqual(await abrir(JSON.parse(JSON.stringify(sesion)),sobre),datos);
 await assert.rejects(abrir(await solicitar(fecha),sobre));
 await assert.rejects(abrir({...sesion,hasta:0},sobre));
 await assert.rejects(abrir({...sesion,fecha:antes},sobre));
 await assert.rejects(abrir(sesion,sobre.slice(0,-5)+'AbCD'));
});
