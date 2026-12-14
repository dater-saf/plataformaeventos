// Funções compartilhadas por todas as páginas: acesso ao banco, login, tema e utilitários.
(function () {
  const P = window.PLATAFORMA;
  const BASE = String(P.SUPABASE_URL || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const CHAVE = String(P.SUPABASE_KEY || "").trim();
  const CONFIGURADO = !!(BASE && CHAVE);
  const KEY_SESSAO = "ev_admin_sessao";

  const MENSAGENS = {
    NOME_INVALIDO: "Informe seu nome completo.",
    EMAIL_INVALIDO: "Informe um e-mail válido.",
    TELEFONE_INVALIDO: "Informe um telefone com DDD.",
    SEM_CONSENTIMENTO: "É preciso aceitar o uso dos dados para concluir a inscrição.",
    CAMPO_OBRIGATORIO: "Preencha o campo obrigatório",
    CAMPO_INVALIDO: "Revise o campo",
    OFICINA_INVALIDA: "Revise a escolha das oficinas.",
    OFICINAS_DEMAIS: "Você escolheu mais oficinas do que o permitido.",
    OFICINA_ESGOTADA: "As vagas acabaram na oficina",
    EMAIL_JA_INSCRITO: "Este e-mail já tem inscrição neste evento. Use “Recuperar meu QR code”.",
    INSCRICOES_ENCERRADAS: "As inscrições deste evento estão encerradas.",
    EVENTO_LOTADO: "As vagas do evento se esgotaram.",
    EVENTO_NAO_ENCONTRADO: "Evento não encontrado.",
    NAO_ENCONTRADO: "Não encontramos inscrição com esses dados.",
    PIN_INVALIDO: "PIN incorreto.",
    PIN_CURTO: "O PIN precisa ter pelo menos 6 caracteres.",
    SESSAO_INVALIDA: "Este QR de presença não é válido. Leia o QR exibido no evento.",
    SESSAO_FECHADA: "A lista de presença deste período não está aberta.",
    SESSAO_DADOS_INVALIDOS: "Cada período precisa de data e nome.",
    SEM_PERMISSAO: "Sua conta não tem acesso de administrador.",
    SLUG_INVALIDO: "O endereço do evento só pode ter letras minúsculas, números e hífens (mínimo 2 caracteres).",
    SLUG_EM_USO: "Já existe um evento com esse endereço.",
    NOME_EVENTO_VAZIO: "Informe o nome do evento.",
    OFICINA_SEM_NOME: "Toda oficina precisa de um nome.",
    OFICINA_COM_INSCRITOS: "Não é possível excluir oficina com inscritos. Desative-a em vez de excluir.",
    CONFIRMACAO_INVALIDA: "O endereço digitado não confere. Nada foi excluído.",
    USUARIO_NAO_ENCONTRADO: "Não há usuário com esse e-mail. Crie o usuário primeiro em Authentication → Users no Supabase.",
    NAO_REMOVE_A_SI: "Você não pode remover o seu próprio acesso.",
    SESSAO_EXPIRADA: "Sua sessão expirou. Entre de novo.",
    LOGIN_INVALIDO: "E-mail ou senha incorretos.",
    NAO_CONFIGURADO: "A plataforma ainda não foi ligada ao banco de dados (config.js).",
    REDE: "Não foi possível concluir. Verifique a conexão e tente de novo.",
  };
  function erro(codigo, detalhe) {
    let msg = MENSAGENS[codigo] || MENSAGENS.REDE;
    if (detalhe) msg += (/[.:]$/.test(msg) ? " " : ": ") + detalhe;
    const e = new Error(msg); e.codigo = codigo; return e;
  }

  // ---------------- sessão do administrador ----------------
  const lerSessao = () => { try { return JSON.parse(localStorage.getItem(KEY_SESSAO)); } catch { return null; } };
  const gravarSessao = (s) => { try { s ? localStorage.setItem(KEY_SESSAO, JSON.stringify(s)) : localStorage.removeItem(KEY_SESSAO); } catch {} };
  function guardar(j) {
    const s = { access_token: j.access_token, refresh_token: j.refresh_token,
                expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
                email: (j.user && j.user.email) || "" };
    gravarSessao(s); return s;
  }
  async function auth(caminho, corpo) {
    let r;
    try {
      r = await fetch(BASE + "/auth/v1/" + caminho, { method: "POST",
        headers: { apikey: CHAVE, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    } catch { throw erro("REDE"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw erro(caminho.startsWith("token") ? "LOGIN_INVALIDO" : "REDE");
    return j;
  }
  let renovando = null;
  async function tokenValido() {
    const s = lerSessao();
    if (!s) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    if (!renovando) renovando = auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })
      .then((j) => guardar({ ...j, user: j.user || { email: s.email } }).access_token)
      .catch(() => { gravarSessao(null); return null; })
      .finally(() => { renovando = null; });
    return renovando;
  }

  // ---------------- chamadas ao banco (funções RPC) ----------------
  async function rpc(fn, args) {
    if (!CONFIGURADO) throw erro("NAO_CONFIGURADO");
    const h = { apikey: CHAVE, "Content-Type": "application/json" };
    const tok = await tokenValido();
    if (tok) h.Authorization = "Bearer " + tok;
    let r;
    try { r = await fetch(BASE + "/rest/v1/rpc/" + fn, { method: "POST", headers: h, body: JSON.stringify(args || {}) }); }
    catch { throw erro("REDE"); }
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = String((data && data.message) || "");
      if (r.status === 401 && tok) { gravarSessao(null); throw erro("SESSAO_EXPIRADA"); }
      const m = msg.match(/^([A-Z_]{4,})(?::\s*(.*))?$/);
      if (m && MENSAGENS[m[1]]) throw erro(m[1], m[2]);
      throw erro("REDE");
    }
    return data;
  }

  // envio de imagem para o Storage (bucket "eventos")
  async function enviarArquivo(caminho, arquivo) {
    const tok = await tokenValido();
    if (!tok) throw erro("SESSAO_EXPIRADA");
    let r;
    try {
      r = await fetch(BASE + "/storage/v1/object/eventos/" + caminho, { method: "POST",
        headers: { apikey: CHAVE, Authorization: "Bearer " + tok, "Content-Type": arquivo.type || "application/octet-stream", "x-upsert": "true" },
        body: arquivo });
    } catch { throw erro("REDE"); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const e = new Error("Não foi possível enviar a imagem. " + (j.message || j.error || "")); e.codigo = "UPLOAD"; throw e;
    }
    return BASE + "/storage/v1/object/public/eventos/" + caminho;
  }

  window.API = {
    CONFIGURADO, rpc, enviarArquivo,
    sessao: lerSessao,
    async entrar(email, senha) { return guardar(await auth("token?grant_type=password", { email, password: senha })); },
    async sair() {
      const tok = await tokenValido().catch(() => null);
      gravarSessao(null);
      if (tok) fetch(BASE + "/auth/v1/logout", { method: "POST", headers: { apikey: CHAVE, Authorization: "Bearer " + tok } }).catch(() => {});
    },
    async recuperarSenha(email) {
      return auth("recover", { email, redirect_to: location.href.split("#")[0] });
    },
    // links de convite / recuperação de senha do Supabase chegam com o token no endereço (#access_token=…)
    async sessaoDoLink() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (h.get("error_description")) { history.replaceState(null, "", location.pathname + location.search); return { erro: h.get("error_description") }; }
      if (!h.get("access_token")) return null;
      const s = guardar({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"),
                          expires_in: Number(h.get("expires_in")) || 3600, user: { email: "" } });
      history.replaceState(null, "", location.pathname + location.search);
      try {
        const r = await fetch(BASE + "/auth/v1/user", { headers: { apikey: CHAVE, Authorization: "Bearer " + s.access_token } });
        const u = await r.json(); s.email = u.email || ""; gravarSessao(s);
      } catch {}
      return { tipo: h.get("type") || "login" };
    },
    async trocarSenha(nova) {
      const tok = await tokenValido();
      if (!tok) throw erro("SESSAO_EXPIRADA");
      const r = await fetch(BASE + "/auth/v1/user", { method: "PUT",
        headers: { apikey: CHAVE, Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ password: nova }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error("Não foi possível trocar a senha. " + (j.msg || j.message || "")); }
      return true;
    },
  };

  // ---------------- utilitários ----------------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const urlSegura = (u) => (/^(https?:)?\/\//i.test(String(u || "")) || /^[\w./-]+$/.test(String(u || ""))) ? String(u) : "";
  window.UTIL = {
    esc, urlSegura,
    $: (id) => document.getElementById(id),
    param: (k) => new URLSearchParams(location.search).get(k),
    dataHora: (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "",
    hora: (iso) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "",
    dataCurta(dia) {
      if (!dia) return "";
      const [a, m, d] = String(dia).slice(0, 10).split("-").map(Number), dt = new Date(a, m - 1, d);
      return dt.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
    },
    dataLonga(dia) {
      if (!dia) return "Sem data";
      const [a, m, d] = String(dia).slice(0, 10).split("-").map(Number);
      const t = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
      return t.charAt(0).toUpperCase() + t.slice(1);
    },
    formataCodigo: (c) => String(c || "").replace(/(.{5})(?=.)/g, "$1-"),
    numero: (n) => (n === null || n === undefined || n === "") ? "" : String(Number(n)).replace(".", ","),
    digitos: (s) => String(s || "").replace(/\D/g, ""),
    // aplica a cor do evento em toda a página
    tema(cor) {
      if (cor && /^#[0-9a-f]{6}$/i.test(cor)) document.documentElement.style.setProperty("--cor", cor);
    },
    mascaraTelefone(input) {
      input.addEventListener("input", (e) => {
        const d = e.target.value.replace(/\D/g, "").slice(0, 11);
        e.target.value = d.length > 10 ? `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
                       : d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`
                       : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}` : d;
      });
    },
    // desenha o QR num canvas (nítido, bom para baixar e imprimir)
    desenhaQR(canvas, texto, tamanho = 280) {
      const qr = qrcode(0, "M"); qr.addData(texto); qr.make();
      const n = qr.getModuleCount(), margem = 4, total = n + margem * 2;
      const escala = Math.max(2, Math.floor(tamanho / total));
      canvas.width = canvas.height = total * escala;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
        if (qr.isDark(r, c)) ctx.fillRect((c + margem) * escala, (r + margem) * escala, escala, escala);
    },
    qrDataUrl(texto, tamanho = 300) { const c = document.createElement("canvas"); UTIL.desenhaQR(c, texto, tamanho); return c.toDataURL("image/png"); },
    baixarCSV(nome, linhas) {
      const csv = "﻿" + linhas.map((l) => l.map((v) => {
        let s = String(v ?? "");
        if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmulas ao abrir no Excel
        return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(";")).join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    // endereço base do site (para montar links de inscrição, presença etc.)
    base: () => location.href.split("?")[0].split("#")[0].replace(/[^/]*$/, ""),
  };
})();
