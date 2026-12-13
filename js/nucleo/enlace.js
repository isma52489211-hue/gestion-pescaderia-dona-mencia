// Intercambio de una sola sesión. Solo viajan la clave pública y el sobre cifrado
// por el fragmento (#), que no se envía en las peticiones HTTP.
export const CAJA='https://isma52489211-hue.github.io/gestion-pescaderia-dona-mencia/';
export const BUZON='https://caja-mencia-reparto.ismael75.chatgpt.site/';
const parametros={name:'ECDH',namedCurve:'P-256'};
const crear=()=>crypto.subtle.generateKey(parametros,true,['deriveKey']);
const codificar=b=>btoa(Array.from(new Uint8Array(b),n=>String.fromCharCode(n)).join('')).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const leer=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const publica=async claves=>codificar(await crypto.subtle.exportKey('raw',claves.publicKey));
async function combinar(privada,remota){
  const publicKey=await crypto.subtle.importKey('raw',leer(remota),parametros,false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:publicKey},privada,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function solicitar(fecha){
  const par=await crear();
  return {fecha,hasta:Date.now()+10*60000,privada:await crypto.subtle.exportKey('jwk',par.privateKey),publica:await publica(par)};
}
export async function envolver(destino,datos){
  const par=await crear(),iv=crypto.getRandomValues(new Uint8Array(12));
  const k=await combinar(par.privateKey,destino);
  const bytes=new TextEncoder().encode(JSON.stringify(datos));
  const cifrado=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes);
  return [await publica(par),codificar(iv),codificar(cifrado)].join('.');
}
export async function abrir(solicitud,sobre){
  if(!solicitud||solicitud.hasta<Date.now()||sobre.length>100000)throw Error('Sesión caducada.');
  const privada=await crypto.subtle.importKey('jwk',solicitud.privada,parametros,false,['deriveKey']);
  const [origen,iv,cifrado]=sobre.split('.');
  const texto=await crypto.subtle.decrypt({name:'AES-GCM',iv:leer(iv)},await combinar(privada,origen),leer(cifrado));
  const datos=JSON.parse(new TextDecoder().decode(texto));
  if(datos.fecha!==solicitud.fecha||datos.parte&&datos.parte.fecha!==solicitud.fecha)throw Error('Día incorrecto.');
  return datos;
}
