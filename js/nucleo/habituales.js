// Selección de mostrador aprobada para Doña Mencía. No clasifica facturas.
// Son plantillas: no se crean fichas ni se cambia un día hasta que el usuario las usa.
import { normalizar } from './productos.js';

const grupos = {
  fresco: [
    ['Sardina chica (parrocha)', 'Sardina chica', 'Parrocha', 'Parrochas', 'Sardinas chicas'],
    ['Sardina gorda', 'Sardinas gordas'],
    ['Boquerón chico'],
    ['Boquerón mediano'],
    ['Boquerón gordo', 'Boquerón grande', 'Bocarte', 'Boquerón de anchoa'],
    ['Bacaladilla chica', 'Bacaladillas chicas'],
    ['Caballa', 'Caballas'], ['Jurel', 'Jureles'],
    ['Pescada cerrada'], ['Merluza'], ['Pescadilla o pijota', 'Pescadilla', 'Pijota'],
    ['Rosada'], ['Salmón'], ['Salmonete', 'Salmonetes'], ['Dorada', 'Doradas'], ['Lubina', 'Lubinas'], ['Trucha', 'Truchas'],
    ['Anillas de calamar', 'Anillas'], ['Tiras de choco', 'Tiras de sepia'],
    ['Sepia o choco limpio', 'Sepia', 'Choco limpio'], ['Calamar patagónico'], ['Calamar de Marruecos', 'Calamar Marruecos', 'Calamar fino'],
    ['Rejo GD', 'Rejo G', 'Rejón', 'Rejo de potón'],
  ],
  gordo: [['Filete de bacalao gordo', 'Filete bacalao gordo', 'Filete de bacalao'], ['Lomos de bacalao', 'Lomo de bacalao', 'Lomo bacalao']],
  marisco: [['Gamba fresca', 'Gambas frescas'], ['Mejillón', 'Mejillones'], ['Almeja mediana', 'Almejas medianas'], ['Almeja gorda', 'Almejas gordas']],
};

export const HABITUALES = Object.entries(grupos).flatMap(([tipo, opciones]) =>
  opciones.map(([nombre, ...alias]) => ({ nombre, tipo, unidad: 'kg', alias })),
);

export function buscarHabitual(plantilla, catalogo) {
  const nombres = new Set([plantilla.nombre, ...plantilla.alias].map(normalizar));
  const coincidencias = catalogo.filter((p) => nombres.has(normalizar(p.nombre)));
  if (!coincidencias.length) return {};
  const disponibles = coincidencias.filter((p) => !p.archivado && p.tipo !== 'congelado' && p.unidad === plantilla.unidad);
  const exactos = disponibles.filter((p) => normalizar(p.nombre) === normalizar(plantilla.nombre));
  if (exactos.length === 1) return { producto: exactos[0] };
  if (disponibles.length === 1) return { producto: disponibles[0] };
  if (coincidencias.every((p) => p.archivado)) return { error: 'Ya está en Archivados. Recupéralo desde Más → Productos.' };
  return { error: 'Ya hay una ficha parecida o con otra unidad. Revísala en Más → Productos antes de añadirla.' };
}
