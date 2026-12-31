// Novedades: portada con capas, notas alternadas, índice lateral y recuerdos del Libro de Oro.
(async () => {
  const { cargar, calmo } = Sitio, { esc, ruta, nota } = Plantillas;
  const caja = document.getElementById("novedades-container"), indice = document.getElementById("indice");
  const POR_TANDA = 6;
  let lista = [], visibles = POR_TANDA;

  // ---------- Portada: el título baja más lento que el campamento y queda detrás de los árboles ----------
  const titulo = document.querySelector(".amanecer-titulo");
  let pendiente = false;
  const mover = () => {
    pendiente = false;
    marcar();
    if (!calmo.matches && scrollY < innerHeight * 1.3) titulo.style.transform = `translateY(${scrollY * .5}px)`;
  };
  addEventListener("scroll", () => { if (!pendiente) { pendiente = true; requestAnimationFrame(mover); } }, { passive: true });

  // ---------- Índice lateral ----------
  let marcar = () => {};
  function armarIndice(notas) {
    const corta = d => new Date(d + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "");
    const puntos = [["inicio", "Inicio"], ...notas.slice(0, 5).map(n => [n.id, corta(n.date)])];
    indice.innerHTML = puntos.map(([id, t]) => `<a href="#${esc(id)}">${esc(t)}</a>`).join("") + "<i></i>";
    indice.hidden = false;
    marcar = () => {
      const alturas = puntos.map(([id]) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity);
      const i = Math.max(0, alturas.findLastIndex(y => y < innerHeight * .55)), rec = document.getElementById("recuerdos");
      indice.querySelectorAll("a").forEach((a, k) => k === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
      indice.style.setProperty("--i", i);
      indice.classList.toggle("fin", !rec.hidden && rec.getBoundingClientRect().top < innerHeight * .7);
    };
    marcar();
  }

  // ---------- Notas ----------
  function dibujar() {
    const notas = lista.slice(0, visibles);
    caja.innerHTML = notas.map(n => nota(n)).join("") + (lista.length > visibles ? `<p class="mas"><button type="button">Ver notas anteriores</button></p>` : "");
    caja.querySelector(".mas button")?.addEventListener("click", () => {
      const desde = visibles; visibles += POR_TANDA; dibujar();
      document.getElementById(lista[desde].id).scrollIntoView();
    });
    // Cada foto manda su propia proporción, para no cortar banderas ni escudos
    caja.querySelectorAll("figure img").forEach(i => {
      const ver = () => { i.parentNode.style.aspectRatio = Math.min(1.6, Math.max(.78, i.naturalWidth / i.naturalHeight)); };
      i.complete && i.naturalWidth ? ver() : i.addEventListener("load", ver);
    });
    armarIndice(notas);
  }
  async function pintar() {
    try {
      lista = (await cargar("novedades")).filter(n => n.published !== false).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    } catch (e) {
      caja.innerHTML = `<p class="aviso">No pudimos cargar las novedades. Revisá la conexión y <button type="button">probá de nuevo</button>.</p>`;
      caja.querySelector("button").onclick = pintar;
      return;
    }
    if (!lista.length) {
      caja.innerHTML = `<p class="aviso">Todavía no hay novedades publicadas. Mientras tanto, <a href="/libro-de-oro">recorré el Libro de Oro</a>.</p>`;
      return;
    }
    // Enlace directo a una nota: /#nov-123 la abre y la muestra
    const pedida = decodeURIComponent(location.hash.slice(1)), puesto = lista.findIndex(n => n.id === pedida);
    if (puesto >= visibles) visibles = puesto + 1;
    dibujar();
    if (puesto >= 0) {
      const a = document.getElementById(pedida);
      a.querySelector("details")?.setAttribute("open", "");
      a.scrollIntoView({ behavior: "instant" });
    }
  }

  // Fotos apaisadas que se ven bien en grande; sólo se usan si siguen en el Libro de Oro
  const elegidas = ["2016_34", "2009_2", "2010_3", "2017_22", "2015_8", "2016_35"];
  async function recuerdos() {
    try {
      const historia = await cargar("history");
      const tira = elegidas.map(id => {
        const a = historia.find(h => (h.images || []).some(i => i.includes(`/${id}.`)));
        return a && `<a data-recuerdo href="/libro-de-oro#${a.year}"><img src="${esc(ruta(a.images.find(i => i.includes(`/${id}.`))))}" alt="" loading="lazy"><b>${a.year}</b><span>${esc(a.title || "Memorias de " + a.year)}</span></a>`;
      }).filter(Boolean);
      if (!tira.length) return;
      document.getElementById("recuerdos").hidden = false;
      const fila = document.getElementById("tira"), pasar = document.getElementById("pasar"), botones = pasar.querySelectorAll("button");
      fila.innerHTML = tira.join("");
      const limites = () => {
        const resto = fila.scrollWidth - fila.clientWidth;
        pasar.hidden = resto < 4;
        botones[0].disabled = fila.scrollLeft < 4;
        botones[1].disabled = fila.scrollLeft > resto - 4;
      };
      pasar.addEventListener("click", e => {
        const b = e.target.closest("button");
        if (b) fila.scrollBy({ left: b.dataset.mover * fila.clientWidth, behavior: calmo.matches ? "auto" : "smooth" });
      });
      fila.addEventListener("scroll", limites, { passive: true });
      addEventListener("resize", limites);
      limites();
    } catch (e) { console.warn(e.message); }
  }

  pintar();
  recuerdos();
})();
