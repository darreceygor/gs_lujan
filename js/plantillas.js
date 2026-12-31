// Cómo se ve cada nota y cada actividad. Lo usan el sitio y la vista previa del panel.
window.Plantillas = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const ruta = s => /^(https?:|data:|blob:|\/)/.test(s) ? s : "/" + s;
  const fecha = s => {
    const d = new Date(s + "T12:00");
    return isNaN(d) ? esc(s) : d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
  };
  const foto = (src, alt, etiqueta) =>
    `<button type="button" data-foto="${esc(ruta(src))}" aria-label="${esc(etiqueta)}"><img src="${esc(ruta(src))}" alt="${esc(alt)}" loading="lazy"></button>`;
  // Los textos viejos pueden venir sin formato, con un renglón por párrafo
  const parrafos = t => /<(p|div|ul|ol|h\d|blockquote)\b/i.test(t || "")
    ? t
    : (t || "").split("\n").filter(l => l.trim()).map(l => `<p>${l}</p>`).join("");

  // ---------- Novedades ----------
  const flecha = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>';
  const cuerpo = (n, abierta) => {
    const texto = parrafos(n.content), fotos = (n.gallery || []).filter(Boolean);
    const galeria = fotos.length
      ? `<div class="fotos" data-album>${fotos.map((g, i) => foto(g, `${n.title}, foto ${i + 1}`, `Ampliar foto ${i + 1} de ${fotos.length}`)).join("")}</div>`
      : "";
    return texto ? `<details${abierta ? " open" : ""}><summary><span class="abrir">Leer la nota</span><span class="cerrar">Cerrar la nota</span>${flecha}</summary><div class="texto">${texto}</div>${galeria}</details>` : galeria;
  };
  // El número grande es el día: la fecha hace de índice
  const nota = (n, abierta) => {
    const d = new Date(n.date + "T12:00"), mes = isNaN(d) ? "" : `${d.toLocaleDateString("es-AR", { month: "long" })} ${d.getFullYear()}`;
    return `<article class="nota${n.image ? "" : " sin-foto"}" id="${esc(n.id)}">
      <div class="nota-texto"><time datetime="${esc(n.date)}"><b aria-hidden="true">${isNaN(d) ? "" : String(d.getDate()).padStart(2, "0")}</b><span class="oculto">${fecha(n.date)}</span></time>
        <p class="dato">${esc(n.category || "Institucional")}, ${mes}</p>
        <h2>${esc(n.title)}</h2>${n.summary ? `<p class="bajada">${esc(n.summary)}</p>` : ""}${cuerpo(n, abierta)}</div>
      ${n.image ? `<figure><img src="${esc(ruta(n.image))}" alt="" loading="lazy"></figure>` : ""}</article>`;
  };

  // ---------- Libro de Oro ----------
  const plano = h => new DOMParser().parseFromString((h || "").replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, " $&"), "text/html").body.textContent.replace(/\s+/g, " ").trim();
  const sinRelato = a => /^(texto\s*)*$/i.test(plano(a.description));
  const tira = (a, desde, hasta) => {
    const todas = a.images || [], f = todas.slice(desde, hasta);
    return f.length ? `<div class="fotos n${Math.min(f.length, 5)}${desde ? " resto" : ""}">${f.map((src, i) => foto(src, `${a.title || a.year}, foto ${desde + i + 1}`, `Ampliar foto ${desde + i + 1} de ${todas.length}`)).join("")}</div>` : "";
  };
  const actividad = (a, conTitulo) => `<section class="actividad" data-album>
    ${conTitulo && a.title ? `<h3>${esc(a.title)}</h3>` : ""}
    ${a.event ? `<p class="cuando">${esc(a.event)}</p>` : ""}
    ${tira(a, 0, 5)}
    ${sinRelato(a) ? `<p class="falta">Todavía falta el relato de esta actividad.</p>` : parrafos(a.description)}
    ${(a.images || []).length > 5 ? `<h3>Más fotos</h3>${tira(a, 5)}` : ""}
  </section>`;

  return { esc, ruta, fecha, parrafos, nota, plano, sinRelato, actividad };
})();
