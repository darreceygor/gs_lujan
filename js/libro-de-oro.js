// Libro de Oro: el reloj de años y el relato.
// Direcciones: /libro-de-oro#2016. Sin año se muestra el origen del grupo.
(async () => {
  const { icono, cargar, calmo, visor } = Sitio, { esc, actividad } = Plantillas;
  const $ = (s, r = document) => r.querySelector(s);
  const ronda = $("#ronda"), lista = $("#ronda-anios"), numero = $("#ronda-num"), relato = $("#relato");
  const estado = $("#search-status");
  const ORIGEN = "origen", origenHtml = relato.innerHTML;

  let historia;
  try { historia = await cargar("history"); }
  catch (e) {
    ronda.closest(".ronda-lado").hidden = true;
    estado.innerHTML = `No pudimos cargar los años del Libro de Oro. <button type="button">Probar de nuevo</button>`;
    $("button", estado).onclick = () => location.reload();
    return;
  }

  // ---------- Datos ----------
  const porAnio = new Map();
  historia.forEach(a => { const y = Number(a.year); porAnio.has(y) ? porAnio.get(y).push(a) : porAnio.set(y, [a]); });
  const claves = [ORIGEN, ...[...porAnio.keys()].sort((a, b) => a - b)];
  const fotosDe = k => k === ORIGEN ? 12 : porAnio.get(k).reduce((n, a) => n + (a.images || []).length, 0);
  const titulo = k => k === ORIGEN ? "Los comienzos de nuestra comunidad scout" : porAnio.get(k).map(a => a.title).find(Boolean) || `Memorias de ${k}`;
  const nombre = k => k === ORIGEN ? "Origen" : String(k);
  const vecina = (k, d) => claves[claves.indexOf(k) + d];

  // ---------- Relato ----------
  const contenido = k => k === ORIGEN ? origenHtml : `<h2>${esc(titulo(k))}</h2>${porAnio.get(k).map((a, i, as) => actividad(a, as.length > 1 && a.title !== titulo(k))).join("")}`;

  // ---------- Ronda ----------
  const paso = 360 / claves.length, fuego = Fogon($("#fogon"));
  let giro = 0, actual = ORIGEN, primera = true;
  lista.innerHTML = claves.map((k, i) => {
    const marca = k === ORIGEN || k % 10 === 0;
    return `<li data-k="${k}"${marca ? ' class="marca"' : ""} style="--a:${i * paso}deg;--p:${k === ORIGEN ? 14 : 8 + Math.min(14, fotosDe(k) / 3)}px"><a href="#${k}" tabindex="-1" draggable="false" aria-label="${esc(nombre(k) + ": " + titulo(k))}"><span>${nombre(k)}</span></a></li>`;
  }).join("");

  const girar = g => { giro = g; ronda.style.setProperty("--g", g + "deg"); };
  const indiceArriba = () => ((Math.round(-giro / paso) % claves.length) + claves.length) % claves.length;
  const rotular = k => { numero.textContent = nombre(k); numero.classList.toggle("palabra", k === ORIGEN); };
  const llevarArriba = i => { const g = -i * paso; girar(g + Math.round((giro - g) / 360) * 360); };

  // Girar arrastrando con el dedo o el mouse
  let agarre = null, movido = 0;
  const angulo = e => { const b = ronda.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI; };
  ronda.addEventListener("pointerdown", e => { agarre = { a: angulo(e), g: giro }; movido = 0; });
  addEventListener("pointermove", e => {
    if (!agarre) return;
    const a = angulo(e), d = ((a - agarre.a + 540) % 360 + 360) % 360 - 180;
    movido += Math.abs(d);
    if (movido < 3) return;
    agarre = { a, g: agarre.g + d };
    ronda.classList.add("suelta");
    girar(agarre.g);
    rotular(claves[indiceArriba()]);
  });
  const soltar = () => {
    if (!agarre) return;
    agarre = null;
    ronda.classList.remove("suelta");
    if (movido < 3) return;
    const i = indiceArriba();
    claves[i] === actual ? llevarArriba(i) : ir(claves[i]);
  };
  addEventListener("pointerup", soltar);
  addEventListener("pointercancel", soltar);
  ronda.addEventListener("click", e => { if (movido >= 3) e.preventDefault(); }, true);

  // ---------- Navegación ----------
  function ir(k) { location.hash = k; }
  function pintarRelato() {
    const sig = vecina(actual, 1), ant = vecina(actual, -1);
    relato.innerHTML = contenido(actual) + (sig !== undefined ? `<a class="seguir" href="#${sig}"><span>Seguir con ${sig}</span><strong>${esc(titulo(sig))}</strong>${icono.sig}</a>` : `<a class="seguir" href="#${ORIGEN}"><span>Volver al principio</span><strong>${esc(titulo(ORIGEN))}</strong>${icono.sig}</a>`);
    for (const [id, k] of [["#anterior", ant], ["#siguiente", sig]]) {
      const b = $(id); b.disabled = k === undefined; $("span", b).textContent = k === undefined ? "" : nombre(k);
    }
  }
  function pintar() {
    const anio = parseInt(location.hash.slice(1), 10), k = porAnio.has(anio) ? anio : ORIGEN;
    const i = claves.indexOf(k), sentido = Math.sign(i - claves.indexOf(actual));
    actual = k;
    document.title = `${k === ORIGEN ? "Libro de Oro" : `${k}: ${titulo(k)}`} | Grupo Scout Nº 572`;
    llevarArriba(i); rotular(k); fuego.avivar(fotosDe(k));
    lista.querySelectorAll("li").forEach((l, n) => {
      const d = Math.min(Math.abs(n - i), claves.length - Math.abs(n - i)), a = l.firstChild;
      l.classList.toggle("cerca", d > 0 && d < 3);
      l.classList.toggle("junto", d === 1);
      a.toggleAttribute("aria-current", !d);
      a.tabIndex = d ? -1 : 0;
    });
    pintarRelato();
    if (primera) { primera = false; return; }
    if (relato.getBoundingClientRect().top < 0) relato.scrollIntoView({ behavior: "instant" });
    if (!calmo.matches) relato.animate([{ opacity: 0, transform: `translateX(${sentido * 36}px)` }, { opacity: 1, transform: "none" }], { duration: 520, easing: "cubic-bezier(.16,1,.3,1)" });
  }
  addEventListener("hashchange", pintar);
  $("#anterior").onclick = () => ir(vecina(actual, -1));
  $("#siguiente").onclick = () => ir(vecina(actual, 1));
  $("#azar").onclick = () => { const otras = claves.filter(k => k !== actual && k !== ORIGEN && fotosDe(k)); ir(otras[Math.floor(Math.random() * otras.length)]); };
  addEventListener("keydown", e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d || visor.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (vecina(actual, d) !== undefined) ir(vecina(actual, d));
  });
  pintar();
})();
