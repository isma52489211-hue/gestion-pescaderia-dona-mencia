// Importes ambiguos: «1.250» o «1,250» en euros no se adivinan. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aCentimos, aMilesimas, revisarImporte, textoErrorImporte, MENSAJE_AMBIGUO } from '../js/nucleo/numeros.js';

test('importes inequívocos: se guardan con su valor', () => {
  assert.equal(aCentimos('1250'), 125000);
  assert.equal(aCentimos('1250,50'), 125050);
  assert.equal(aCentimos('1.250,50'), 125050);
  assert.equal(aCentimos('12.50'), 1250);
  assert.equal(aCentimos('12,50'), 1250);
  assert.equal(aCentimos('12,5'), 1250);
  assert.equal(aCentimos('0'), 0);
  assert.equal(aCentimos('0,00'), 0);
  assert.equal(aCentimos('1.234.567,89'), 123456789);
  assert.equal(aCentimos(' 15 € '), 1500);
});

test('un solo separador seguido de 3 cifras: ambiguo, no se guarda', () => {
  for (const t of ['1.250', '1,250', '1,255', '0,500', '12,505']) {
    assert.equal(aCentimos(t), null, t);
    assert.equal(revisarImporte(t).error, 'ambiguo', t);
    assert.equal(textoErrorImporte(t), MENSAJE_AMBIGUO);
  }
  assert.equal(MENSAJE_AMBIGUO, 'Importe ambiguo. Si querías poner mil doscientos cincuenta euros, escribe 1250 o 1250,00');
});

test('más de dos decimales o separadores mal puestos: se rechaza, sin redondear ni poner 0', () => {
  for (const t of ['12.5051', '12,5051', '1.250.000', '1,25,0', '1.25,50', 'abc', '-5']) {
    assert.equal(aCentimos(t), null, t);
    assert.equal(revisarImporte(t).error, 'mal', t);
  }
  assert.deepEqual(revisarImporte(''), { valor: null });
});

test('los kilos no cambian: «1,250» sigue siendo 1,25 kg', () => {
  assert.equal(aMilesimas('1,250'), 1250);
  assert.equal(aMilesimas('1.250'), 1250);
});
