/* Equipe — caderno compartilhado da equipe (não filtra pela loja atual,
   ao contrário do resto do app).

   Um caderno com divisórias: cada loja cadastrada é uma divisória, e o
   CRM é mais uma. Em cada página, um bloco por pessoa (Fred, Laura,
   Manu…) com uma LISTA de linhas — cada linha é uma demanda:
     { id, texto, inicio, fim, feitoEm, arquivadoEm }
   - data: só `inicio` = ação pontual (um dia); `inicio` + `fim` = período;
   - ☐ marca como feita (`feitoEm`) → texto riscado + botão "Arquivar";
   - arquivar (`arquivadoEm`) tira a linha da página e manda pra
     "Arquivados" (expansível, no pé da página), de onde dá pra restaurar.
   Divisória: número = linhas abertas (não arquivadas); balão acima =
   quem tem demanda pendente (não feita) naquela loja.

   Salva sozinho (doc único `config/cadernoEquipe`, ver
   store.getCadernoEquipe / saveItensCaderno), uma lista por pessoa —
   duas pessoas editando blocos diferentes não se atropelam. A 1ª versão
   guardava um texto corrido por pessoa (`secoes`); na leitura ele vira
   uma linha por quebra de linha, e passa a ser gravado no formato novo
   na primeira edição.

   Responsáveis: lista global (todas as divisórias), em `config/equipe`
   — clicar no nome abre nome/e-mail/telefone/função/cor; "+ responsável"
   cadastra outro. Cada um tem uma `chave` fixa (Fred/Laura/Manu pros
   que já existiam) que é onde as linhas dele ficam guardadas, então
   renomear não perde nada. Enquanto ninguém editar, a equipe é a padrão
   (Fred, Laura, Manu) e nada é gravado. */

import { store } from "../data/store.js";
import { esc } from "../ui/dom.js";
import { RESPONSAVEIS_FIXOS, corDe } from "../data/funil.js";
import { openModal, fieldText, readValue } from "../ui/modal.js";

const SECAO_CRM = "crm";
const ORDEM_EQUIPE = ["Fred", "Laura", "Manu"];
const LS_ABA = "2v-equipe-aba";
const ESPERA_SALVAR_MS = 700;
const CORES = [
  { valor: "blue", nome: "Azul" }, { valor: "violet", nome: "Roxo" }, { valor: "green", nome: "Verde" },
  { valor: "amber", nome: "Amarelo" }, { valor: "teal", nome: "Turquesa" }, { valor: "red", nome: "Vermelho" },
  { valor: "gray", nome: "Cinza" },
];

function lerAba() { try { return localStorage.getItem(LS_ABA) || ""; } catch { return ""; } }
function gravarAba(id) { try { localStorage.setItem(LS_ABA, id); } catch { /* sem storage, tudo bem */ } }
function hojeISO() {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}
function novoId() { return `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
function dm(iso) { const [, m, d] = iso.split("-"); return `${d}/${m}`; }
function dma(iso) { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a.slice(2)}`; }
function textoData(it) {
  if (!it.inicio) return "";
  if (!it.fim || it.fim === it.inicio) return dm(it.inicio);
  return `${dm(it.inicio)} – ${dm(it.fim)}`;
}
// atrasada: não feita e a data final (ou a pontual) já passou
function atrasada(it) {
  const limite = it.fim || it.inicio;
  return !it.feitoEm && limite && limite < hojeISO();
}

export async function renderEquipe(app) {
  const [lojas, bruto, equipeSalva] = await Promise.all([store.listLojas(), store.getCadernoEquipe(), store.getEquipe()]);
  let equipe = equipeSalva.length
    ? equipeSalva
    : [...ORDEM_EQUIPE, ...RESPONSAVEIS_FIXOS.filter((m) => !ORDEM_EQUIPE.includes(m))]
      .map((n) => ({ chave: n, nome: n, email: "", telefone: "", funcao: "", cor: corDe(n) }));
  const membroDe = (chave) => equipe.find((m) => m.chave === chave);
  const nomeDe = (chave) => membroDe(chave)?.nome || chave;
  const corDoMembro = (chave) => membroDe(chave)?.cor || corDe(chave);
  const secoes = [
    ...[...lojas].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((l) => ({ id: l.id, nome: l.nome })),
    { id: SECAO_CRM, nome: "CRM" },
  ];
  // modelo em memória: itens[secao][membro] = lista (fonte da verdade da tela)
  const itens = {};
  for (const s of secoes) {
    itens[s.id] = {};
    const novos = bruto.itens?.[s.id] || {};
    const antigos = bruto.secoes?.[s.id] || {};
    for (const m of new Set([...Object.keys(novos), ...Object.keys(antigos)])) {
      itens[s.id][m] = Array.isArray(novos[m])
        ? novos[m]
        : String(antigos[m] || "").split("\n").map((t) => t.trim()).filter(Boolean)
          .map((texto) => ({ id: novoId(), texto, inicio: "", fim: "", feitoEm: "", arquivadoEm: "" }));
    }
  }

  let atual = secoes.find((s) => s.id === lerAba()) ? lerAba() : secoes[0].id;
  let arquivadosAbertos = false;
  const podeEditar = document.body.classList.contains("is-editor");

  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Equipe</h1>
        <div class="page-sub">Caderno da equipe · uma divisória por loja, uma linha por demanda</div>
      </div>
      <div class="caderno-salvo muted" id="caderno-salvo" aria-live="polite"></div>
    </div>
    <div class="caderno">
      <div class="caderno-abas" role="tablist" id="caderno-abas"></div>
      <div class="caderno-pagina" id="caderno-pagina"></div>
    </div>
  `;
  const abas = app.querySelector("#caderno-abas");
  const pagina = app.querySelector("#caderno-pagina");
  const aviso = app.querySelector("#caderno-salvo");

  // chaves na ordem da equipe + quem tem linha guardada mas saiu da lista
  function membros(secaoId) {
    const chaves = equipe.map((m) => m.chave);
    const extras = Object.keys(itens[secaoId] || {}).filter((m) => !chaves.includes(m) && (itens[secaoId][m] || []).length);
    return [...chaves, ...extras];
  }
  const lista = (secao, membro) => (itens[secao][membro] ||= []);
  const abertos = (secao, membro) => lista(secao, membro).filter((it) => !it.arquivadoEm && it.texto.trim());

  /* ---------- divisórias ---------- */
  function desenharAbas() {
    abas.innerHTML = secoes.map((s) => {
      const n = membros(s.id).reduce((t, m) => t + abertos(s.id, m).length, 0);
      const comPendencia = membros(s.id).filter((m) => abertos(s.id, m).some((it) => !it.feitoEm));
      const balao = comPendencia.length
        ? `<span class="caderno-balao" title="Demandas pendentes: ${esc(comPendencia.map(nomeDe).join(", "))}">${comPendencia.map((m) => `<span class="caderno-balao-nome"><span class="pp-cor-dot pp-cor-dot--${corDoMembro(m)}"></span>${esc(nomeDe(m))}</span>`).join("")}</span>`
        : `<span class="caderno-balao caderno-balao--vazio"></span>`;
      return `<div class="caderno-aba-col${s.id === SECAO_CRM ? " caderno-aba-col--crm" : ""}">
        ${balao}
        <button type="button" role="tab" class="caderno-aba${s.id === atual ? " active" : ""}" data-secao="${esc(s.id)}" aria-selected="${s.id === atual}">
          ${esc(s.nome)}${n ? `<span class="caderno-aba-n">${n}</span>` : ""}
        </button>
      </div>`;
    }).join("");
  }

  /* ---------- página ---------- */
  function itemHtml(it) {
    const data = textoData(it);
    return `<div class="cad-item${it.feitoEm ? " cad-item--feito" : ""}${atrasada(it) ? " cad-item--atrasada" : ""}" data-item="${esc(it.id)}">
      <input type="checkbox" class="cad-check" ${it.feitoEm ? "checked" : ""} ${podeEditar ? "" : "disabled"} title="${it.feitoEm ? `Feita em ${dma(it.feitoEm)} — desmarcar` : "Marcar como feita"}" aria-label="Feita">
      <textarea class="caderno-texto cad-texto" rows="1" ${podeEditar ? "" : "readonly"}>${esc(it.texto)}</textarea>
      <button type="button" class="cad-data${data ? " cad-data--ok" : ""}" ${podeEditar ? "" : "disabled"} title="${data ? "Alterar data" : "Pôr data (um dia ou período)"}">${data ? esc(data) : "+ data"}</button>
      ${it.feitoEm && podeEditar ? `<button type="button" class="cad-arquivar" title="Arquivar esta linha">Arquivar</button>` : ""}
    </div>`;
  }
  function novoHtml() {
    return podeEditar
      ? `<div class="cad-item cad-item--novo"><span class="cad-check-vazio"></span><textarea class="caderno-texto cad-texto" rows="1" placeholder="Nova linha…"></textarea></div>`
      : "";
  }

  function arquivadosHtml(s) {
    const arq = membros(s.id).flatMap((m) => lista(s.id, m).filter((it) => it.arquivadoEm).map((it) => ({ ...it, membro: m })))
      .sort((a, b) => (b.arquivadoEm || "").localeCompare(a.arquivadoEm || ""));
    if (!arq.length) return "";
    return `<div class="cad-arq">
      <button type="button" class="cad-arq-toggle" aria-expanded="${arquivadosAbertos}">
        ${arquivadosAbertos ? "▾" : "▸"} Arquivados <span class="caderno-aba-n">${arq.length}</span>
      </button>
      ${arquivadosAbertos ? `<div class="cad-arq-lista">
        ${arq.map((it) => `<div class="cad-arq-item" data-membro="${esc(it.membro)}" data-item="${esc(it.id)}">
          <span class="cad-arq-quem"><span class="pp-cor-dot pp-cor-dot--${corDoMembro(it.membro)}"></span>${esc(nomeDe(it.membro))}</span>
          <span class="cad-arq-texto">${esc(it.texto)}</span>
          <span class="cad-arq-datas">${textoData(it) ? `${esc(textoData(it))} · ` : ""}concluída em ${esc(dma(it.feitoEm || it.arquivadoEm))}</span>
          ${podeEditar ? `<button type="button" class="cad-restaurar" title="Voltar pra página">Restaurar</button>` : ""}
        </div>`).join("")}
      </div>` : ""}
    </div>`;
  }

  function desenharPagina() {
    const s = secoes.find((x) => x.id === atual);
    pagina.innerHTML = `
      <h2 class="caderno-titulo">${esc(s.nome)}</h2>
      ${membros(s.id).map((m) => `
        <div class="caderno-linha" data-membro="${esc(m)}">
          <div class="caderno-nome">${membroDe(m) && podeEditar
            ? `<button type="button" class="caderno-nome-btn" data-editar-membro="${esc(m)}" title="Editar ${esc(nomeDe(m))}"><span class="pp-cor-dot pp-cor-dot--${corDoMembro(m)}"></span>${esc(nomeDe(m))}</button>`
            : `<span class="pp-cor-dot pp-cor-dot--${corDoMembro(m)}"></span>${esc(nomeDe(m))}`}</div>
          <div class="cad-itens">
            ${lista(s.id, m).filter((it) => !it.arquivadoEm).map(itemHtml).join("")}
            ${novoHtml()}
          </div>
        </div>`).join("")}
      ${podeEditar ? `<div class="cad-add-membro-wrap"><button type="button" class="cad-add-membro" data-novo-membro>+ responsável</button></div>` : ""}
      ${arquivadosHtml(s)}
    `;
    pagina.querySelectorAll(".cad-texto").forEach(ajustarAltura);
  }

  function ajustarAltura(ta) {
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }

  /* ---------- salvamento automático (uma lista por pessoa) ---------- */
  const pendentes = new Map(); // "secao|membro" → timer
  async function salvar(secao, membro) {
    const chave = `${secao}|${membro}`;
    clearTimeout(pendentes.get(chave));
    pendentes.delete(chave);
    aviso.textContent = "Salvando…";
    const limpa = lista(secao, membro).filter((it) => it.texto.trim());
    try {
      await store.saveItensCaderno(secao, membro, limpa);
      if (!pendentes.size) aviso.textContent = "Tudo salvo";
    } catch (err) {
      aviso.textContent = "Não foi possível salvar — tente de novo";
      throw err;
    }
  }
  function agendar(secao, membro, imediato = false) {
    const chave = `${secao}|${membro}`;
    clearTimeout(pendentes.get(chave));
    if (imediato) return salvar(secao, membro);
    pendentes.set(chave, setTimeout(() => salvar(secao, membro), ESPERA_SALVAR_MS));
    aviso.textContent = "Editando…";
  }
  function salvarPendentes() {
    for (const chave of [...pendentes.keys()]) {
      const [secao, membro] = chave.split("|");
      salvar(secao, membro);
    }
  }

  function contexto(el) {
    const membro = el.closest(".caderno-linha")?.dataset.membro;
    const linha = el.closest(".cad-item");
    const it = linha?.dataset.item ? lista(atual, membro).find((x) => x.id === linha.dataset.item) : null;
    return { membro, linha, it };
  }

  // transforma a linha "Nova linha…" numa linha de verdade e põe outra vazia embaixo
  function promoverNovo(linha, membro, texto) {
    const it = { id: novoId(), texto, inicio: "", fim: "", feitoEm: "", arquivadoEm: "" };
    lista(atual, membro).push(it);
    const ta = linha.querySelector(".cad-texto");
    const tmp = document.createElement("div");
    tmp.innerHTML = itemHtml(it);
    const real = tmp.firstElementChild;
    linha.replaceWith(real);
    const taReal = real.querySelector(".cad-texto");
    taReal.value = ta.value;
    real.insertAdjacentHTML("afterend", novoHtml());
    taReal.focus();
    taReal.setSelectionRange(taReal.value.length, taReal.value.length);
    ajustarAltura(taReal);
    return { it, real };
  }

  pagina.addEventListener("input", (e) => {
    const ta = e.target.closest(".cad-texto");
    if (!ta || !podeEditar) return;
    ajustarAltura(ta);
    const { membro, linha, it } = contexto(ta);
    if (!it) {
      if (!ta.value.trim()) return;
      promoverNovo(linha, membro, ta.value);
    } else {
      it.texto = ta.value;
    }
    agendar(atual, membro);
    desenharAbas();
  });

  pagina.addEventListener("keydown", (e) => {
    const ta = e.target.closest(".cad-texto");
    if (!ta || !podeEditar) return;
    const { membro, linha, it } = contexto(ta);
    // Enter = próxima linha (Shift+Enter quebra dentro da mesma)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const prox = linha.nextElementSibling?.querySelector(".cad-texto");
      if (it && prox) prox.focus();
    }
    // Backspace numa linha vazia apaga a linha e volta pra de cima
    if (e.key === "Backspace" && it && !ta.value) {
      e.preventDefault();
      const ant = linha.previousElementSibling?.querySelector(".cad-texto");
      itens[atual][membro] = lista(atual, membro).filter((x) => x !== it);
      linha.remove();
      agendar(atual, membro, true);
      desenharAbas();
      if (ant) { ant.focus(); ant.setSelectionRange(ant.value.length, ant.value.length); }
    }
  });

  pagina.addEventListener("focusout", (e) => {
    const ta = e.target.closest(".cad-texto");
    if (!ta) return;
    const { membro, linha, it } = contexto(ta);
    if (it && !ta.value.trim()) {
      itens[atual][membro] = lista(atual, membro).filter((x) => x !== it);
      linha.remove();
      agendar(atual, membro, true);
      desenharAbas();
      return;
    }
    if (pendentes.has(`${atual}|${membro}`)) salvar(atual, membro);
  });

  pagina.addEventListener("change", (e) => {
    const cb = e.target.closest(".cad-check");
    if (!cb) return;
    const { membro, it } = contexto(cb);
    if (!it) return;
    it.feitoEm = cb.checked ? hojeISO() : "";
    agendar(atual, membro, true);
    desenharAbas();
    desenharPagina();
  });

  pagina.addEventListener("click", (e) => {
    const bMembro = e.target.closest("[data-editar-membro]");
    if (bMembro) return abrirMembro(membroDe(bMembro.dataset.editarMembro));
    if (e.target.closest("[data-novo-membro]")) return abrirMembro(null);
    if (e.target.closest(".cad-arq-toggle")) {
      arquivadosAbertos = !arquivadosAbertos;
      return desenharPagina();
    }
    const rest = e.target.closest(".cad-restaurar");
    if (rest) {
      const row = rest.closest(".cad-arq-item");
      const it = lista(atual, row.dataset.membro).find((x) => x.id === row.dataset.item);
      if (it) { it.arquivadoEm = ""; agendar(atual, row.dataset.membro, true); desenharAbas(); desenharPagina(); }
      return;
    }
    const arq = e.target.closest(".cad-arquivar");
    if (arq) {
      const { membro, it } = contexto(arq);
      if (it) { it.arquivadoEm = hojeISO(); agendar(atual, membro, true); desenharAbas(); desenharPagina(); }
      return;
    }
    const bData = e.target.closest(".cad-data");
    if (bData) {
      const { membro, it } = contexto(bData);
      if (it) abrirData(bData, membro, it);
    }
  });

  /* ---------- data da linha: um dia (só início) ou período ---------- */
  let pop = null;
  function fecharData() { pop?.remove(); pop = null; }
  function abrirData(botao, membro, it) {
    fecharData();
    pop = document.createElement("div");
    pop.className = "cad-pop";
    pop.innerHTML = `
      <div class="cad-pop-modos seg-toggle">
        <button type="button" data-modo="dia" class="${it.fim && it.fim !== it.inicio ? "" : "active"}">Um dia</button>
        <button type="button" data-modo="periodo" class="${it.fim && it.fim !== it.inicio ? "active" : ""}">Período</button>
      </div>
      <label class="cad-pop-campo"><span data-rot-ini>${it.fim && it.fim !== it.inicio ? "Início" : "Dia"}</span><input type="date" class="input" data-ini value="${esc(it.inicio || "")}"></label>
      <label class="cad-pop-campo" data-bloco-fim ${it.fim && it.fim !== it.inicio ? "" : "hidden"}><span>Término</span><input type="date" class="input" data-fim value="${esc(it.fim || "")}"></label>
      <div class="cad-pop-acoes">
        <button type="button" class="btn btn-sm btn-ghost" data-limpar>Tirar data</button>
        <button type="button" class="btn btn-sm btn-primary" data-ok>OK</button>
      </div>`;
    document.body.appendChild(pop);
    const r = botao.getBoundingClientRect();
    pop.style.top = `${window.scrollY + r.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.right - pop.offsetWidth, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8))}px`;
    let modo = it.fim && it.fim !== it.inicio ? "periodo" : "dia";
    const $ = (s) => pop.querySelector(s);
    pop.addEventListener("click", (e) => {
      const bm = e.target.closest("[data-modo]");
      if (bm) {
        modo = bm.dataset.modo;
        pop.querySelectorAll("[data-modo]").forEach((b) => b.classList.toggle("active", b === bm));
        $("[data-bloco-fim]").hidden = modo !== "periodo";
        $("[data-rot-ini]").textContent = modo === "periodo" ? "Início" : "Dia";
        return;
      }
      if (e.target.closest("[data-limpar]")) {
        it.inicio = ""; it.fim = "";
      } else if (e.target.closest("[data-ok]")) {
        let ini = $("[data-ini]").value, fim = modo === "periodo" ? $("[data-fim]").value : "";
        if (ini && fim && fim < ini) [ini, fim] = [fim, ini];
        if (!ini && fim) { ini = fim; fim = ""; }
        it.inicio = ini; it.fim = fim === ini ? "" : fim;
      } else return;
      fecharData();
      agendar(atual, membro, true);
      desenharPagina();
    });
  }
  const fora = (e) => { if (pop && !e.composedPath().includes(pop) && !e.target.closest?.(".cad-data")) fecharData(); };
  document.addEventListener("mousedown", fora);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharData(); });
  window.addEventListener("hashchange", () => { fecharData(); salvarPendentes(); document.removeEventListener("mousedown", fora); }, { once: true });

  /* ---------- responsáveis (nome, contato, cor) ---------- */
  const temLinhas = (chave) => secoes.some((s) => (itens[s.id][chave] || []).some((it) => it.texto.trim()));
  function abrirMembro(m) {
    const novo = !m;
    openModal({
      title: novo ? "Novo responsável" : `Editar ${m.nome}`,
      subtitle: novo ? "Aparece em todas as divisórias do caderno" : temLinhas(m.chave) ? "Pra remover da equipe, as linhas dessa pessoa precisam ser apagadas antes" : "",
      submitLabel: novo ? "Adicionar" : "Salvar",
      bodyHtml: `
        ${fieldText("nome", "Nome", { required: true, value: m?.nome || "" })}
        <div class="field-2col">
          ${fieldText("email", "E-mail de contato", { type: "email", value: m?.email || "", placeholder: "nome@exemplo.com" })}
          ${fieldText("telefone", "Telefone", { value: m?.telefone || "", inputmode: "tel" })}
        </div>
        ${fieldText("funcao", "Função / observação", { value: m?.funcao || "", placeholder: "Ex.: parcerias Zona Sul" })}
        <div class="field">
          <label>Cor</label>
          <div class="cad-cores">
            ${CORES.map((c) => `<label class="cad-cor" title="${c.nome}"><input type="radio" name="cor" value="${c.valor}" ${(m?.cor || "blue") === c.valor ? "checked" : ""}><span class="pp-cor-dot pp-cor-dot--${c.valor}"></span></label>`).join("")}
          </div>
        </div>
      `,
      // só dá pra remover quem não tem nenhuma linha (aberta ou arquivada)
      ...(novo || temLinhas(m.chave) ? {} : {
        onDelete: async () => {
          equipe = equipe.filter((x) => x.chave !== m.chave);
          await store.saveEquipe(equipe);
          desenharAbas(); desenharPagina();
        },
        deleteLabel: "Remover",
        deleteConfirm: `Tirar ${m.nome} da equipe?`,
      }),
      onSubmit: async (form) => {
        const dados = {
          nome: readValue(form, "nome"),
          email: readValue(form, "email"),
          telefone: readValue(form, "telefone"),
          funcao: readValue(form, "funcao"),
          cor: form.querySelector("input[name=cor]:checked")?.value || "gray",
        };
        if (!dados.nome) throw new Error("Informe o nome.");
        if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) throw new Error("Esse e-mail não parece válido.");
        if (equipe.some((x) => x !== m && x.nome.toLowerCase() === dados.nome.toLowerCase())) throw new Error(`Já existe alguém chamado ${dados.nome} na equipe.`);
        const lista = novo
          ? [...equipe, { chave: `m${Date.now().toString(36)}`, ...dados }]
          : equipe.map((x) => (x.chave === m.chave ? { ...x, ...dados } : x));
        await store.saveEquipe(lista);
        equipe = lista;
        desenharAbas(); desenharPagina();
      },
    });
  }

  abas.addEventListener("click", (e) => {
    const b = e.target.closest("[data-secao]");
    if (!b || b.dataset.secao === atual) return;
    salvarPendentes();
    fecharData();
    atual = b.dataset.secao;
    arquivadosAbertos = false;
    gravarAba(atual);
    desenharAbas();
    desenharPagina();
  });

  desenharAbas();
  desenharPagina();
}
