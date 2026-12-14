// Desenho do certificado (A4 paisagem). Usado em certificado.html e na prévia do admin.
window.CERT = (function () {
  const PADRAO = {
    criterio: "frequencia", freq_minima: 75, carga_modo: "fixa", carga_horaria: "",
    fundo_url: "", titulo: "CERTIFICADO", subtitulo: "de participação",
    texto: "Certificamos que {nome} participou do evento **{evento}**, realizado {periodo}, {local}, com carga horária de {carga_horaria} horas.",
    nome_destaque: true, fonte: "sem_serifa", tamanho: 14, cor_texto: "#1c2420", alinhamento: "justify",
    area_x: 12, area_y: 26, area_w: 76, assin_y: 74, cidade_data: "", assinaturas: [],
    mostrar_validacao: true, mostrar_logo: true,
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const urlOk = (u) => /^(https?:)?\/\//i.test(String(u || "")) || /^[\w./-]+$/.test(String(u || ""));
  const num = (v, d) => (v === "" || v === null || v === undefined || isNaN(Number(v))) ? d : Number(v);

  const CSS = `
  @font-face { font-family: "Montserrat"; src: url("fonts/montserrat.woff2") format("woff2"); font-weight: 100 900; font-display: block; }
  @font-face { font-family: "Lora"; src: url("fonts/lora-italic.woff2") format("woff2"); font-style: italic; font-weight: 400 700; font-display: block; }
  .folha { width: 297mm; height: 210mm; background: #fff; position: relative; overflow: hidden; color: #1c2420;
           font-family: "Montserrat", system-ui, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .folha.serifa { font-family: Georgia, "Times New Roman", serif; }
  .folha .c-fundo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .folha .c-faixa { position: absolute; left: 0; right: 0; height: 9mm; background: var(--c-cor); }
  .folha .c-faixa.topo { top: 0; } .folha .c-faixa.base { bottom: 0; height: 4mm; }
  .folha .c-moldura { position: absolute; inset: 14mm; border: .5mm solid var(--c-cor); opacity: .35; border-radius: 2mm; }
  .folha .c-logo { position: absolute; top: 17mm; left: 20mm; max-height: 26mm; max-width: 110mm; }
  .folha .c-area { position: absolute; }
  .folha .c-titulo { margin: 0; font-weight: 800; letter-spacing: .14em; line-height: 1; color: var(--c-cor); font-size: 32pt; }
  .folha .c-sub { display: block; margin: 2mm 0 6mm; font-weight: 600; text-transform: uppercase; letter-spacing: .14em; font-size: 11.5pt; opacity: .85; }
  .folha .c-texto { line-height: 1.6; hyphens: manual; }
  .folha .c-texto b { font-weight: 700; }
  .folha .c-nome { font-weight: 700; }
  .folha .c-nome.destaque { display: block; font-family: "Lora", Georgia, serif; font-style: italic; font-weight: 600; font-size: 2em;
                            line-height: 1.2; color: var(--c-cor); margin: 2mm 0; padding-bottom: 1.5mm; border-bottom: .35mm solid rgba(0,0,0,.18); }
  .folha .c-data { margin-top: 5mm; text-align: right; font-size: .9em; }
  .folha .c-assin { position: absolute; left: 10mm; right: 10mm; display: flex; justify-content: center; gap: 18mm; }
  .folha .c-a { width: 82mm; text-align: center; font-size: 9.5pt; line-height: 1.35; }
  .folha .c-a .img { height: 16mm; display: flex; align-items: flex-end; justify-content: center; }
  .folha .c-a .img img { max-height: 16mm; max-width: 70mm; }
  .folha .c-a .linha { border-top: .3mm solid currentColor; margin: 1mm 0 1.5mm; }
  .folha .c-a b { display: block; font-size: 10.5pt; }
  .folha .c-a span { white-space: pre-line; }
  .folha .c-valid { position: absolute; left: 12mm; bottom: 7mm; display: flex; gap: 2.5mm; align-items: center; font-size: 7pt; color: #4b5650;
                    background: rgba(255,255,255,.85); padding: 1mm 2mm 1mm 1mm; border-radius: 1.5mm; }
  .folha.padrao .c-valid { left: 17mm; bottom: 15.5mm; background: none; }
  .folha .c-valid img { width: 15mm; height: 15mm; image-rendering: pixelated; }
  .folha .vazio { background: #fff1b8; color: #6b5300; border-radius: 1mm; padding: 0 1mm; }
  @media print { .folha .vazio { background: none; color: inherit; padding: 0; } }`;

  function injetaCSS() {
    if (document.getElementById("cert-css")) return;
    const s = document.createElement("style"); s.id = "cert-css"; s.textContent = CSS; document.head.appendChild(s);
  }

  // texto do modelo → HTML, trocando {variáveis} e **negrito**
  function montaTexto(modelo, vars, destaque) {
    let h = esc(modelo).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    return h.replace(/\{(\w+)\}/g, (m, k) => {
      if (!(k in vars)) return m;
      const v = vars[k];
      const val = (v === null || v === undefined || v === "") ? `<span class="vazio">[${esc(k)}]</span>` : esc(v);
      return k === "nome" ? `<span class="c-nome${destaque ? " destaque" : ""}">${val}</span>` : val;
    });
  }

  // evento: { nome, config }, pessoa: { nome, codigo, carga_horaria, oficinas, instituicao, frequencia }
  function render(evento, pessoa, opcoes = {}) {
    injetaCSS();
    const cfg = evento.config || {}, c = Object.assign({}, PADRAO, cfg.cert || {});
    const cor = /^#[0-9a-f]{6}$/i.test(cfg.cor || "") ? cfg.cor : "#1d5a3a";
    const f = document.createElement("div");
    const temFundo = !!(c.fundo_url && urlOk(c.fundo_url));
    f.className = "folha" + (c.fonte === "serifa" ? " serifa" : "") + (temFundo ? "" : " padrao");
    f.style.setProperty("--c-cor", cor);
    f.style.color = /^#[0-9a-f]{6}$/i.test(c.cor_texto || "") ? c.cor_texto : "#1c2420";

    const ch = pessoa.carga_horaria;
    const vars = {
      nome: pessoa.nome, evento: evento.nome, tema: cfg.tema || "", periodo: cfg.data_texto || "", local: cfg.local || "",
      carga_horaria: (ch === null || ch === undefined || ch === "") ? "" : String(Number(ch)).replace(".", ","),
      oficinas: pessoa.oficinas || "", instituicao: pessoa.instituicao || "", codigo: pessoa.codigo || "",
      frequencia: pessoa.frequencia === null || pessoa.frequencia === undefined ? "" : pessoa.frequencia + "%",
    };

    let h = "";
    if (temFundo) h += `<img class="c-fundo" src="${esc(c.fundo_url)}" alt="">`;
    else {
      h += `<div class="c-faixa topo"></div><div class="c-moldura"></div><div class="c-faixa base"></div>`;
      if (c.mostrar_logo !== false && urlOk(cfg.logo_url) && cfg.logo_url) h += `<img class="c-logo" src="${esc(cfg.logo_url)}" alt="">`;
    }
    const x = num(c.area_x, 12), y = num(c.area_y, 26), w = num(c.area_w, 76);
    h += `<div class="c-area" style="left:${x}%;top:${y}%;width:${w}%;font-size:${num(c.tamanho, 14)}pt;text-align:${["left", "center", "right", "justify"].includes(c.alinhamento) ? c.alinhamento : "justify"}">
      ${c.titulo ? `<h1 class="c-titulo">${esc(c.titulo)}</h1>` : ""}${c.subtitulo ? `<span class="c-sub">${esc(c.subtitulo)}</span>` : ""}
      <div class="c-texto">${montaTexto(c.texto || PADRAO.texto, vars, c.nome_destaque !== false)}</div>
      ${c.cidade_data ? `<div class="c-data">${esc(c.cidade_data)}</div>` : ""}
    </div>`;
    const assin = (c.assinaturas || []).filter((a) => a && (a.nome || a.img_url));
    if (assin.length) h += `<div class="c-assin" style="top:${num(c.assin_y, 74)}%">${assin.map((a) => `<div class="c-a">
        <div class="img">${a.img_url && urlOk(a.img_url) ? `<img src="${esc(a.img_url)}" alt="">` : ""}</div>
        <div class="linha"></div><b>${esc(a.nome)}</b><span>${esc(a.cargo)}</span></div>`).join("")}</div>`;
    if (c.mostrar_validacao !== false && pessoa.codigo && window.UTIL && window.qrcode) {
      const url = UTIL.base() + "validar.html?c=" + pessoa.codigo;
      h += `<div class="c-valid"><img src="${UTIL.qrDataUrl(url, 120)}" alt=""><span>Código de validação: <b>${esc(UTIL.formataCodigo(pessoa.codigo))}</b><br>Confira em ${esc(url.replace(/^https?:\/\//, ""))}</span></div>`;
    }
    f.innerHTML = h;
    return f;
  }

  return { PADRAO, render, injetaCSS };
})();
