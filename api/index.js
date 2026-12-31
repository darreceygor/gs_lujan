const app = require('../server');

module.exports = (req, res) => {
  // vercel.json manda acá las fotos recién subidas y el JSON de novedades
  if (req.query && req.query.foto) req.url = `/api/foto/${encodeURIComponent(req.query.foto)}`;
  else if (req.query && req.query.lista === 'novedades') req.url = '/api/novedades';
  // Asegurar que req.url mantenga el prefijo /api si llega a la raíz del serverless
  else if (req.url && !req.url.startsWith('/api')) {
    req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
  }
  return app(req, res);
};
