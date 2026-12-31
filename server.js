require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const crypto = require('crypto');
const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const crearAlmacen = require('./lib/almacen');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', process.env.VERCEL ? 1 : false);

// Detección de entorno Vercel / Serverless (disco de solo lectura)
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);

// ==========================================
// ACCESO DE DIRIGENTES
// Usuario y contraseña se definen en el archivo .env (o en las variables de Vercel).
// Sin definir, en la computadora se entra con admin / admin; en internet esa clave no se acepta.
// ==========================================
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin';
const CLAVE_DE_PRUEBA = ADMIN_PASSWORD === 'admin';
const PANEL_BLOQUEADO = IS_SERVERLESS && CLAVE_DE_PRUEBA;

// La firma depende también de la contraseña: conocer JWT_SECRET no alcanza para fabricar
// una sesión, y al cambiar la contraseña se cierran las que estaban abiertas.
const FIRMA = crypto.createHash('sha256')
  .update(JSON.stringify([process.env.JWT_SECRET || '', ADMIN_USER, ADMIN_PASSWORD]))
  .digest('hex');

// En Vercel se guarda en GitHub. En la computadora se guarda en los archivos del proyecto,
// salvo que se pida lo contrario con PUBLICAR_DESDE_LOCAL=si (nunca con la clave de prueba).
const HAY_GITHUB = Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);
const PUBLICA_EN_GITHUB = HAY_GITHUB && !CLAVE_DE_PRUEBA && (IS_SERVERLESS || process.env.PUBLICAR_DESDE_LOCAL === 'si');
const almacen = crearAlmacen({
  // Rutas escritas completas para que Vercel incluya estos archivos en el despliegue
  archivos: {
    novedades: path.join(__dirname, 'json', 'novedades.json'),
    history: path.join(__dirname, 'json', 'history.json')
  },
  fotos: path.join(__dirname, 'img'),
  modo: PUBLICA_EN_GITHUB ? 'github' : 'disco',
  token: process.env.GITHUB_TOKEN,
  repo: process.env.GITHUB_REPO,
  rama: process.env.GITHUB_BRANCH || 'main',
  api: process.env.GITHUB_API_URL || undefined
});

// Las fotos llegan ya achicadas desde el panel. Vercel no acepta envíos de más de 4,5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 20 } });

// El tipo se decide por el contenido y no por el nombre del archivo
function extensionReal(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (/^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'gif';
  return null;
}

// Express 4 no atrapa errores de funciones async: esta envoltura los manda al manejador final
const ruta = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Middlewares
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Devuelve la sesión válida del pedido, o null
function sesionDe(req) {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token || PANEL_BLOQUEADO) return null;
  try {
    return jwt.verify(token, FIRMA, { algorithms: ['HS256'] });
  } catch (e) {
    return null;
  }
}

function requireAuth(req, res, next) {
  req.user = sesionDe(req);
  if (!req.user) return res.status(401).json({ error: 'La sesión venció. Ingresá de nuevo.' });
  next();
}

// ==========================================
// RUTAS DE LA API (ROUTER DUAL /api Y /)
// ==========================================
const apiRouter = express.Router();

// Freno a quien prueba contraseñas: 8 intentos fallidos cada 10 minutos por dirección
const intentos = new Map();
const VENTANA_MS = 10 * 60 * 1000;
const fallosDe = ip => (intentos.get(ip) || []).filter(h => Date.now() - h < VENTANA_MS);

const igual = (a, b) => {
  const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v)).digest());
  return crypto.timingSafeEqual(x, y);
};

const datosDeSesion = usuario => ({
  success: true,
  user: usuario,
  clavePrueba: CLAVE_DE_PRUEBA,
  guardaEn: almacen.modo,
  sinPersistencia: IS_SERVERLESS && !HAY_GITHUB
});

apiRouter.post('/auth/login', (req, res) => {
  if (PANEL_BLOQUEADO) {
    return res.status(503).json({ error: 'Falta definir ADMIN_PASSWORD en las variables del servidor. En internet no se acepta la clave de prueba.' });
  }
  const fallos = fallosDe(req.ip);
  if (fallos.length >= 8) {
    return res.status(429).json({ error: 'Demasiados intentos. Esperá diez minutos y probá de nuevo.' });
  }
  const { username, password } = req.body || {};
  const usuarioOk = igual(String(username || '').trim(), ADMIN_USER);
  const claveOk = igual(password || '', ADMIN_PASSWORD);
  if (!usuarioOk || !claveOk) {
    intentos.set(req.ip, [...fallos, Date.now()]);
    return res.status(401).json({ error: 'El usuario o la contraseña no coinciden.' });
  }
  intentos.delete(req.ip);
  const token = jwt.sign({ username: ADMIN_USER, role: 'admin' }, FIRMA, { expiresIn: '12h' });
  res.json({ ...datosDeSesion(ADMIN_USER), token });
});

// Verificar sesión
apiRouter.get('/auth/verify', requireAuth, (req, res) => {
  res.json(datosDeSesion(req.user.username));
});

// Obtener imágenes para el carrusel de bienvenida desde img/carrousel
apiRouter.get('/carrousel-images', (req, res) => {
  const carrouselDir = path.join(__dirname, 'img', 'carrousel');
  if (fs.existsSync(carrouselDir)) {
    try {
      const files = fs.readdirSync(carrouselDir)
        .filter(f => /\.(jpe?g|png|webp|gif|svg)$/i.test(f))
        .map(f => encodeURI(`img/carrousel/${f}`));
      return res.json(files);
    } catch (e) {
      console.error('Error leyendo fotos del carrousel:', e.message);
    }
  }
  res.json([]);
});

// Helper: id estable para cada actividad (compatibilidad con registros antiguos sin id)
function getActivityId(item) {
  return item && item.id ? String(item.id) : String(item && item.year);
}

// Obtener historia (una lista de actividades; puede haber varias por año)
apiRouter.get('/history', ruta(async (req, res) => {
  const history = (await almacen.leer('history')).map(item => ({ ...item, id: getActivityId(item) }));
  // El sort de JS es estable: conserva el orden de inserción dentro del mismo año
  res.json(history.sort((a, b) => a.year - b.year));
}));

// Guardar nueva actividad o actualizar una existente (por id)
apiRouter.post('/history', requireAuth, ruta(async (req, res) => {
  const { id, year, title, event, description, images, url } = req.body;
  const numYear = parseInt(year, 10);
  if (isNaN(numYear) || numYear < 1900 || numYear > 2100) {
    return res.status(400).json({ error: 'Indicá un año válido.' });
  }

  const item = await almacen.modificar('history', history => {
    const i = id ? history.findIndex(h => getActivityId(h) === String(id)) : -1;
    const guardado = {
      ...(i >= 0 ? history[i] : {}),
      id: id ? String(id) : `act-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      year: numYear,
      title: (title || '').trim(),
      event: (event || '').trim(),
      url: (url || '').trim(),
      images: Array.isArray(images) ? images : [],
      description: (description || '').trim()
    };
    if (i >= 0) history[i] = guardado; else history.push(guardado);
    history.sort((a, b) => a.year - b.year);
    return { datos: history, resultado: guardado };
  }, `Libro de Oro: ${numYear}`);

  res.json({ success: true, message: `Guardado en el Libro de Oro, año ${numYear}.`, item });
}));

// Eliminar una actividad. Si era la última de su año, el año deja de aparecer.
apiRouter.delete('/history/:id', requireAuth, ruta(async (req, res) => {
  const habia = await almacen.modificar('history', history => {
    const quedan = history.filter(h => getActivityId(h) !== req.params.id);
    return { datos: quedan, resultado: quedan.length < history.length };
  }, 'Libro de Oro: actividad eliminada');
  if (!habia) return res.status(404).json({ error: 'Esa actividad ya no existe.' });
  res.json({ success: true, message: 'Actividad eliminada.' });
}));

// ==========================================
// NOVEDADES
// ==========================================

// El público recibe sólo lo publicado; los borradores se ven con la sesión iniciada
const listarNovedades = ruta(async (req, res) => {
  const todas = await almacen.leer('novedades');
  const visibles = sesionDe(req) ? todas : todas.filter(n => n.published !== false);
  res.json(visibles.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
});
apiRouter.get('/novedades', listarNovedades);

apiRouter.post('/novedades', requireAuth, ruta(async (req, res) => {
  const { id, title, date, category, summary, content, image, gallery, published } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'La nota necesita un título.' });
  if (id && !/^[\w-]+$/.test(id)) return res.status(400).json({ error: 'El identificador de la nota no es válido.' });
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'La fecha no es válida.' });

  const item = await almacen.modificar('novedades', novedades => {
    const i = id ? novedades.findIndex(n => n.id === id) : -1;
    const guardada = {
      ...(i >= 0 ? novedades[i] : {}),
      id: id || `nov-${Date.now()}`,
      title: title.trim(),
      date: date || new Date().toISOString().slice(0, 10),
      category: category || 'Institucional',
      summary: (summary || '').trim(),
      content: (content || '').trim(),
      image: (image || '').trim(),
      gallery: Array.isArray(gallery) ? gallery.filter(g => typeof g === 'string' && g.trim()).slice(0, 20) : [],
      published: published !== false,
      updatedAt: new Date().toISOString()
    };
    if (i >= 0) novedades[i] = guardada; else novedades.unshift(guardada);
    return { datos: novedades, resultado: guardada };
  }, `Novedad: ${title.trim().slice(0, 60)}`);

  res.json({ success: true, message: item.published ? 'La nota está publicada.' : 'Borrador guardado.', item });
}));

apiRouter.delete('/novedades/:id', requireAuth, ruta(async (req, res) => {
  const habia = await almacen.modificar('novedades', novedades => {
    const quedan = novedades.filter(n => n.id !== req.params.id);
    return { datos: quedan, resultado: quedan.length < novedades.length };
  }, 'Novedad eliminada');
  if (!habia) return res.status(404).json({ error: 'Esa nota ya no existe.' });
  res.json({ success: true, message: 'Nota eliminada.' });
}));

// ==========================================
// FOTOS
// ==========================================
apiRouter.post('/upload', requireAuth, upload.array('photos', 20), ruta(async (req, res) => {
  const fotos = (req.files || []).map(f => ({ ...f, ext: extensionReal(f.buffer) }));
  if (!fotos.length) return res.status(400).json({ error: 'No llegó ninguna foto.' });
  if (fotos.some(f => !f.ext)) return res.status(400).json({ error: 'Sólo se aceptan fotos JPG, PNG, WebP o GIF.' });

  const prefijo = String(req.body.year || 'foto').replace(/[^a-z0-9]/gi, '') || 'foto';
  const files = [];
  for (const f of fotos) {
    const base = path.parse(Buffer.from(f.originalname, 'latin1').toString('utf8')).name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
    files.push(await almacen.guardarFoto(`${prefijo}_${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}_${base || 'foto'}.${f.ext}`, f.buffer));
  }
  res.json({ success: true, message: files.length === 1 ? 'Foto subida.' : `${files.length} fotos subidas.`, files });
}));

// Fotos recién subidas que todavía no forman parte del despliegue (ver vercel.json)
apiRouter.get('/foto/:nombre', ruta(async (req, res) => {
  const { nombre } = req.params;
  if (!/^[\w.-]+\.(jpe?g|png|webp|gif)$/i.test(nombre)) return res.status(404).end();
  try {
    const foto = await almacen.leerFoto(nombre);
    if (!foto) return res.status(404).end();
    res.type(path.extname(nombre)).set('Cache-Control', 'public, max-age=3600, s-maxage=31536000').send(foto);
  } catch (e) {
    if (e.estado === 404) return res.status(404).end();
    throw e;
  }
}));

// En entorno serverless, asegurar prefijo /api si la función se invoca directamente
app.use((req, res, next) => {
  if (IS_SERVERLESS && !req.url.startsWith('/api') && !req.url.startsWith('/img')) {
    const apiEndpoints = ['/auth', '/novedades', '/history', '/carrousel-images', '/upload'];
    if (apiEndpoints.some(ep => req.url.startsWith(ep))) {
      req.url = '/api' + req.url;
    }
  }
  next();
});

// Endpoint base de la API en /api (evita redirección 301 con trailing slash en Vercel)
app.get('/api', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Grupo Scout #572 Nuestra Señora de Luján API',
    version: '1.0.0'
  });
});

// Montar router para que responda en /api/...
app.use('/api', apiRouter);

// Compatibilidad hacia atrás para carrousel-images si se llama sin /api
app.get('/carrousel-images', (req, res, next) => {
  apiRouter(req, res, next);
});

// ==========================================
// ARCHIVOS ESTÁTICOS Y RUTAS WEB (URLS LIMPIAS)
// ==========================================

// Redirigir URLs que terminan en .html a su versión limpia sin extensión
app.use((req, res, next) => {
  if (req.path.endsWith('.html')) {
    const clean = req.path.slice(0, -5);
    const query = req.url.slice(req.path.length);
    const target = (clean === '/index' || clean === '/novedades') ? '/' : clean;
    return res.redirect(301, (target || '/') + query);
  }
  next();
});

// Servir páginas públicas en URLs limpias
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/index', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/novedades', (req, res) => {
  res.redirect(301, '/');
});

// Servir panel de administración en /admin
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Servir Libro de Oro en /libro-de-oro
app.get('/libro-de-oro', (req, res) => {
  res.sendFile(path.join(__dirname, 'libro-de-oro.html'));
});

// El JSON directo tampoco muestra borradores
app.get('/json/novedades.json', listarNovedades);

// Servir estáticos (con soporte para extensiones .html)
app.use(express.static(__dirname, { extensions: ['html'] }));

// Errores: el detalle queda en el registro y la persona recibe qué pasó y qué hacer
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Esa foto pesa demasiado.' : 'No se pudo recibir la foto.' });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El texto es demasiado largo para guardarlo de una vez.' });
  if (err.status === 400) return res.status(400).json({ error: 'El pedido llegó incompleto.' });
  console.error('[error]', err.message);
  res.status(500).json({ error: 'No se pudo guardar. Tu texto sigue en pantalla: probá de nuevo en un momento.' });
});

// Iniciar servidor local o exportar para serverless (Vercel)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`==============================================`);
    console.log(` Grupo Scout #572 'Nuestra Señora de Luján'`);
    console.log(` Servidor activo en http://localhost:${PORT}`);
    console.log(` Panel de dirigentes: http://localhost:${PORT}/admin`);
    if (CLAVE_DE_PRUEBA) console.log(' Acceso de prueba: admin / admin (se cambia en el archivo .env)');
    console.log(` Los cambios se guardan en: ${almacen.modo === 'github' ? 'GitHub (sitio publicado)' : 'esta computadora'}`);
    console.log(`==============================================`);
  });
}

module.exports = app;
