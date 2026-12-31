// Editor de texto con formato y administrador de fotos del panel.
window.Editor = (() => {
  const { esc, ruta, parrafos, plano } = Plantillas;
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const icono = {
    lista: svg("M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"),
    numeros: svg("M10 6h10M10 12h10M10 18h10M4 4.5l1.5-1V9M3.5 14.5c1-1.5 3-.5 2 1L3.5 18.5h3"),
    cita: svg("M9 7c-3 1-4 3-4 6v4h5v-5H7M19 7c-3 1-4 3-4 6v4h5v-5h-3"),
    enlace: svg("M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1"),
    foto: svg("M4 6h16v13H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01"),
    deshacer: svg("M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3")
  };

  // ---------- Limpieza: sólo queda el formato que el sitio sabe mostrar ----------
  const PERMITIDAS = { P: [], H3: [], STRONG: [], EM: [], UL: [], OL: [], LI: [], BLOCKQUOTE: [], BR: [], A: ["href"], IMG: ["src", "alt"] };
  const CAMBIAR = { B: "STRONG", I: "EM", H1: "H3", H2: "H3", H4: "H3", H5: "H3", H6: "H3", DIV: "P" };
  const BLOQUES = /^(P|H3|UL|OL|BLOCKQUOTE|LI)$/;
  const segura = (n, v) => n === "src" ? /^(https?:|\/|img\/)/i.test(v) : /^(https?:|mailto:|tel:|\/|#)/i.test(v);

  function limpiar(html) {
    const doc = new DOMParser().parseFromString(html || "", "text/html");
    doc.querySelectorAll("script,style,meta,link,title,iframe,object,svg").forEach(n => n.remove());
    const pasar = nodo => {
      for (const n of [...nodo.childNodes]) {
        if (n.nodeType === 3) continue;
        if (n.nodeType !== 1) { n.remove(); continue; }
        pasar(n);
        const estilo = n.getAttribute("style") || "";
        let nombre = CAMBIAR[n.tagName] || n.tagName;
        // Word y Google Docs marcan la negrita con estilos en lugar de etiquetas
        if (nombre === "SPAN" && /font-weight:\s*(bold|[6-9]00)/i.test(estilo)) nombre = "STRONG";
        else if (nombre === "SPAN" && /font-style:\s*italic/i.test(estilo)) nombre = "EM";
        if (nombre === "STRONG" && /font-weight:\s*(normal|400)/i.test(estilo)) nombre = "SPAN";
        // Un bloque que contiene otros bloques sobra (div dentro de div)
        const envuelve = (nombre === "P" || nombre === "H3") && [...n.children].some(h => BLOQUES.test(h.tagName));
        if (!PERMITIDAS[nombre] || envuelve) { n.replaceWith(...n.childNodes); continue; }
        const limpio = doc.createElement(nombre);
        for (const a of PERMITIDAS[nombre]) {
          const v = n.getAttribute(a);
          if (v && (a === "alt" || segura(a, v))) limpio.setAttribute(a, v);
        }
        if (nombre === "IMG" && !limpio.getAttribute("src")) { n.remove(); continue; }
        if (nombre === "A" && !limpio.getAttribute("href")) { n.replaceWith(...n.childNodes); continue; }
        limpio.append(...n.childNodes);
        n.replaceWith(limpio);
      }
    };
    pasar(doc.body);
    // Texto suelto al nivel de los bloques: a párrafos
    let suelto = null;
    for (const n of [...doc.body.childNodes]) {
      if (n.nodeType === 1 && BLOQUES.test(n.tagName)) { suelto = null; continue; }
      if (n.nodeType === 3 && !n.data.trim() && !suelto) { n.remove(); continue; }
      if (!suelto) { suelto = doc.createElement("p"); n.before(suelto); }
      suelto.append(n);
    }
    doc.body.querySelectorAll("p,h3,li,blockquote,strong,em").forEach(n => { if (!n.textContent.trim() && !n.querySelector("img")) n.remove(); });
    doc.body.querySelectorAll("img").forEach(i => i.setAttribute("src", ruta(i.getAttribute("src"))));
    return doc.body.innerHTML.replace(/&nbsp;/g, " ").trim();
  }

  // ---------- Editor ----------
  function crear(caja, { html, ayuda, alCambiar, subirFoto }) {
    caja.innerHTML = `<div class="herramientas" role="toolbar" aria-label="Formato del texto">
        <button type="button" data-orden="bold" title="Negrita (Ctrl+B)"><b>Negrita</b></button>
        <button type="button" data-orden="italic" title="Cursiva (Ctrl+I)"><i>Cursiva</i></button>
        <button type="button" data-bloque="h3">Subtítulo</button>
        <span></span>
        <button type="button" data-orden="insertUnorderedList" aria-label="Lista" title="Lista">${icono.lista}</button>
        <button type="button" data-orden="insertOrderedList" aria-label="Lista numerada" title="Lista numerada">${icono.numeros}</button>
        <button type="button" data-bloque="blockquote" aria-label="Cita" title="Cita">${icono.cita}</button>
        <button type="button" data-enlace aria-label="Enlace" title="Enlace">${icono.enlace}</button>
        <button type="button" data-insertar aria-label="Foto en el texto" title="Foto en el texto">${icono.foto}</button>
        <span></span>
        <button type="button" data-orden="undo" aria-label="Deshacer" title="Deshacer (Ctrl+Z)">${icono.deshacer}</button>
        <div class="poner-enlace" hidden><input type="text" inputmode="url" placeholder="https://…" aria-label="Dirección del enlace"><button type="button" data-poner>Poner enlace</button><button type="button" data-quitar>Quitar</button></div>
      </div>
      <div class="hoja" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(ayuda)}" data-ayuda="${esc(ayuda)}" spellcheck="true" lang="es"></div>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>`;
    const hoja = caja.querySelector(".hoja"), barra = caja.querySelector(".herramientas");
    const formEnlace = caja.querySelector(".poner-enlace"), archivo = caja.querySelector("input[type=file]");
    hoja.innerHTML = limpiar(parrafos(html)) || "<p><br></p>";
    document.execCommand("defaultParagraphSeparator", false, "p");

    let rango = null;
    const recordar = () => { const s = getSelection(); if (s.rangeCount && hoja.contains(s.anchorNode)) rango = s.getRangeAt(0).cloneRange(); };
    const volver = () => {
      // Si el cursor ya está en el texto, vale ese: el recordado puede haber quedado viejo
      if (document.activeElement === hoja && hoja.contains(getSelection().anchorNode)) return;
      hoja.focus(); if (rango) { const s = getSelection(); s.removeAllRanges(); s.addRange(rango); } };
    const vacia = () => hoja.classList.toggle("vacia", !hoja.textContent.trim() && !hoja.querySelector("img,li"));
    const cambio = () => {
      // Siempre se escribe dentro de un párrafo, también después de borrar todo
      if (!hoja.firstElementChild) { hoja.innerHTML = "<p><br></p>"; getSelection().collapse(hoja.firstChild, 0); }
      vacia(); alCambiar();
    };
    const bloqueActual = () => { let n = getSelection().anchorNode; while (n && n !== hoja && !/^(H3|BLOCKQUOTE)$/.test(n.nodeName)) n = n.parentNode; return n && n !== hoja ? n.nodeName.toLowerCase() : "p"; };
    const marcar = () => {
      if (!hoja.contains(getSelection().anchorNode)) return;
      recordar();
      barra.querySelectorAll("[data-orden]:not([data-orden=undo])").forEach(b => b.setAttribute("aria-pressed", document.queryCommandState(b.dataset.orden)));
      const actual = bloqueActual();
      barra.querySelectorAll("[data-bloque]").forEach(b => b.setAttribute("aria-pressed", b.dataset.bloque === actual));
    };
    document.addEventListener("selectionchange", marcar);

    // Que el botón no le saque la selección al texto
    barra.addEventListener("mousedown", e => { if (e.target.closest("button") && !e.target.closest(".poner-enlace")) e.preventDefault(); });
    barra.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b || b.closest(".poner-enlace")) return;
      if (b.dataset.orden) {
        volver();
        // Una lista no va adentro de un subtítulo
        if (/List$/.test(b.dataset.orden) && bloqueActual() === "h3") document.execCommand("formatBlock", false, "p");
        document.execCommand(b.dataset.orden);
      }
      if (b.dataset.bloque) {
        volver();
        // Un subtítulo o una cita no van adentro de una lista
        for (const l of ["insertUnorderedList", "insertOrderedList"]) if (document.queryCommandState(l)) document.execCommand(l);
        const actual = bloqueActual();
        if (actual === "blockquote") document.execCommand("outdent");
        document.execCommand("formatBlock", false, actual === b.dataset.bloque ? "p" : b.dataset.bloque);
      }
      if ("enlace" in b.dataset) {
        recordar();
        formEnlace.hidden = !formEnlace.hidden;
        const a = rango?.startContainer.parentElement?.closest("a");
        formEnlace.querySelector("input").value = a?.getAttribute("href") || "";
        if (!formEnlace.hidden) formEnlace.querySelector("input").focus();
      }
      if ("insertar" in b.dataset) { recordar(); archivo.click(); }
      marcar(); cambio();
    });
    const cerrarEnlace = () => { formEnlace.hidden = true; volver(); };
    const ponerEnlace = () => {
      let url = formEnlace.querySelector("input").value.trim();
      cerrarEnlace();
      if (!url) return;
      if (/^[^\s@/]+@[^\s@]+\.\w+$/.test(url)) url = "mailto:" + url;
      else if (!/^(https?:|mailto:|tel:|\/|#)/i.test(url)) url = "https://" + url;
      if (rango?.collapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(url.replace(/^(https?:\/\/|mailto:)/, ""))}</a>`);
      else document.execCommand("createLink", false, url);
      cambio();
    };
    formEnlace.querySelector("[data-poner]").onclick = ponerEnlace;
    formEnlace.querySelector("[data-quitar]").onclick = () => {
      cerrarEnlace();
      const a = rango?.startContainer.parentElement?.closest("a");
      if (a) { const s = getSelection(); s.selectAllChildren(a); document.execCommand("unlink"); cambio(); }
    };
    formEnlace.addEventListener("keydown", e => {
      if (e.key === "Escape") cerrarEnlace();
      if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); ponerEnlace(); }
    });

    archivo.addEventListener("change", async () => {
      const f = archivo.files[0]; archivo.value = "";
      if (!f) return;
      const src = await subirFoto(f);
      if (!src) return;
      volver();
      document.execCommand("insertHTML", false, `<p><img src="${esc(ruta(src))}" alt=""></p><p><br></p>`);
      cambio();
    });
    hoja.addEventListener("paste", e => {
      e.preventDefault();
      const d = e.clipboardData, rico = d.getData("text/html");
      const limpio = rico ? limpiar(rico) : d.getData("text/plain").split(/\n+/).filter(l => l.trim()).map(l => `<p>${esc(l)}</p>`).join("");
      // Un solo párrafo se pega dentro del renglón, sin cortarlo
      const uno = limpio.match(/^<p>((?:(?!<p>)[\s\S])*)<\/p>$/);
      document.execCommand("insertHTML", false, uno ? uno[1] : limpio);
    });
    hoja.addEventListener("drop", e => { if (e.dataTransfer.files.length) e.preventDefault(); });
    hoja.addEventListener("input", cambio);
    vacia();
    return { html: () => limpiar(hoja.innerHTML), texto: () => plano(hoja.innerHTML), cerrar: () => document.removeEventListener("selectionchange", marcar) };
  }

  // ---------- Fotos ----------
  // Achica antes de subir: una foto de 5 MB queda en unos 300 KB, y se pierde la ubicación que guarda el celular
  async function achicar(archivo, lado = 1800) {
    if (archivo.type === "image/gif") return archivo;
    let img;
    try { img = await createImageBitmap(archivo); }
    catch (e) { throw new Error(`No se pudo abrir «${archivo.name}». Usá una foto JPG, PNG o WebP.`); }
    const k = Math.min(1, lado / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const a = (tipo, q) => new Promise(r => c.toBlob(r, tipo, q));
    let blob = await a("image/webp", .84);
    if (blob.type !== "image/webp") blob = await a(archivo.type === "image/png" ? "image/png" : "image/jpeg", .86);
    return new File([blob], archivo.name.replace(/\.\w+$/, "") + "." + blob.type.split("/")[1], { type: blob.type });
  }

  function fotos(caja, { lista, portada, max, alCambiar, subirFoto }) {
    let items = [...lista];
    caja.innerHTML = `<ol class="miniaturas"></ol>
      <label class="soltar"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple>${icono.foto}<span><b>Agregar fotos</b>o arrastralas hasta acá</span></label>`;
    const ol = caja.querySelector("ol"), soltar = caja.querySelector(".soltar"), entrada = caja.querySelector("input");
    const pintar = () => {
      ol.innerHTML = items.map((f, i) => `<li><img src="${esc(ruta(f))}" alt="Foto ${i + 1}">
        ${portada && !i ? "<b>Portada</b>" : ""}
        <div>${i ? `<button type="button" data-mover="${i}" aria-label="Mover la foto ${i + 1} hacia adelante" title="Mover hacia adelante">${svg("M15 5l-7 7 7 7")}</button>` : ""}
        ${portada && i ? `<button type="button" data-portada="${i}">Portada</button>` : ""}
        <button type="button" data-sacar="${i}" aria-label="Quitar la foto ${i + 1}" title="Quitar">${svg("M6 6l12 12M18 6L6 18")}</button></div></li>`).join("");
      soltar.hidden = items.length >= max;
    };
    const cambio = () => { pintar(); alCambiar(); };
    ol.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const { mover, portada: p, sacar } = b.dataset;
      if (mover) items.splice(mover - 1, 0, ...items.splice(mover, 1));
      if (p) items.unshift(...items.splice(p, 1));
      if (sacar) items.splice(sacar, 1);
      cambio();
    });
    async function agregar(archivos) {
      const entran = [...archivos].slice(0, max - items.length);
      soltar.classList.add("subiendo");
      const texto = soltar.querySelector("span"), antes = texto.innerHTML;
      for (const [i, f] of entran.entries()) {
        texto.innerHTML = `<b>Subiendo ${i + 1} de ${entran.length}</b>`;
        const src = await subirFoto(f);
        if (src) { items.push(src); cambio(); }
      }
      texto.innerHTML = antes;
      soltar.classList.remove("subiendo");
    }
    entrada.addEventListener("change", () => { const f = [...entrada.files]; entrada.value = ""; agregar(f); });
    for (const [ev, si] of [["dragover", true], ["dragleave", false], ["drop", false]]) soltar.addEventListener(ev, e => { e.preventDefault(); soltar.classList.toggle("encima", si); });
    soltar.addEventListener("drop", e => agregar(e.dataTransfer.files));
    pintar();
    return { lista: () => [...items] };
  }

  return { crear, fotos, achicar, limpiar };
})();
