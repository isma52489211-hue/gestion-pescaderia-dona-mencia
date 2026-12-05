# Caja Doña Mencía · Pescaderías Adolfo

Aplicación web para controlar la caja de la tienda de Doña Mencía **a partir del género**: sabiendo lo que se lleva, lo que sobra y el precio de venta, calcula lo que debería haber en caja y lo compara con lo cobrado.

Parte de la experiencia de la app de Luque, corrigiendo sus puntos débiles: datos en un solo aparato, sin usuarios ni permisos, y casillas vacías que contaban como «vendido todo».

## Cómo usarla

**En el móvil, la tablet o el ordenador:** https://isma52489211-hue.github.io/gestion-pescaderia-dona-mencia/

En el móvil se puede instalar desde el menú del navegador («Añadir a pantalla de inicio») y funciona sin conexión. Los datos se guardan en cada aparato: no se comparten entre ellos.

## Decisiones

- **Cuadre de género contra caja** (no hay báscula con total del día).
- **Coste y ganancia**, **cambios de precio durante el día** y **gastos de caja detallados**.
- La tienda abre de **martes a sábado, de 8:30 a 13:30**.
- El congelado se cobra en la misma caja: **se cuenta todo en cada cierre** (o «No se ha vendido nada») y lo vendido entra en el cuadre.
- El sobrante no pasa solo al día siguiente: cada día se apunta el género con el que se empieza.
- Los productos **se archivan, no se borran**, para no romper los días ya apuntados.
- **De momento los datos se guardan en el aparato**, con copia de seguridad descargable. La nube y los PIN se dejan para el final, por decidir.

## Plan por pasos

1. Base de la app: marca, secciones y cálculos con pruebas automáticas. **Hecho.**
2. Productos: catálogo con precio de venta y coste, y copia de seguridad. **Hecho.**
3. Género del día: kilos, precio y coste con los que empieza cada producto. **Hecho.**
4. Cambios de precio: a mitad del día, pesando lo que queda en el mostrador. **Hecho.**
5. Cierre guiado a ciegas: lo que sobra producto a producto, retiradas y mermas, gastos con concepto y caja (con recuento por billetes). **Hecho.**
6. Cuadre: sale al terminar el cierre, con el detalle por producto, la caja y la ganancia. **Hecho.**
7. Congelado: stock de la tienda, lo que llega, recuento en cada cierre y lista de reposición por WhatsApp. **Hecho.**
8. Resumen: semana y mes, día a día y producto a producto, con ganancia y descarga para Excel. **Hecho.**
9. Apuntar el género sin teclear: dictarlo o pegarlo de un WhatsApp (con revisión antes de guardar), copiarlo de otro día y ajustar con − y +. Sustituye a la plantilla con foto, que leía mal la letra a mano. **Hecho.**
10. Nube y PIN (por decidir): datos compartidos entre aparatos y cada persona con su PIN.

## Cómo está hecha

Sin instalaciones ni compilación: HTML, CSS y JavaScript.

- `index.html`, `css/estilos.css`, `js/app.js`, `js/ui.js`, `js/vistas/`: la pantalla.
- `js/datos/almacen.js`: dónde se guardan los datos. Es el único archivo que habría que cambiar para pasar a la nube.
- `js/nucleo/`: los cálculos, separados de la pantalla para poder probarlos.
  - `numeros.js`: el dinero se guarda en céntimos enteros y las cantidades en milésimas enteras, para que las cuentas sean exactas.
  - `cuadre.js`: lo vendido por producto, lo cobrado en caja y la comparación.
  - `dia.js`: el género de cada día (precio propuesto, avisos, resumen y cambios de precio) y `fechas.js` (con el horario).
  - `congelado.js`: stock del congelado (de partida, lo que llega, lo que queda) y reposición.
  - `resumen.js`: la semana y el mes (solo días cerrados) y la exportación para Excel.
  - `dictado.js`: lee el género dictado o pegado («merluza diez kilos, dorada seis y medio a nueve noventa»).
  - `cierre.js`: el cierre a ciegas (lo que sobra, retiradas y mermas, gastos, caja, terminar y reabrir).
  - `productos.js`: reglas del catálogo (nombres sin repetir, ganancia por kilo, archivar).
  - `copia.js`: comprobación de una copia de seguridad antes de restaurarla.
- `pruebas/`: pruebas automáticas de los cálculos.
- `sw.js`, `manifest.webmanifest`: app instalable y usable sin conexión.

## Cálculos

- Género: al apuntar los kilos de un producto, su precio y su coste quedan fijados para ese día. Se proponen los del último día y, si no hay, los habituales del catálogo.
- Venta posible: todo el género al precio del día, menos la merma de limpieza. Si el precio cambia durante el día, lo que había antes del cambio cuenta al precio de antes y lo que quedaba, al nuevo. La rebaja de un día no pasa al siguiente. La ganancia posible solo se da si se conoce el precio y el coste de todo.
- Producto: `inicio − sobra − retiradas y mermas = vendido`, menos el % de merma de limpieza si lo tiene. Con cambios de precio, cada tramo se valora a su precio.
- Retiradas y mermas con cambios de precio: cada una resta del tramo de precio en que salió, según su **hora** y, si coincide en el mismo minuto que el cambio, su **orden** (1, 2, 3…; sin orden cuenta como 1). Si no se sabe si fue antes o después (sin hora, o mismo minuto y mismo orden), no se da el cuadre de ese producto y no se puede terminar el cierre: la app no se inventa el orden. Sin cambios de precio ese día, la hora no hace falta. Ejemplo: 5 kg de boquerón a 8 €, rebaja a 6 € pesando 3 kg, 1 kg trasladado y 1 kg que sobra: 20 € si el traslado fue antes de la rebaja y 22 € si fue después.
- Días cerrados con versiones anteriores (antes de la 0.9.2): se calcularon con todas las retiradas y mermas después del último cambio de precio. **Se conservan tal como se firmaron**, sin recalcular, y el cuadre avisa de que se hicieron con la regla anterior.
- Merma de limpieza: mientras el día está abierto se usa la del producto; al terminar el cierre queda fijada en ese día, y cambiarla después no mueve los días cerrados.
- Un producto **sin contar** no es lo mismo que uno del que **no sobra nada**: mientras quede algo sin contar no hay cuadre.
- Cierre a ciegas: mientras se cierra no se ve con cuánto se empezó ni lo que debería haber en caja. Para terminarlo hace falta lo que sobra de todo y la caja completa (fondo, efectivo, tarjeta y Bizum; 0 vale, vacío no). Terminado, el día queda bloqueado hasta que se reabra.
- Al terminar el cierre se fija en el día todo lo que venía de fuera (precio y coste del género aunque vinieran del catálogo o del día anterior, merma, precio, coste y stock del congelado) y se guarda la **firma** del cuadre (debería haber, cobrado, diferencia y ganancia). Cambiar el catálogo o corregir un día anterior ya no mueve un día cerrado; si algo lo moviera, el cuadre lo avisa. Los días cerrados con versiones anteriores se fijan al abrir la app con lo que se veía en ese momento. Un día cerrado no se puede borrar sin reabrirlo, y un producto con días apuntados no puede pasar de congelado a otro tipo ni al revés (hay que crear otro y archivar el antiguo).
- Copias de seguridad: antes de restaurar se avisa de los días que se perderían, y lo que había se guarda en el aparato (las 5 últimas veces) para poder **deshacer la restauración**. Si no cabe esa copia, no se restaura. Las copias con fechas o cifras dañadas se rechazan sin tocar nada; las antiguas se siguen aceptando. Si la app está abierta en dos ventanas y una cambia los datos, la otra deja de guardar y pide recargar.
- Congelado: `lo que había + lo que llega − lo que queda − retiradas y mermas = vendido`. El stock pasa solo de un día a otro; la primera vez se apunta lo que hay. Reposición: lo que falta para el stock ideal de cada producto.
- Congelado sin recuento: el congelado se cuenta cada día. Un día con congelado que no se ha contado queda **pendiente de recuento** (no aparece como cerrado). El día siguiente se puede abrir y apuntar con normalidad, pero no puede cerrar ni cuadrar ese congelado hasta que se cuente el día pendiente: sus ventas nunca se pasan al día siguiente ni se reparten. Un 0 escrito o «No se ha vendido nada» sí son recuento. Un día sin género fresco pero con actividad de congelado (llegada, recuento o retirada) se cierra igual, con el recuento y la caja; un día vacío no.
- Importes en euros: valen «1250», «1250,50», «1.250,50», «12.50» y «12,50». Con un solo separador y tres cifras detrás («1.250», «1,250») la app no adivina: avisa de importe ambiguo, no lo guarda y no deja terminar el cierre. Más de dos decimales se rechaza (no se redondea). Los kilos no cambian: «1,250» kg = 1,25 kg.
- Caja: `efectivo contado − fondo + gastos y retiradas de dinero + tarjeta + Bizum = cobrado`.
- La caja cuadra si la diferencia está dentro del margen (3 € o el 1 % de lo vendido, lo que sea mayor). La diferencia exacta se enseña siempre.
- El cuadre solo se ve con el cierre terminado, y solo si todo lo vendido tiene precio.
- Ganancia: ventas menos el coste de lo vendido; aparte se resta lo que costó lo tirado (mermas). Las retiradas no son pérdida y los gastos de caja no se restan.

- **Habituales de Doña Mencía**: en Día → Género, toca uno de los 29 productos sugeridos para reutilizar su ficha o crearla sin importar precios ni costes. No entra en el día hasta apuntar la cantidad. No se editan fichas existentes ni días cerrados.

## Pruebas

```bash
npm test
```
