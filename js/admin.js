// Panel de dirigentes: ingreso, listas y edición de Novedades y Libro de Oro.
// Direcciones: #novedades, #novedades/nueva, #novedades/<id>, #libro, #libro/nueva, #libro/<id>
(() => {
  const { esc, ruta, fecha, plano, nota, actividad, sinRelato } = Plantillas;
  const $ = (s, r = document) => r.querySelector(s);
  const vista = $("#vista");
  const CATEGORIAS = ["Institucional", "Manada", "Tropa Scout", "Caminantes", "Comunidad Rover", "Campamento", "Comunidad y Familias"];
  let token = localStorage.getItem("gs_lujan_token"), sesion = null;
  const datos = { novedades: null, libro: null };

  // ---------- Avisos ----------
  function avisar(texto, error) {
    const p = document.createElement("p");
    p.textContent = texto;
    if (error) p.className = "mal";
    $("#mensajes").append(p);
    setTimeout(() => p.remove(), error ? 9000 : 4000);
  }
  const confirmar = texto => new Promise(listo => {
    const d = $("#confirmar");
    $("#confirmar-texto").textContent = texto;
    d.returnValue = "no";
    d.addEventListener("close", () => listo(d.returnValue === "si"), { once: true });
    d.showModal();
  });

  // ---------- Servidor ----------
  async function pedir(url, opciones = {}) {
    let res;
    const cuerpo = opciones.body && !(opciones.body instanceof FormData) ? JSON.stringify(opciones.body) : opciones.body;
    try {
      res = await fetch("/api" + url, {
        ...opciones, body: cuerpo, cache: "no-store",
        headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(typeof cuerpo === "string" && { "Content-Type": "application/json" }) }
      });
    } catch (e) { throw new Error("No hay conexión con el servidor. Tu texto sigue en pantalla."); }
    const r = await res.json().catch(() => ({}));
    if (res.status === 401 && sesion) { salir("La sesión venció. Ingresá de nuevo: lo que escribías quedó guardado en este equipo."); }
    if (!res.ok) throw new Error(r.error || `El servidor respondió con un error (${res.status}).`);
    return r;
  }
  const subirFoto = async (archivo, prefijo) => {
    try {
      const f = new FormData();
      f.append("year", prefijo);
      f.append("photos", await Editor.achicar(archivo));
      return (await pedir("/upload", { method: "POST", body: f })).files[0];
    } catch (e) { avisar(e.message, true); return null; }
  };

  // ---------- Sesión ----------
  function entrar(r) {
    sesion = r;
    if (r.token) { token = r.token; localStorage.setItem("gs_lujan_token", token); }
    $("#ingreso").hidden = true; $("#panel").hidden = false;
    const aviso = $("#aviso-modo");
    aviso.textContent = r.sinPersistencia
      ? "Falta conectar GitHub en el servidor: lo que guardes no va a quedar."
      : r.clavePrueba ? "Modo de prueba. Los cambios quedan sólo en esta computadora. La contraseña se cambia en el archivo .env."
      : r.guardaEn === "disco" ? "Estás en esta computadora: los cambios no salen al sitio publicado." : "";
    aviso.hidden = !aviso.textContent;
    navegar();
  }
  function salir(texto) {
    token = null; sesion = null;
    localStorage.removeItem("gs_lujan_token");
    datos.novedades = datos.libro = null;
    cerrarEdicion();
    vista.innerHTML = "";
    $("#panel").hidden = true; $("#ingreso").hidden = false;
    $("#usuario").focus();
    if (texto) avisar(texto);
  }
  $("#salir").onclick = () => salir();
  $("#form-ingreso").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, b = $(".principal", f), error = $("#error-ingreso");
    b.disabled = true; error.textContent = "";
    try {
      const r = await pedir("/auth/login", { method: "POST", body: { username: f.username.value, password: f.password.value } });
      f.reset();
      entrar(r);
    } catch (err) { error.textContent = err.message; f.password.select(); }
    b.disabled = false;
  });

  // ---------- Secciones ----------
  const secciones = {
    novedades: {
      api: "/novedades", titulo: "Novedades", nueva: "Escribir una nota", vacio: "Todavía no hay notas. Escribí la primera.",
      orden: (a, b) => (b.date || "").localeCompare(a.date || ""),
      filtros: { todas: "Todas", publicadas: "Publicadas", borradores: "Borradores" },
      pasa: (n, f) => f === "todas" || (n.published !== false) === (f === "publicadas"),
      foto: n => n.image, titular: n => n.title,
      datos: n => `${n.published === false ? '<b class="borrador">Borrador</b>' : ""}<span>${fecha(n.date)}</span><span>${esc(n.category)}</span>`,
      resumen: n => n.summary || plano(n.content),
      acciones: n => `<button type="button" data-publicar>${n.published === false ? "Publicar" : "Pasar a borrador"}</button>${n.published === false ? "" : "<button type=\"button\" data-enlace>Copiar enlace</button>"}`
    },
    libro: {
      api: "/history", titulo: "Libro de Oro", nueva: "Agregar una actividad", vacio: "Todavía no hay actividades.",
      orden: (a, b) => b.year - a.year,
      filtros: { todas: "Todas", sinrelato: "Sin relato", sinfotos: "Sin fotos" },
      pasa: (a, f) => f === "todas" || (f === "sinrelato" ? sinRelato(a) : !(a.images || []).length),
      foto: a => (a.images || [])[0], titular: a => a.title || `Memorias de ${a.year}`,
      datos: a => `<b class="anio">${a.year}</b>${sinRelato(a) ? '<b class="borrador">Falta el relato</b>' : ""}<span>${(a.images || []).length === 1 ? "1 foto" : `${(a.images || []).length} fotos`}</span>`,
      resumen: a => sinRelato(a) ? "" : plano(a.description),
      acciones: () => ""
    }
  };
  const normal = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const traer = async s => { if (!datos[s]) datos[s] = (await pedir(secciones[s].api)).sort(secciones[s].orden); return datos[s]; };

  // ---------- Lista ----------
  const estadoLista = { novedades: { filtro: "todas", q: "" }, libro: { filtro: "todas", q: "" } };
  function lista(s) {
    const S = secciones[s], E = estadoLista[s];
    vista.className = "lista";
    vista.innerHTML = `<div class="encabezado"><h1>${S.titulo}</h1><a class="principal" href="#${s}/nueva">${S.nueva}</a></div>
      <div class="filtros"><div role="group" aria-label="Filtrar">${Object.entries(S.filtros).map(([k, t]) => `<button type="button" data-filtro="${k}">${t} <span></span></button>`).join("")}</div>
      <input type="search" placeholder="Buscar" aria-label="Buscar en ${S.titulo}" value="${esc(E.q)}"></div><ul class="filas"></ul>`;
    const pintar = () => {
      const q = normal(E.q.trim());
      vista.querySelectorAll("[data-filtro]").forEach(b => {
        b.setAttribute("aria-pressed", b.dataset.filtro === E.filtro);
        $("span", b).textContent = datos[s].filter(n => S.pasa(n, b.dataset.filtro)).length;
      });
      const ver = datos[s].filter(n => S.pasa(n, E.filtro) && (!q || normal([S.titular(n), n.category, n.year, S.resumen(n)].join(" ")).includes(q)));
      $(".filas").innerHTML = ver.map(n => `<li data-id="${esc(n.id)}">
          <a class="mini" href="#${s}/${encodeURIComponent(n.id)}" tabindex="-1" aria-hidden="true">${S.foto(n) ? `<img src="${esc(ruta(S.foto(n)))}" alt="" loading="lazy">` : ""}</a>
          <div><p class="datos">${S.datos(n)}</p><h2><a href="#${s}/${encodeURIComponent(n.id)}">${esc(S.titular(n))}</a></h2><p class="resumen">${esc(S.resumen(n).slice(0, 170))}</p></div>
          <div class="acciones">${S.acciones(n)}<button type="button" data-eliminar>Eliminar</button></div></li>`).join("")
        || `<li class="nada">${datos[s].length ? "Nada coincide con ese filtro." : S.vacio}</li>`;
    };
    $(".filtros").addEventListener("click", e => { const b = e.target.closest("[data-filtro]"); if (b) { E.filtro = b.dataset.filtro; pintar(); } });
    $(".filtros input").addEventListener("input", e => { E.q = e.target.value; pintar(); });
    $(".filas").addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      const n = datos[s].find(x => String(x.id) === b.closest("li").dataset.id);
      if ("enlace" in b.dataset) {
        const url = `${location.origin}/#${n.id}`;
        try { await navigator.clipboard.writeText(url); avisar("Enlace copiado. Ya lo podés pegar en WhatsApp."); }
        catch (err) { avisar(`Copiá este enlace: ${url}`); }
        return;
      }
      b.disabled = true;
      try {
        if ("publicar" in b.dataset) {
          const r = await pedir(S.api, { method: "POST", body: { ...n, published: n.published === false } });
          Object.assign(n, r.item);
          avisar(n.published ? "La nota está publicada." : "La nota pasó a borrador: ya no se ve en el sitio.");
        }
        if ("eliminar" in b.dataset && await confirmar(`¿Eliminar «${S.titular(n)}»?`)) await eliminar(s, n);
      } catch (err) { avisar(err.message, true); }
      b.disabled = false;
      if ($(".filas")) pintar();
    });
    pintar();
  }
  async function eliminar(s, n) {
    const r = await pedir(`${secciones[s].api}/${encodeURIComponent(n.id)}`, { method: "DELETE" });
    datos[s] = datos[s].filter(x => x !== n);
    olvidar(s, n.id);
    avisar(r.message);
  }

  // ---------- Copia de seguridad de lo que se está escribiendo ----------
  const clave = (s, id) => `gs_lujan_borrador:${s}:${id}`;
  const olvidar = (s, id) => localStorage.removeItem(clave(s, id));
  const recordado = (s, id) => { try { return JSON.parse(localStorage.getItem(clave(s, id))); } catch (e) { return null; } };

  // ---------- Edición ----------
  let edicion = null;
  function cerrarEdicion() { edicion?.cerrar(); edicion = null; }

  function editar(s, id) {
    const nueva = id === "nueva", esNota = s === "novedades";
    const original = nueva
      ? esNota ? { title: "", date: hoy(), category: "Institucional", published: false } : { year: new Date().getFullYear(), images: [] }
      : datos[s].find(x => String(x.id) === id);
    if (!original) { avisar("Esa publicación ya no existe.", true); location.hash = s; return; }
    const guardado = recordado(s, id), n = { ...original, ...guardado };
    const publicada = esNota && !nueva && original.published !== false;
    const categorias = CATEGORIAS.includes(n.category) ? CATEGORIAS : [n.category, ...CATEGORIAS];

    vista.className = "edicion";
    vista.innerHTML = `<form id="ficha">
      <div class="mandos"><a href="#${s}">Volver a ${secciones[s].titulo}</a><span class="estado" role="status"></span>
        <button type="button" data-previa>Vista previa</button>
        ${esNota ? `<button type="button" data-guardar="borrador">${publicada ? "Pasar a borrador" : "Guardar borrador"}</button><button class="principal" data-guardar="publicar">${publicada ? "Guardar cambios" : "Publicar"}</button>`
                 : `<button class="principal" data-guardar="publicar">Guardar</button>`}</div>
      ${guardado ? `<p class="recuperado">Recuperamos cambios que no habías guardado. <button type="button" data-descartar>Descartarlos</button></p>` : ""}
      <div class="cuerpo">
        <div class="escrito">
          <textarea name="title" rows="1" placeholder="${esNota ? "Título de la nota" : "Título de la actividad"}" aria-label="Título" maxlength="140">${esc(n.title)}</textarea>
          <div id="texto"></div>
        </div>
        <aside>
          ${esNota ? `<label>Fecha<input type="date" name="date" required value="${esc(n.date)}"></label>
            <label>Categoría<select name="category">${categorias.map(c => `<option${c === n.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
            <label>Bajada<textarea name="summary" rows="3" maxlength="220" placeholder="Una o dos frases que resuman la nota">${esc(n.summary)}</textarea></label>`
          : `<label>Año<input type="number" name="year" required min="1900" max="2100" value="${esc(n.year)}"></label>
            <label>Cuándo fue<input name="event" value="${esc(n.event)}" placeholder="4 y 5 de mayo de 2026"></label>`}
          <fieldset><legend>Fotos</legend><div id="fotos"></div></fieldset>
          ${nueva ? "" : `<button type="button" class="borrar" data-eliminar>Eliminar ${esNota ? "esta nota" : "esta actividad"}</button>`}
        </aside>
      </div></form>`;

    const f = $("#ficha"), estado = $(".estado", f), titulo = f.elements.title;
    const crecer = () => { titulo.style.height = "auto"; titulo.style.height = titulo.scrollHeight + "px"; };
    let reloj, listo = false;
    const cambio = () => {
      if (!listo) return;
      clearTimeout(reloj);
      estado.textContent = "";
      reloj = setTimeout(() => {
        try { localStorage.setItem(clave(s, id), JSON.stringify(leer())); estado.textContent = "Copia guardada en este equipo"; }
        catch (e) { estado.textContent = "Guardá: no queda lugar para la copia automática"; }
      }, 700);
    };
    const subir = a => subirFoto(a, esNota ? "novedad" : f.elements.year.value || "libro");
    const editor = Editor.crear($("#texto"), {
      html: esNota ? n.content : sinRelato({ description: n.description }) ? "" : n.description,
      ayuda: esNota ? "Escribí la nota" : "Contá qué pasó, dónde y quiénes estuvieron", alCambiar: cambio, subirFoto: subir
    });
    const fotos = Editor.fotos($("#fotos"), {
      lista: esNota ? [n.image, ...(n.gallery || [])].filter(Boolean) : n.images || [],
      portada: esNota, max: esNota ? 21 : 100, alCambiar: cambio, subirFoto: subir
    });
    function leer() {
      const e = f.elements, fs = fotos.lista(), title = titulo.value.replace(/\s+/g, " ").trim();
      return esNota
        ? { title, date: e.date.value, category: e.category.value, summary: e.summary.value.trim(), content: editor.html(), image: fs[0] || "", gallery: fs.slice(1) }
        : { title, year: +e.year.value, event: e.event.value.trim(), description: editor.html(), images: fs };
    }
    f.addEventListener("input", e => { if (e.target.name) cambio(); if (e.target === titulo) crecer(); });
    titulo.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $(".hoja").focus(); } });
    crecer(); document.fonts.ready.then(crecer);
    listo = true;
    if (nueva) titulo.focus();

    async function guardar(publicar) {
      const v = leer();
      if (!v.title) { avisar(esNota ? "Falta el título de la nota." : "Falta el título de la actividad.", true); titulo.focus(); return; }
      if (!f.reportValidity()) return;
      clearTimeout(reloj);
      const botones = f.querySelectorAll("[data-guardar]");
      botones.forEach(b => b.disabled = true);
      estado.textContent = "Guardando";
      try {
        const r = await pedir(secciones[s].api, { method: "POST", body: { ...original, ...v, ...(esNota && { published: publicar }) } });
        olvidar(s, id);
        if (nueva) datos[s].push(r.item); else Object.assign(original, r.item);
        datos[s].sort(secciones[s].orden);
        avisar(esNota && !publicar && publicada ? "La nota pasó a borrador: ya no se ve en el sitio." : r.message);
        location.hash = s;
      } catch (e) {
        avisar(e.message, true);
        estado.textContent = "Sin guardar";
        botones.forEach(b => b.disabled = false);
        listo && sesion && cambio();
      }
    }
    f.addEventListener("submit", e => { e.preventDefault(); guardar(true); });
    f.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.guardar === "borrador") guardar(false);
      if ("previa" in b.dataset) previa(s, { ...original, ...leer() });
      if ("descartar" in b.dataset) { clearTimeout(reloj); olvidar(s, id); cerrarEdicion(); editar(s, id); }
      if ("eliminar" in b.dataset && await confirmar(`¿Eliminar «${secciones[s].titular(original)}»?`)) {
        try { clearTimeout(reloj); await eliminar(s, original); location.hash = s; } catch (err) { avisar(err.message, true); }
      }
    });
    edicion = { cerrar() { if (reloj) { clearTimeout(reloj); } editor.cerrar(); } };
  }
  const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  // ---------- Vista previa con los mismos estilos y plantillas del sitio ----------
  function previa(s, n) {
    const d = $("#previa"), fuentes = document.querySelector('link[href*="fonts.googleapis.com/css2"]').href;
    const cuerpo = s === "novedades"
      ? nota({ ...n, title: n.title || "Sin título" }, true)
      : `<article class="relato"><h2>${esc(n.title || `Memorias de ${n.year}`)}</h2>${actividad(n)}</article>`;
    $("iframe", d).srcdoc = `<!DOCTYPE html><html lang="es"><head><base href="${location.origin}/"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="${esc(fuentes)}"><link rel="stylesheet" href="/css/styles.css"></head><body><main class="previa-sitio">${cuerpo}</main></body></html>`;
    d.showModal();
  }
  $("#cerrar-previa").onclick = () => $("#previa").close();
  $(".previa-barra").addEventListener("click", e => {
    const b = e.target.closest("[data-ancho]"); if (!b) return;
    $("#previa iframe").style.width = b.dataset.ancho;
    document.querySelectorAll("[data-ancho]").forEach(x => x.setAttribute("aria-pressed", x === b));
  });

  // ---------- Navegación ----------
  async function navegar() {
    if (!sesion) return;
    const [s, id] = location.hash.slice(1).split("/").map(decodeURIComponent);
    const seccion = secciones[s] ? s : "novedades";
    cerrarEdicion();
    document.querySelectorAll("[data-seccion]").forEach(a => a.toggleAttribute("aria-current", a.dataset.seccion === seccion));
    if (!datos[seccion]) vista.innerHTML = `<p class="nada">Cargando…</p>`;
    try { await traer(seccion); }
    catch (e) {
      if (!sesion) return;
      vista.innerHTML = `<p class="nada">${esc(e.message)} <button type="button">Probar de nuevo</button></p>`;
      $("button", vista).onclick = navegar;
      return;
    }
    id ? editar(seccion, id) : lista(seccion);
    scrollTo(0, 0);
  }
  addEventListener("hashchange", navegar);

  if (token) pedir("/auth/verify").then(entrar).catch(() => salir());
  else salir();
})();
