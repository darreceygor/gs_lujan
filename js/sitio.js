// Piezas compartidas por Novedades y Libro de Oro: carga de datos, íconos y visor de fotos.
window.Sitio = (() => {
  const calmo = matchMedia("(prefers-reduced-motion: reduce)");
  const trazo = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const icono = {
    ant: trazo("M15 5l-7 7 7 7"),
    sig: trazo("M9 5l7 7-7 7"),
    cerrar: trazo("M6 6l12 12M18 6L6 18")
  };
  // Pide los datos a la API y, si no responde, usa el JSON publicado
  async function cargar(nombre) {
    for (const url of [`/api/${nombre}`, `/json/${nombre}.json`]) {
      try {
        const r = await fetch(url);
        const datos = r.ok && await r.json();
        if (Array.isArray(datos) && datos.length) return datos;
        if (Array.isArray(datos) && url.endsWith(".json")) return datos;
      } catch (e) { console.warn("No respondió", url, e.message); }
    }
    throw new Error(`No se pudo cargar ${nombre}`);
  }

  // Visor: recorre las fotos del grupo [data-album] que contiene a la elegida
  const visor = document.createElement("dialog");
  visor.className = "visor";
  visor.setAttribute("aria-label", "Foto ampliada");
  visor.innerHTML = `<img alt=""><p aria-live="polite"></p>
    <button type="button" data-paso="-1" aria-label="Foto anterior">${icono.ant}</button>
    <button type="button" data-paso="1" aria-label="Foto siguiente">${icono.sig}</button>
    <button type="button" data-paso="0" aria-label="Cerrar">${icono.cerrar}</button>`;
  document.body.append(visor);
  let album = [], pos = 0;
  const mostrar = () => {
    const img = visor.querySelector("img");
    img.src = album[pos].dataset.foto;
    img.alt = album[pos].querySelector("img")?.alt || "";
    visor.querySelector("p").textContent = `${pos + 1} de ${album.length}`;
    visor.classList.toggle("sola", album.length < 2);
  };
  const paso = n => {
    if (!n) return visor.close();
    pos = (pos + n + album.length) % album.length;
    mostrar();
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-foto]");
    if (b) {
      album = [...b.closest("[data-album]").querySelectorAll("[data-foto]")];
      pos = album.indexOf(b);
      mostrar();
      visor.showModal();
      return;
    }
    const p = e.target.closest("[data-paso]");
    if (p) paso(+p.dataset.paso);
    else if (e.target === visor) visor.close();
  });
  visor.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") paso(-1);
    if (e.key === "ArrowRight") paso(1);
  });
  // Una foto que no existe en el servidor no deja un hueco roto
  document.addEventListener("error", e => {
    if (e.target.tagName === "IMG" && !visor.contains(e.target)) (e.target.closest("[data-foto],[data-recuerdo]") || e.target).remove();
  }, true);

  const anio = document.getElementById("current-year");
  if (anio) anio.textContent = new Date().getFullYear();

  return { calmo, icono, cargar, visor };
})();
