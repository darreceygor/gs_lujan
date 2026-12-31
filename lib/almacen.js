// Dónde viven las novedades, la historia y las fotos.
//  - Modo "disco": en la computadora, los archivos del proyecto. No sale nada a internet.
//  - Modo "github": en Vercel el disco se borra, así que se lee y se guarda en el repositorio.
const fs = require('fs');
const path = require('path');

const FRESCO_MS = 30 * 1000;

module.exports = ({ archivos, fotos, modo, token, repo, rama = 'main', api = 'https://api.github.com' }) => {
  const enGitHub = modo === 'github';
  const memoria = new Map();
  let turno = Promise.resolve();

  async function github(ruta, opciones = {}) {
    const consulta = opciones.method ? '' : `?ref=${encodeURIComponent(rama)}`;
    const res = await fetch(`${api}/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}${consulta}`, {
      ...opciones,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'gs-lujan-server',
        ...opciones.headers
      }
    });
    if (!res.ok) {
      const error = new Error(`GitHub respondió ${res.status} en ${ruta}`);
      error.estado = res.status;
      throw error;
    }
    return res;
  }
  const subir = (ruta, contenido, mensaje, sha) => github(ruta, {
    method: 'PUT',
    body: JSON.stringify({ message: `${mensaje} [skip ci]`, content: contenido.toString('base64'), branch: rama, ...(sha && { sha }) })
  });

  const rutaDe = nombre => archivos[nombre];
  const deDisco = nombre => JSON.parse(fs.readFileSync(rutaDe(nombre), 'utf8'));

  async function traer(nombre) {
    if (!enGitHub) return { datos: deDisco(nombre) };
    const archivo = await (await github(`json/${nombre}.json`)).json();
    const datos = JSON.parse(Buffer.from(archivo.content, 'base64').toString('utf8'));
    memoria.set(nombre, { datos, hora: Date.now() });
    return { datos, sha: archivo.sha };
  }

  // Lectura pública: si GitHub no responde se usa lo último conocido o lo que vino con el despliegue
  async function leer(nombre) {
    const previo = memoria.get(nombre);
    if (enGitHub && previo && Date.now() - previo.hora < FRESCO_MS) return structuredClone(previo.datos);
    try {
      return structuredClone((await traer(nombre)).datos);
    } catch (e) {
      if (!enGitHub) throw e;
      console.error('[almacen]', e.message);
      return previo ? structuredClone(previo.datos) : deDisco(nombre);
    }
  }

  // Cambios de a uno, siempre sobre la última versión. Si otro dirigente guardó en el medio, se reintenta.
  function modificar(nombre, cambio, mensaje) {
    const tarea = async () => {
      for (let intento = 1; ; intento++) {
        const { datos, sha } = await traer(nombre);
        const { datos: nuevos, resultado } = cambio(datos);
        const texto = Buffer.from(JSON.stringify(nuevos, null, 2), 'utf8');
        if (!enGitHub) {
          // Se escribe aparte y se renombra: un corte de luz no deja el archivo a medias
          fs.writeFileSync(rutaDe(nombre) + '.tmp', texto);
          fs.renameSync(rutaDe(nombre) + '.tmp', rutaDe(nombre));
          return resultado;
        }
        try {
          await subir(`json/${nombre}.json`, texto, mensaje, sha);
          memoria.set(nombre, { datos: nuevos, hora: Date.now() });
          return resultado;
        } catch (e) {
          if (intento < 3 && (e.estado === 409 || e.estado === 422)) continue;
          throw e;
        }
      }
    };
    const propia = turno.then(tarea);
    turno = propia.catch(() => {});
    return propia;
  }

  function guardarFoto(nombre, contenido) {
    const tarea = async () => {
      if (enGitHub) await subir(`img/${nombre}`, contenido, `Foto ${nombre}`);
      else fs.writeFileSync(path.join(fotos, nombre), contenido, { flag: 'wx' });
      return `img/${nombre}`;
    };
    const propia = turno.then(tarea);
    turno = propia.catch(() => {});
    return propia;
  }

  // Fotos subidas después del último despliegue: todavía no están entre los archivos publicados
  async function leerFoto(nombre) {
    if (!enGitHub) return null;
    const res = await github(`img/${nombre}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
    return Buffer.from(await res.arrayBuffer());
  }

  return { modo, leer, modificar, guardarFoto, leerFoto };
};
