// Administração de eventos
(function () {
  const { $, esc, urlSegura } = UTIL;
  $("tituloPlat").textContent = PLATAFORMA.nome || "Eventos";

  // ---------- utilitários locais ----------
  const get = (o, p) => p.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);
  const set = (o, p, v) => { const ks = p.split("."); let a = o; ks.slice(0, -1).forEach((k) => { if (a[k] == null || typeof a[k] !== "object") a[k] = {}; a = a[k]; }); a[ks[ks.length - 1]] = v; };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const z = (n) => String(n).padStart(2, "0");
  const paraLocal = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  const deLocal = (v) => (v ? new Date(v).toISOString() : "");
  const slugDe = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  const diaBR = (iso) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const aleatorio = () => Math.random().toString(36).slice(2, 8);
  const telas = ["telaLogin", "telaSemAcesso", "telaLista", "telaEvento"];
  const tela = (t) => { telas.forEach((x) => $(x).classList.toggle("oculto", x !== t)); $("main").classList.toggle("estreita", t === "telaLogin" || t === "telaSemAcesso"); window.scrollTo({ top: 0 }); };

  function modal(html) { $("modalCaixa").innerHTML = html; $("modal").classList.remove("oculto"); const i = $("modalCaixa").querySelector("input"); if (i) i.focus(); return $("modalCaixa"); }
  const fechaModal = () => $("modal").classList.add("oculto");
  $("modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.dataset.fechar !== undefined) fechaModal(); });

  const CONFIG_PADRAO = () => ({ cor: "#1d5a3a", campos: { instituicao: "opcional", municipio: "opcional" }, extras: [], cert: clone(CERT.PADRAO) });

  // ---------- login ----------
  async function iniciar() {
    if (!API.CONFIGURADO) {
      tela("telaSemAcesso"); $("telaSemAcesso").querySelector("h2").textContent = "Plataforma não configurada";
      $("semAcessoTxt").textContent = "Preencha SUPABASE_URL e SUPABASE_KEY no arquivo config.js (veja o LEIAME)."; return;
    }
    const link = await API.sessaoDoLink();
    if (link && link.erro) { tela("telaLogin"); return erroLogin("O link expirou ou já foi usado. Peça um novo. (" + link.erro + ")"); }
    if (link && ["recovery", "invite", "signup", "magiclink"].includes(link.tipo)) return pedirSenhaNova(link.tipo === "recovery");
    if (!API.sessao()) return tela("telaLogin");
    try {
      const eu = await API.rpc("admin_eu");
      $("quem").textContent = API.sessao().email; $("btnSair").classList.remove("oculto");
      if (!eu.admin) {
        tela("telaSemAcesso");
        $("semAcessoTxt").textContent = eu.sem_admins
          ? "Ainda não há nenhum administrador. Para liberar o primeiro, rode esta linha no SQL Editor do Supabase:"
          : "Peça a um administrador para incluir o seu e-mail em “Administradores”, ou rode esta linha no SQL Editor do Supabase:";
        $("semAcessoSql").textContent = `insert into public.admins (user_id, email) select id, email from auth.users where email = '${API.sessao().email}' on conflict do nothing;`;
        return;
      }
      abrirLista();
    } catch (e) { await API.sair(); tela("telaLogin"); if (e.codigo !== "SESSAO_EXPIRADA") erroLogin(e.message); }
  }
  const erroLogin = (m) => { $("erroLogin").textContent = m; $("erroLogin").classList.toggle("oculto", !m); };
  $("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault(); erroLogin(""); $("btnEntrar").disabled = true;
    try { await API.entrar(e.target.email.value.trim(), e.target.senha.value); e.target.reset(); await iniciar(); }
    catch (err) { erroLogin(err.message); } finally { $("btnEntrar").disabled = false; }
  });
  $("esqueci").onclick = async () => {
    const email = $("formLogin").email.value.trim();
    if (!email) return erroLogin("Digite o seu e-mail acima e clique de novo em “Esqueci a senha”.");
    try { await API.recuperarSenha(email); $("erroLogin").className = "aviso ok"; $("erroLogin").textContent = "Se o e-mail estiver cadastrado, chegará um link para criar nova senha."; }
    catch (err) { erroLogin(err.message); }
  };
  $("btnSair").onclick = async () => { if (sujo() && !confirm("Há alterações não salvas. Sair mesmo assim?")) return; await API.sair(); location.reload(); };
  function pedirSenhaNova(recuperacao) {
    const m = modal(`<h2>${recuperacao ? "Criar nova senha" : "Defina sua senha"}</h2><p class="sub">${esc(API.sessao().email || "")}</p>
      <div class="aviso erro oculto" id="mErro"></div>
      <label class="campo"><span>Nova senha (mínimo 8 caracteres)</span><input type="password" id="mSenha" autocomplete="new-password"></label>
      <button class="btn largo" id="mOk">Salvar senha</button>`);
    m.querySelector("#mOk").onclick = async () => {
      const v = m.querySelector("#mSenha").value;
      if (v.length < 8) { m.querySelector("#mErro").textContent = "Use pelo menos 8 caracteres."; return m.querySelector("#mErro").classList.remove("oculto"); }
      try { await API.trocarSenha(v); fechaModal(); iniciar(); }
      catch (err) { m.querySelector("#mErro").textContent = err.message; m.querySelector("#mErro").classList.remove("oculto"); }
    };
  }

  // ---------- lista de eventos ----------
  async function abrirLista() {
    tela("telaLista"); history.replaceState(null, "", location.pathname);
    $("listaEventos").innerHTML = '<p class="sub">Carregando…</p>';
    try {
      const l = await API.rpc("admin_eventos");
      $("listaEventos").innerHTML = l.length ? l.map((e) => `<div class="ev-card" data-id="${esc(e.id)}" style="--c:${/^#[0-9a-f]{6}$/i.test(e.cor || "") ? e.cor : ""}">
        <b>${esc(e.nome)}</b><small>${esc(e.data_texto || "")} · /${esc(e.slug)}</small>
        <div class="selos">${e.publicado ? '<span class="selo ok">Publicado</span>' : '<span class="selo pend">Rascunho</span>'}
          ${e.inscricoes_abertas ? '<span class="selo ok">Inscrições abertas</span>' : '<span class="selo pend">Inscrições fechadas</span>'}
          <span class="selo pend">${e.inscritos} inscritos · ${e.credenciados} credenciados</span></div></div>`).join("")
        : `<div class="cartao"><p class="sub">Nenhum evento ainda. Clique em “+ Novo evento”.</p></div>`;
    } catch (e) { $("listaEventos").innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
  }
  $("listaEventos").onclick = (e) => { const c = e.target.closest(".ev-card"); if (c) abrirEvento(c.dataset.id); };

  $("btnNovo").onclick = () => {
    const m = modal(`<h2>Novo evento</h2><div class="aviso erro oculto" id="mErro"></div>
      <label class="campo"><span>Nome do evento</span><input type="text" id="mNome"></label>
      <label class="campo"><span>Endereço (no link)</span><input type="text" id="mSlug"><small id="mUrl"></small></label>
      <div class="acoes esq"><button class="btn" id="mOk">Criar</button><button class="btn sec" data-fechar>Cancelar</button></div>`);
    let mexeu = false;
    const url = () => m.querySelector("#mUrl").textContent = UTIL.base() + "evento.html?e=" + m.querySelector("#mSlug").value;
    m.querySelector("#mNome").oninput = (e) => { if (!mexeu) m.querySelector("#mSlug").value = slugDe(e.target.value); url(); };
    m.querySelector("#mSlug").oninput = (e) => { mexeu = true; e.target.value = slugDe(e.target.value.replace(/-$/, "")) + (e.target.value.endsWith("-") ? "-" : ""); url(); };
    m.querySelector("#mOk").onclick = async () => {
      try {
        const id = await API.rpc("admin_salvar_evento", { p_dados: { nome: m.querySelector("#mNome").value, slug: m.querySelector("#mSlug").value, config: CONFIG_PADRAO() } });
        fechaModal(); abrirEvento(id);
      } catch (err) { m.querySelector("#mErro").textContent = err.message; m.querySelector("#mErro").classList.remove("oculto"); }
    };
  };

  $("btnAdmins").onclick = async () => {
    const m = modal(`<h2>Administradores</h2><p class="sub">Têm acesso a todos os eventos. A pessoa precisa ter usuário criado no Supabase (Authentication → Users → Add user ou Invite user).</p>
      <div class="aviso erro oculto" id="mErro"></div><div id="mLista">Carregando…</div>
      <div style="display:flex;gap:8px;margin-top:14px"><input type="email" id="mEmail" placeholder="e-mail" style="flex:1"><button class="btn peq" id="mAdd">Incluir</button></div>
      <br><button class="btn sec largo" data-fechar>Fechar</button>`);
    const erroM = (t) => { m.querySelector("#mErro").textContent = t; m.querySelector("#mErro").classList.toggle("oculto", !t); };
    async function lista() {
      const l = await API.rpc("admin_listar_admins");
      m.querySelector("#mLista").innerHTML = l.map((a) => `<div class="pessoa" style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--linha)">
        <span>${esc(a.email || a.user_id)}${a.eu ? " <small>(você)</small>" : ""}</span>${a.eu ? "" : `<button class="btn perigo peq" data-rem="${esc(a.user_id)}">Remover</button>`}</div>`).join("");
    }
    m.querySelector("#mLista").onclick = async (e) => {
      const b = e.target.closest("[data-rem]"); if (!b || !confirm("Remover este administrador?")) return;
      try { await API.rpc("admin_remover", { p_user: b.dataset.rem }); lista(); } catch (err) { erroM(err.message); }
    };
    m.querySelector("#mAdd").onclick = async () => {
      erroM("");
      try { await API.rpc("admin_adicionar", { p_email: m.querySelector("#mEmail").value }); m.querySelector("#mEmail").value = ""; lista(); } catch (err) { erroM(err.message); }
    };
    lista().catch((err) => erroM(err.message));
  };

  // ---------- editor do evento ----------
  let E = null, OF = [], PG = [], SS = [], INS = null, abaAtual = "geral";
  const SUJO = { evento: false, oficinas: false, programacao: false, sessoes: false };
  const sujo = () => Object.values(SUJO).some(Boolean);
  function marca(cat) {
    SUJO[cat] = true;
    $("estado").textContent = "Alterações não salvas"; $("estado").className = "estado sujo";
    barraSalvar();
  }
  // nas abas sem campos (Inscrições, Acesso) a barra só aparece se houver algo pendente
  const barraSalvar = () => $("barraSalvar").classList.toggle("oculto", ["inscricoes", "acesso"].includes(abaAtual) && !sujo());
  window.addEventListener("beforeunload", (e) => { if (sujo()) { e.preventDefault(); e.returnValue = ""; } });

  async function abrirEvento(id, aba) {
    if (sujo() && E && E.id !== id && !confirm("Há alterações não salvas. Descartar?")) return;
    const d = await API.rpc("admin_evento", { p_id: id });
    E = d.evento;
    const padrao = CONFIG_PADRAO();
    E.config = Object.assign(padrao, E.config || {});
    E.config.campos = Object.assign(padrao.campos, E.config.campos || {});
    E.config.cert = Object.assign(clone(CERT.PADRAO), E.config.cert || {});
    E.config.extras = E.config.extras || []; E.config.cert.assinaturas = E.config.cert.assinaturas || [];
    OF = d.oficinas; PG = d.programacao; SS = d.sessoes; INS = null;
    Object.keys(SUJO).forEach((k) => SUJO[k] = false);
    $("estado").textContent = ""; $("estado").className = "estado";
    UTIL.tema(E.config.cor);
    history.replaceState(null, "", "#" + E.id);
    tela("telaEvento");
    preencher(); desenhaListas(); desenhaUploads(); cabecalho();
    mostraAba(aba || abaAtual);
  }

  function cabecalho() {
    $("edNome").textContent = E.nome;
    $("lnkPagina").href = "evento.html?e=" + encodeURIComponent(E.slug);
    $("lnkCred").href = "credenciamento.html?e=" + encodeURIComponent(E.slug);
    $("lnkPrevia").href = "certificado.html?e=" + encodeURIComponent(E.slug) + "&previa=1";
    $("lnkLote").href = "certificado.html?e=" + encodeURIComponent(E.slug) + "&lote=1";
    $("slugAjuda").textContent = UTIL.base() + "evento.html?e=" + E.slug;
    $("pinSituacao").innerHTML = E.tem_pin ? '<span class="selo ok">PIN definido</span>' : '<span class="selo alerta">Sem PIN — só administradores logados entram no credenciamento</span>';
    const L = [["Inscrição (divulgar)", "evento.html?e=" + E.slug], ["Credenciamento (só equipe)", "credenciamento.html?e=" + E.slug],
               ["Certificado", "certificado.html?e=" + E.slug], ["Validação de certificados", "validar.html"], ["Lista pública de eventos", "index.html"]];
    $("links").innerHTML = L.map(([r, u]) => `<div class="linha-link"><b style="width:210px;font-size:14px">${r}</b><input type="text" readonly value="${esc(UTIL.base() + u)}"><button class="btn sec peq" data-copiar type="button">Copiar</button></div>`).join("");
  }
  $("links").onclick = (e) => {
    if (e.target.dataset.copiar === undefined) return;
    const i = e.target.previousElementSibling; i.select();
    (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).catch(() => document.execCommand("copy"));
    e.target.textContent = "Copiado!"; setTimeout(() => e.target.textContent = "Copiar", 1500);
  };

  function mostraAba(t) {
    abaAtual = t;
    document.querySelectorAll("#edAbas button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === t));
    document.querySelectorAll("[data-painel]").forEach((p) => p.classList.toggle("oculto", p.dataset.painel !== t));
    barraSalvar();
    if (t === "certificado") previa();
    if (t === "inscricoes") carregarInscricoes();
  }
  document.querySelectorAll("#edAbas button").forEach((b) => b.onclick = () => mostraAba(b.dataset.t));
  $("btnVoltar").onclick = () => { if (sujo() && !confirm("Há alterações não salvas. Descartar?")) return; Object.keys(SUJO).forEach((k) => SUJO[k] = false); E = null; abrirLista(); };

  // campos simples ligados por data-k
  function preencher() {
    document.querySelectorAll("#telaEvento [data-k]").forEach((el) => {
      const v = get(E, el.dataset.k);
      if (el.type === "checkbox") el.checked = !!v;
      else if (el.dataset.tipo === "datahora") el.value = paraLocal(v);
      else if (el.type === "color") el.value = /^#[0-9a-f]{6}$/i.test(v || "") ? v : (el.dataset.k.includes("cor_texto") ? "#1c2420" : "#1d5a3a");
      else el.value = v ?? "";
    });
    saidas(); dependencias();
  }
  function saidas() { document.querySelectorAll("[data-o]").forEach((o) => o.textContent = get(E, o.dataset.o) + "%"); }
  function dependencias() {
    $("cFreq").classList.toggle("oculto", E.config.cert.criterio !== "frequencia");
    $("cCarga").classList.toggle("oculto", E.config.cert.carga_modo === "presenca");
  }
  $("telaEvento").addEventListener("input", (e) => {
    const el = e.target, k = el.dataset.k; if (!k) return;
    let v;
    if (el.type === "checkbox") v = el.checked;
    else if (el.dataset.tipo === "datahora") v = deLocal(el.value);
    else if (el.type === "number" || el.type === "range") v = el.value === "" ? (k === "limite_inscricoes" ? null : "") : Number(el.value);
    else v = el.value;
    set(E, k, v); marca("evento");
    if (k === "config.cor") UTIL.tema(v);
    if (k.startsWith("config.cert") || k === "config.cor") { saidas(); dependencias(); previa(); }
  });
  document.querySelector(".vars").onclick = (e) => {
    if (e.target.tagName !== "CODE") return;
    const ta = document.querySelector('[data-k="config.cert.texto"]'), ins = e.target.textContent, p = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, p) + ins + ta.value.slice(ta.selectionEnd ?? p); ta.focus(); ta.selectionStart = ta.selectionEnd = p + ins.length;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  };

  // ---------- envio de imagens ----------
  function widgetUpload(rotulo, dica, url, temImagem) {
    return `${url && urlSegura(url) ? `<img src="${esc(url)}" alt="">` : ""}<div class="txt"><b>${esc(rotulo)}</b><small>${esc(dica || "")}</small><small class="st"></small></div>
      <label class="btn sec peq" style="cursor:pointer">${temImagem ? "Trocar" : "Enviar imagem"}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>
      ${temImagem ? '<button class="btn perigo peq" type="button" data-remover>Remover</button>' : ""}`;
  }
  async function enviar(arquivo, nome, st) {
    if (!/^image\//.test(arquivo.type)) throw new Error("Escolha um arquivo de imagem (PNG, JPG, WEBP ou SVG).");
    if (arquivo.size > 5 * 1024 * 1024) throw new Error("A imagem tem mais de 5 MB. Reduza o tamanho e tente de novo.");
    st.textContent = "Enviando…";
    const ext = (arquivo.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    return API.enviarArquivo(`${E.id}/${nome}-${Date.now()}.${ext}`, arquivo);
  }
  function desenhaUploads() {
    document.querySelectorAll("#telaEvento .upload[data-up]").forEach((box) => {
      const k = box.dataset.up, url = get(E, k);
      box.innerHTML = widgetUpload(box.dataset.rotulo, box.dataset.dica, url, !!url);
      box.querySelector("input[type=file]").onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const st = box.querySelector(".st");
        try { set(E, k, await enviar(f, k.split(".").pop().replace("_url", ""), st)); marca("evento"); desenhaUploads(); previa(); }
        catch (err) { st.textContent = err.message; st.style.color = "var(--erro)"; }
      };
      const rem = box.querySelector("[data-remover]");
      if (rem) rem.onclick = () => { set(E, k, ""); marca("evento"); desenhaUploads(); previa(); };
    });
  }

  // ---------- listas editáveis ----------
  const LISTAS = {
    extras: { el: "lstExtras", arr: () => E.config.extras, cat: "evento", titulo: "Pergunta",
      novo: () => ({ id: "p" + aleatorio(), rotulo: "", tipo: "texto", obrigatorio: false, opcoes: [] }),
      campos: [{ k: "rotulo", rot: "Pergunta", cls: "s6" }, { k: "tipo", rot: "Tipo", tipo: "select", cls: "s3", opcoes: [["texto", "Texto curto"], ["texto_longo", "Texto longo"], ["selecao", "Lista de opções"], ["sim_nao", "Sim / Não"]] },
               { k: "obrigatorio", rot: "Obrigatória", tipo: "check", cls: "s3" }, { k: "opcoes", rot: "Opções (uma por linha)", tipo: "linhas", cls: "s6", se: (x) => x.tipo === "selecao" },
               { k: "ajuda", rot: "Texto de ajuda (opcional)", cls: "s6" }] },
    oficinas: { el: "lstOficinas", arr: () => OF, cat: "oficinas", titulo: "Oficina",
      novo: () => ({ nome: "", descricao: "", horario: "", local: "", vagas: 20, ativa: true, inscritos: 0 }),
      info: (x) => x.id ? `${x.inscritos || 0} inscrito(s)${x.vagas !== null && x.vagas !== "" ? " de " + x.vagas : ""}` : "nova",
      podeExcluir: (x) => !(x.inscritos > 0) || (alert("Esta oficina tem inscritos e não pode ser excluída. Desmarque “Ativa” para tirá-la da inscrição."), false),
      campos: [{ k: "nome", rot: "Nome", cls: "s8" }, { k: "vagas", rot: "Vagas (vazio = sem limite)", tipo: "number", cls: "s2" }, { k: "ativa", rot: "Ativa", tipo: "check", cls: "s2" },
               { k: "horario", rot: "Dia / horário", cls: "s6", ph: "9/12, 14h às 17h" }, { k: "local", rot: "Local", cls: "s6", ph: "Sala 2" },
               { k: "descricao", rot: "Descrição (opcional)", tipo: "textarea" }] },
    programacao: { el: "lstProgramacao", arr: () => PG, cat: "programacao", titulo: "Atividade",
      novo: () => { const u = PG[PG.length - 1]; return { dia: u ? u.dia : "", inicio: "", fim: "", titulo: "", local: "", descricao: "" }; },
      campos: [{ k: "dia", rot: "Dia", tipo: "date", cls: "s4" }, { k: "inicio", rot: "Início", cls: "s4", ph: "9h" }, { k: "fim", rot: "Fim", cls: "s4", ph: "10h30" },
               { k: "titulo", rot: "Título", cls: "s8" }, { k: "local", rot: "Local (opcional)", cls: "s4" },
               { k: "descricao", rot: "Descrição / participantes (opcional)", tipo: "textarea" }] },
    sessoes: { el: "lstSessoes", arr: () => SS, cat: "sessoes", titulo: "Período",
      novo: () => ({ dia: (SS[SS.length - 1] || {}).dia || "", rotulo: "", carga_horaria: 4, conta_credenciamento: false }),
      info: (x) => x.id ? `${x.presentes || 0} presença(s) · ${x.aberta ? '<span class="selo ok">lista aberta</span>' : '<span class="selo pend">lista fechada</span>'}` : "salve para gerar o QR",
      podeExcluir: (x) => !(x.presentes > 0) || confirm(`Este período tem ${x.presentes} presença(s) registrada(s), que serão apagadas ao salvar. Continuar?`),
      acoes: (x) => x.id ? `<div class="acoes esq" style="margin:-2px 0 10px">
          <button class="btn peq ${x.aberta ? "perigo" : ""}" type="button" data-acao="alternar">${x.aberta ? "Fechar lista" : "Abrir lista"}</button>
          <button class="btn sec peq" type="button" data-acao="telao">Exibir QR (telão)</button></div>` : "",
      campos: [{ k: "dia", rot: "Dia", tipo: "date", cls: "s3" }, { k: "rotulo", rot: "Nome do período", cls: "s4", ph: "09/12 (ter) — Manhã" },
               { k: "carga_horaria", rot: "Horas", tipo: "number", cls: "s2" }, { k: "conta_credenciamento", rot: "Credenciamento conta como presença", tipo: "check", cls: "s3" }] },
    assinaturas: { el: "lstAssinaturas", arr: () => E.config.cert.assinaturas, cat: "evento", titulo: "Assinatura", previa: true,
      novo: () => ({ nome: "", cargo: "", img_url: "" }),
      campos: [{ k: "nome", rot: "Nome", cls: "s6" }, { k: "cargo", rot: "Cargo (Enter = nova linha)", tipo: "textarea", cls: "s6" },
               { k: "img_url", rot: "Imagem da assinatura (PNG transparente)", tipo: "upload" }] },
  };

  function campoHTML(c, x, i) {
    const v = x[c.k], nm = `data-i="${i}" data-c="${c.k}"`;
    if (c.tipo === "check") return `<label class="check ${c.cls || ""}"><input type="checkbox" ${nm} ${v ? "checked" : ""}><span>${esc(c.rot)}</span></label>`;
    if (c.tipo === "upload") return `<div class="upload ${c.cls || ""}" ${nm}>${widgetUpload(c.rot, "", v, !!v)}</div>`;
    let inp;
    if (c.tipo === "select") inp = `<select ${nm}>${c.opcoes.map(([o, l]) => `<option value="${o}" ${v === o ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    else if (c.tipo === "textarea") inp = `<textarea ${nm} style="min-height:60px">${esc(v)}</textarea>`;
    else if (c.tipo === "linhas") inp = `<textarea ${nm} style="min-height:80px">${esc((v || []).join("\n"))}</textarea>`;
    else inp = `<input type="${c.tipo || "text"}" ${nm} value="${esc(v ?? "")}" placeholder="${esc(c.ph || "")}">`;
    return `<label class="campo ${c.cls || ""}"><span>${esc(c.rot)}</span>${inp}</label>`;
  }
  function desenhaLista(nome) {
    const L = LISTAS[nome], arr = L.arr(), box = $(L.el);
    box.innerHTML = arr.map((x, i) => `<div class="item"><div class="topo-item"><b>${L.titulo} ${i + 1}${L.info ? " · " + L.info(x) : ""}</b>
        <button class="ico" type="button" data-mov="-1" data-i="${i}" title="Subir">↑</button><button class="ico" type="button" data-mov="1" data-i="${i}" title="Descer">↓</button>
        <button class="ico del" type="button" data-del="${i}" title="Excluir">✕</button></div>
        ${L.acoes ? L.acoes(x).replace(/data-acao=/g, `data-i="${i}" data-acao=`) : ""}
        <div class="campos">${L.campos.filter((c) => !c.se || c.se(x)).map((c) => campoHTML(c, x, i)).join("")}</div></div>`).join("")
      || `<p class="peq-txt">Nenhum item.</p>`;
    box.querySelectorAll(".upload[data-c]").forEach((up) => {
      const i = +up.dataset.i, k = up.dataset.c;
      up.querySelector("input[type=file]").onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { arr[i][k] = await enviar(f, nome, up.querySelector(".st")); marca(L.cat); desenhaLista(nome); if (L.previa) previa(); }
        catch (err) { up.querySelector(".st").textContent = err.message; }
      };
      const rem = up.querySelector("[data-remover]");
      if (rem) rem.onclick = () => { arr[i][k] = ""; marca(L.cat); desenhaLista(nome); if (L.previa) previa(); };
    });
  }
  function desenhaListas() { Object.keys(LISTAS).forEach(desenhaLista); }
  Object.entries(LISTAS).forEach(([nome, L]) => {
    const box = $(L.el);
    box.addEventListener("input", (e) => {
      const el = e.target, c = el.dataset.c; if (c === undefined || el.type === "file") return;
      const x = L.arr()[+el.dataset.i], def = L.campos.find((d) => d.k === c);
      x[c] = el.type === "checkbox" ? el.checked : def.tipo === "number" ? (el.value === "" ? null : Number(el.value))
           : def.tipo === "linhas" ? el.value.split("\n").map((s) => s.trim()).filter(Boolean) : el.value;
      marca(L.cat); if (L.previa) previa();
      if (c === "tipo") desenhaLista(nome);
    });
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const arr = L.arr();
      if (b.dataset.mov) {
        const i = +b.dataset.i, j = i + +b.dataset.mov; if (j < 0 || j >= arr.length) return;
        [arr[i], arr[j]] = [arr[j], arr[i]]; marca(L.cat); desenhaLista(nome); if (L.previa) previa();
      } else if (b.dataset.del !== undefined) {
        const i = +b.dataset.del; if (L.podeExcluir && !L.podeExcluir(arr[i])) return;
        arr.splice(i, 1); marca(L.cat); desenhaLista(nome); if (L.previa) previa();
      } else if (b.dataset.acao) acaoSessao(arr[+b.dataset.i], b.dataset.acao, b);
    });
  });
  document.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => {
    const L = LISTAS[b.dataset.add]; L.arr().push(L.novo()); marca(L.cat); desenhaLista(b.dataset.add);
    const itens = $(L.el).querySelectorAll(".item"); const ult = itens[itens.length - 1];
    if (ult) { ult.scrollIntoView({ block: "center", behavior: "smooth" }); const i = ult.querySelector("input:not([type=checkbox]):not([type=file]), textarea"); if (i) i.focus(); }
  });

  // ---------- presença: abrir/fechar e telão ----------
  async function acaoSessao(x, acao, b) {
    if (acao === "alternar") {
      b.disabled = true;
      try { x.aberta = await API.rpc("admin_alternar_sessao", { p_sessao: x.id, p_aberta: !x.aberta }); desenhaLista("sessoes"); }
      catch (err) { alert(err.message); b.disabled = false; }
    } else if (acao === "telao") {
      const url = UTIL.base() + "presenca.html?t=" + x.token;
      $("telaoEv").textContent = E.nome; $("telaoRot").textContent = x.rotulo + (x.aberta ? "" : " · lista ainda fechada");
      UTIL.desenhaQR($("telaoQR"), url, 900); $("telaoUrl").textContent = url;
      $("telao").classList.remove("oculto");
      try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); } catch {}
    }
  }
  $("telaoFechar").onclick = () => { $("telao").classList.add("oculto"); try { document.fullscreenElement && document.exitFullscreen(); } catch {} };

  // ---------- prévia do certificado ----------
  function previa() {
    if (!E || abaAtual !== "certificado") return;
    const box = $("previa");
    const f = CERT.render({ nome: E.nome, config: E.config }, { nome: "Maria Aparecida dos Santos", codigo: "ABCDE23456",
      carga_horaria: E.config.cert.carga_modo === "presenca" ? 16 : E.config.cert.carga_horaria, oficinas: (OF[0] || {}).nome || "Oficina de exemplo",
      instituicao: "Instituição de exemplo", frequencia: 100 });
    box.innerHTML = ""; box.appendChild(f);
    const ajusta = () => { f.style.transform = `scale(${box.clientWidth / f.offsetWidth})`; };
    ajusta(); requestAnimationFrame(ajusta);
  }
  window.addEventListener("resize", () => previa());

  // ---------- salvar ----------
  async function salvar() {
    const b = $("btnSalvar"); b.disabled = true; $("estado").textContent = "Salvando…"; $("estado").className = "estado";
    try {
      if (SUJO.evento) {
        if (E.max_oficinas !== "" && E.min_oficinas > E.max_oficinas) throw new Error("O mínimo de oficinas não pode ser maior que o máximo.");
        for (const x of E.config.extras) if (!String(x.rotulo || "").trim()) throw new Error("Há uma pergunta adicional sem texto (aba Formulário).");
        await API.rpc("admin_salvar_evento", { p_dados: { id: E.id, slug: E.slug, nome: E.nome, publicado: E.publicado, inscricoes_abertas: E.inscricoes_abertas,
          inscricao_fim: E.inscricao_fim || "", limite_inscricoes: E.limite_inscricoes ?? "", min_oficinas: E.min_oficinas, max_oficinas: E.max_oficinas,
          cert_liberado: E.cert_liberado, config: E.config } });
        SUJO.evento = false;
      }
      if (SUJO.oficinas) { await API.rpc("admin_salvar_oficinas", { p_evento: E.id, p_lista: OF }); SUJO.oficinas = false; }
      if (SUJO.programacao) { await API.rpc("admin_salvar_programacao", { p_evento: E.id, p_lista: PG }); SUJO.programacao = false; }
      if (SUJO.sessoes) { await API.rpc("admin_salvar_sessoes", { p_evento: E.id, p_lista: SS }); SUJO.sessoes = false; }
      await abrirEvento(E.id, abaAtual);
      $("estado").textContent = "Salvo às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); $("estado").className = "estado";
    } catch (err) {
      $("estado").textContent = err.message; $("estado").className = "estado sujo";
    } finally { b.disabled = false; }
  }
  $("btnSalvar").onclick = salvar;
  document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s" && E) { e.preventDefault(); salvar(); } });

  // ---------- inscrições ----------
  function presente(i, s) {
    return (i.sessoes || []).includes(s.id) || (s.conta_credenciamento && i.credenciado_em && diaBR(i.credenciado_em) === String(s.dia).slice(0, 10));
  }
  function freq(i) { if (!SS.length) return null; return Math.round(100 * SS.filter((s) => presente(i, s)).length / SS.length); }
  function certTxt(c) {
    if (!c) return "";
    if (!E.cert_liberado && c.status === "OK") return '<span class="selo pend">apto (emissão fechada)</span>';
    return c.status === "OK" ? '<span class="selo ok">apto</span>' : c.status === "FREQUENCIA_INSUFICIENTE" ? '<span class="selo alerta">frequência baixa</span>' : '<span class="selo pend">sem credenciamento</span>';
  }
  async function carregarInscricoes() {
    $("insTab").innerHTML = '<tr><td colspan="7">Carregando…</td></tr>';
    try { INS = await API.rpc("admin_inscricoes", { p_evento: E.id }); desenhaInscricoes(); }
    catch (e) { $("insTab").innerHTML = `<tr><td colspan="7"><div class="aviso erro">${esc(e.message)}</div></td></tr>`; }
  }
  let aberto = null;
  function desenhaInscricoes() {
    const t = INS.length, c = INS.filter((i) => i.credenciado_em).length, ap = INS.filter((i) => i.certificado && i.certificado.status === "OK").length;
    $("insNumeros").innerHTML = `<div class="numero"><b>${t}${E.limite_inscricoes ? " / " + E.limite_inscricoes : ""}</b><span>inscritos</span></div>
      <div class="numero"><b>${c}</b><span>credenciados</span></div><div class="numero"><b>${t ? Math.round(100 * c / t) : 0}%</b><span>comparecimento</span></div>
      <div class="numero"><b>${ap}</b><span>aptos ao certificado</span></div>`;
    const q = $("insBusca").value.trim().toLowerCase();
    const l = INS.filter((i) => !q || [i.nome, i.email, i.instituicao, i.codigo, i.oficinas].join(" ").toLowerCase().includes(q.replace(/-/g, "")));
    $("insTab").innerHTML = l.map((i) => {
      const f = freq(i);
      let h = `<tr><td><span class="nome-link" data-abre="${i.id}">${esc(i.nome)}</span><br><small class="peq-txt">${esc(i.email)} · ${esc(i.telefone || "")}</small></td>
        <td>${esc(i.instituicao || "")}</td><td>${esc(i.oficinas || "")}</td>
        <td>${i.credenciado_em ? `<span class="selo ok">${esc(UTIL.dataHora(i.credenciado_em))}</span>` : '<span class="selo pend">não</span>'}</td>
        <td class="num">${f === null ? "—" : f + "%"}</td><td>${certTxt(i.certificado)}</td>
        <td class="num">${i.certificado && i.certificado.status === "OK" ? `<a class="btn sec peq" target="_blank" rel="noopener" href="certificado.html?e=${encodeURIComponent(E.slug)}&lote=1&codigo=${esc(i.codigo)}">Certificado</a> ` : ""}
          <button class="btn perigo peq" data-exc="${i.id}" type="button">Excluir</button></td></tr>`;
      if (aberto === i.id) h += `<tr class="det"><td colspan="7"><b>Presenças</b> <small class="peq-txt">(marque ou desmarque para corrigir)</small><br>
        ${SS.length ? SS.map((s) => `<label class="ses-chk"><input type="checkbox" data-ins="${i.id}" data-ses="${s.id}" ${(i.sessoes || []).includes(s.id) ? "checked" : ""}>${esc(s.rotulo)}${s.conta_credenciamento && presente(i, s) && !(i.sessoes || []).includes(s.id) ? " (pelo credenciamento)" : ""}</label>`).join("") : '<span class="peq-txt">Nenhum período de presença cadastrado.</span>'}
        <br><small class="peq-txt">Código: ${esc(UTIL.formataCodigo(i.codigo))} · inscrito em ${esc(UTIL.dataHora(i.criado_em))}${i.municipio ? " · " + esc(i.municipio) + "/" + esc(i.uf || "") : ""}
        ${Object.keys(i.extras || {}).map((k) => { const x = (E.config.extras || []).find((y) => y.id === k); return " · " + esc(x ? x.rotulo : k) + ": " + esc(i.extras[k]); }).join("")}</small></td></tr>`;
      return h;
    }).join("") || '<tr><td colspan="7">Nenhuma inscrição.</td></tr>';
  }
  $("insBusca").oninput = () => INS && desenhaInscricoes();
  $("insAtualizar").onclick = carregarInscricoes;
  $("insTab").addEventListener("click", async (e) => {
    const a = e.target.closest("[data-abre]");
    if (a) { aberto = aberto === +a.dataset.abre ? null : +a.dataset.abre; return desenhaInscricoes(); }
    const x = e.target.closest("[data-exc]");
    if (x) {
      const i = INS.find((y) => y.id === +x.dataset.exc);
      if (!confirm(`Excluir a inscrição de ${i.nome}? A vaga na oficina é liberada. Não dá para desfazer.`)) return;
      try { await API.rpc("admin_excluir_inscricao", { p_id: i.id }); carregarInscricoes(); } catch (err) { alert(err.message); }
    }
  });
  $("insTab").addEventListener("change", async (e) => {
    const c = e.target; if (!c.dataset.ses) return;
    try {
      await API.rpc("admin_presenca", { p_inscricao: +c.dataset.ins, p_sessao: c.dataset.ses, p_presente: c.checked });
      const i = INS.find((y) => y.id === +c.dataset.ins);
      i.sessoes = c.checked ? [...(i.sessoes || []), c.dataset.ses] : (i.sessoes || []).filter((s) => s !== c.dataset.ses);
      carregarInscricoes();
    } catch (err) { alert(err.message); c.checked = !c.checked; }
  });
  $("insCSV").onclick = async () => {
    if (!INS) await carregarInscricoes();
    const ex = E.config.extras || [];
    const cab = ["Código", "Nome", "E-mail", "Telefone", "Instituição", "Município", "UF", ...ex.map((x) => x.rotulo), "Oficinas", "Inscrito em",
                 "Credenciado em", "Credenciado por", ...SS.map((s) => "Presença: " + s.rotulo), "Frequência (%)", "Carga horária (certificado)", "Certificado"];
    const linhas = INS.map((i) => {
      const c = i.certificado || {};
      return [UTIL.formataCodigo(i.codigo), i.nome, i.email, i.telefone, i.instituicao, i.municipio, i.uf, ...ex.map((x) => (i.extras || {})[x.id] || ""),
        i.oficinas, UTIL.dataHora(i.criado_em), UTIL.dataHora(i.credenciado_em), i.credenciado_por, ...SS.map((s) => presente(i, s) ? "Sim" : ""),
        freq(i) ?? "", c.status === "OK" ? UTIL.numero(c.carga_horaria) : "",
        c.status === "OK" ? "Apto" : c.status === "FREQUENCIA_INSUFICIENTE" ? "Frequência insuficiente" : "Sem credenciamento"];
    });
    UTIL.baixarCSV(`inscricoes-${E.slug}-${new Date().toISOString().slice(0, 10)}.csv`, [cab, ...linhas]);
  };

  // ---------- acesso: PIN, duplicar, excluir ----------
  $("btnPin").onclick = async () => {
    const v = $("novoPin").value.trim();
    try { await API.rpc("admin_definir_pin", { p_id: E.id, p_pin: v }); $("novoPin").value = ""; E.tem_pin = true; cabecalho();
          alert("PIN definido. Anote e passe só para a equipe do credenciamento: " + v); }
    catch (err) { alert(err.message); }
  };
  $("btnDuplicar").onclick = () => {
    if (sujo()) return alert("Salve as alterações antes de duplicar.");
    const m = modal(`<h2>Duplicar evento</h2><div class="aviso erro oculto" id="mErro"></div>
      <label class="campo"><span>Nome do novo evento</span><input type="text" id="mNome" value="${esc(E.nome)} (cópia)"></label>
      <label class="campo"><span>Endereço (no link)</span><input type="text" id="mSlug" value="${esc(E.slug)}-copia"></label>
      <p class="peq-txt">O novo evento nasce como rascunho, com inscrições e certificados fechados e sem PIN.</p>
      <div class="acoes esq"><button class="btn" id="mOk">Duplicar</button><button class="btn sec" data-fechar>Cancelar</button></div>`);
    m.querySelector("#mOk").onclick = async () => {
      const bt = m.querySelector("#mOk"); bt.disabled = true;
      try {
        const id = await API.rpc("admin_salvar_evento", { p_dados: { nome: m.querySelector("#mNome").value, slug: m.querySelector("#mSlug").value,
          publicado: false, inscricoes_abertas: false, cert_liberado: false, min_oficinas: E.min_oficinas, max_oficinas: E.max_oficinas,
          limite_inscricoes: E.limite_inscricoes ?? "", config: E.config } });
        const sem = (l, ks) => l.map((x) => { const y = { ...x }; ks.forEach((k) => delete y[k]); return y; });
        await API.rpc("admin_salvar_oficinas", { p_evento: id, p_lista: sem(OF, ["id", "evento_id", "inscritos"]) });
        await API.rpc("admin_salvar_programacao", { p_evento: id, p_lista: PG });
        await API.rpc("admin_salvar_sessoes", { p_evento: id, p_lista: sem(SS, ["id", "evento_id", "token", "aberta", "presentes"]) });
        fechaModal(); abrirEvento(id, "geral");
      } catch (err) { bt.disabled = false; m.querySelector("#mErro").textContent = err.message; m.querySelector("#mErro").classList.remove("oculto"); }
    };
  };
  $("btnExcluir").onclick = () => {
    const m = modal(`<h2 style="color:var(--erro)">Excluir “${esc(E.nome)}”</h2>
      <p class="sub">Todas as inscrições, presenças e configurações serão apagadas. Para confirmar, digite o endereço do evento: <b>${esc(E.slug)}</b></p>
      <div class="aviso erro oculto" id="mErro"></div><label class="campo"><input type="text" id="mConf" autocomplete="off"></label>
      <div class="acoes esq"><button class="btn perigo" id="mOk">Excluir definitivamente</button><button class="btn sec" data-fechar>Cancelar</button></div>`);
    m.querySelector("#mOk").onclick = async () => {
      try { await API.rpc("admin_excluir_evento", { p_id: E.id, p_confirma_slug: m.querySelector("#mConf").value });
            fechaModal(); Object.keys(SUJO).forEach((k) => SUJO[k] = false); E = null; abrirLista(); }
      catch (err) { m.querySelector("#mErro").textContent = err.message; m.querySelector("#mErro").classList.remove("oculto"); }
    };
  };

  // ---------- início ----------
  const hashInicial = location.hash.slice(1);
  iniciar().then(() => {
    const id = hashInicial;
    if (/^[0-9a-f-]{36}$/.test(id) && !$("telaLista").classList.contains("oculto")) abrirEvento(id).catch(() => {});
  });
})();
