/* Cadastro de Parceiros — negócios que já fecharam parceria (têm cupom),
   em formato de planilha: coluna numerada, colunas ordenáveis pelo
   cabeçalho e texto quebrando linha (a tabela não alarga). Clique na
   linha abre o detalhe do parceiro (dados + Base de Dados). Campanhas
   (ehCampanha) têm tela própria e ficam fora daqui. */

import { store } from "../data/store.js";
import { esc } from "../ui/dom.js";
import { badge } from "../ui/badges.js";
import { cupomEm50, chaveCupom } from "../util/cupom.js";
import { abrirNovoParceiro, abrirEditarParceiro } from "./cadastros.js";
import { acoesLaterais } from "../ui/acoes-laterais.js";
import { openModal, fieldText, readValue } from "../ui/modal.js";

const STATUS = ["Ativo", "Pausado", "Vencido"];
const COR_STATUS = { Ativo: "green", Pausado: "amber", Vencido: "red" };

// Ativo / Pausado (manual) / Vencido (vigência já passou)
function statusExibido(p) {
  if (p.statusCupom === "Pausado") return "Pausado";
  const hoje = new Date().toISOString().slice(0, 10);
  if (p.dataVencimento && p.dataVencimento < hoje) return "Vencido";
  return "Ativo";
}

export async function renderParceiros(app) {
  const [todos, grupos] = await Promise.all([
    store.listParceirosFechados(),
    store.listGrupos(),
  ]);
  const parceiros = todos.filter((p) => !p.ehCampanha);

  let busca = "";
  let filtroStatus = "Todos";
  const ordem = { chave: "cupom", dir: "asc" };

  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Parceiros</h1>
        <div class="page-sub" id="contador">${parceiros.length} parceiros com cupom</div>
      </div>
      <div class="toolbar edit-only">
        <button class="btn btn-primary" data-act="novo">+ Novo parceiro</button>
      </div>
    </div>

    <div class="toolbar" style="margin-bottom:12px; gap:10px">
      <input class="input" id="busca" type="search" placeholder="Buscar por empresa, cupom, responsável ou contato…" style="flex:1;min-width:200px" />
    </div>
    <div class="filter-row" id="filtros">
      ${["Todos", ...STATUS].map((v) => `<button class="chip ${v === "Todos" ? "active" : ""}" data-status="${esc(v)}">${esc(v)}</button>`).join("")}
    </div>

    <div class="sheet-wrap">
      <table class="sheet" id="tabela-parceiros">
        <colgroup>
          <col style="width:44px"><col style="width:19%"><col style="width:20%"><col style="width:12%">
          <col style="width:15%"><col><col style="width:96px">
        </colgroup>
        <thead>
          <tr>
            <th class="sheet-n">#</th>
            <th data-sort="tipo">Tipo/Perfil</th>
            <th data-sort="empresa">Empresa</th>
            <th data-sort="cupom">Cupom</th>
            <th data-sort="responsavel">Responsável</th>
            <th data-sort="contato">Contato</th>
            <th data-sort="status">Status</th>
          </tr>
        </thead>
        <tbody id="lista"></tbody>
      </table>
    </div>
  `;

  const lista = app.querySelector("#lista");
  const lado = acoesLaterais(app.querySelector(".sheet-wrap"), lista, {
    botoes: [{ acao: "editar", icone: "✎", titulo: "Editar parceiro" }],
    onAcao: (acao, id) => {
      const p = parceiros.find((x) => x.id === id);
      if (p && acao === "editar") abrirEditarParceiro(p);
    },
  });

  function valorOrdem(p) {
    switch (ordem.chave) {
      case "tipo": return `${p.tipo || ""} ${p.tipoDetalhe || ""}`.trim().toLowerCase();
      case "empresa": return (p.nome || "").toLowerCase();
      case "cupom": return (p.cupom || "").toLowerCase();
      case "responsavel": return (p.responsavel || "").toLowerCase();
      case "contato": return (p.contato || "").toLowerCase();
      case "status": return String(STATUS.indexOf(statusExibido(p)));
      default: return "";
    }
  }

  function desenhar() {
    const termo = busca.trim().toLowerCase();
    const mul = ordem.dir === "asc" ? 1 : -1;
    const arr = parceiros.filter((p) => {
      const okBusca = !termo
        || (p.nome || "").toLowerCase().includes(termo)
        || (p.cupom || "").toLowerCase().includes(termo)
        || (p.responsavel || "").toLowerCase().includes(termo)
        || (p.contato || "").toLowerCase().includes(termo);
      const okStatus = filtroStatus === "Todos" || statusExibido(p) === filtroStatus;
      return okBusca && okStatus;
    }).sort((a, b) => {
      const va = valorOrdem(a), vb = valorOrdem(b);
      // vazios sempre no fim, em qualquer direção
      if (!va !== !vb) return va ? -1 : 1;
      return va.localeCompare(vb, "pt-BR") * mul || (a.nome || "").localeCompare(b.nome || "", "pt-BR");
    });

    lado.limpar();
    lista.innerHTML = arr.length
      ? arr.map((p, i) => row(p, i + 1, grupos)).join("")
      : `<tr><td colspan="7" class="empty">Nenhum parceiro encontrado.</td></tr>`;
    app.querySelector("#contador").textContent = `${arr.length} de ${parceiros.length} parceiros com cupom`;
    app.querySelectorAll("#tabela-parceiros th[data-sort]").forEach((th) => {
      th.classList.toggle("sort-active", th.dataset.sort === ordem.chave);
      th.dataset.sortDir = th.dataset.sort === ordem.chave ? ordem.dir : "";
    });
  }
  desenhar();

  app.querySelector("#busca").addEventListener("input", (e) => { busca = e.target.value; desenhar(); });
  app.querySelector("#tabela-parceiros thead").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (!th) return;
    if (ordem.chave === th.dataset.sort) ordem.dir = ordem.dir === "asc" ? "desc" : "asc";
    else { ordem.chave = th.dataset.sort; ordem.dir = "asc"; }
    desenhar();
  });
  app.querySelector("#filtros").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    filtroStatus = chip.dataset.status;
    app.querySelectorAll("#filtros .chip").forEach((c) => c.classList.toggle("active", c === chip));
    desenhar();
  });

  app.querySelector(".page-head .toolbar").addEventListener("click", (e) => {
    if (e.target.closest("[data-act='novo']")) abrirNovoParceiro();
  });

  lista.addEventListener("click", async (e) => {
    const tr = e.target.closest("tr[data-id]");
    const p = parceiros.find((x) => x.id === tr?.dataset.id);
    if (!p) return;
    const btStatus = e.target.closest("[data-action='status']");
    if (btStatus) return alternarStatus(p, parceiros);
    if (e.target.closest("a, button")) return;
    location.hash = `#/parceiro/${p.id}`;
  });
}

/* Pausar / Reativar fica escondido no próprio status: passar o mouse
   em "Ativo" mostra "Pausar"; em "Pausado" ou "Vencido", "Reativar".
   Vale pra todo mundo que compartilha o mesmo código de cupom (mesmo
   padrão de "cuponsIrmaos" de ficha-parceiro.js). Reativar um cupom
   vencido pede a nova data de vencimento — senão ele continuaria
   vencido. */
async function alternarStatus(p, parceiros) {
  const irmaos = parceiros.filter((x) => chaveCupom(x) === chaveCupom(p));
  const status = statusExibido(p);
  const salvar = async (campos) => {
    await Promise.all(irmaos.map((x) => store.updateParceiro(x.id, campos)));
    window.dispatchEvent(new CustomEvent("data-changed"));
  };
  if (status === "Ativo") return salvar({ statusCupom: "Pausado" });
  const hoje = new Date().toISOString().slice(0, 10);
  if (!(p.dataVencimento && p.dataVencimento < hoje)) return salvar({ statusCupom: "Ativo" });
  openModal({
    title: `Reativar cupom ${(p.cupom || "").toUpperCase()}`,
    submitLabel: "Reativar",
    bodyHtml: `
      <p class="muted" style="margin-top:0">O cupom venceu em ${p.dataVencimento.split("-").reverse().join("/")}. Escolha até quando ele vale agora (deixe em branco pra não ter vencimento).</p>
      ${fieldText("dataVencimento", "Novo vencimento", { type: "date", value: "" })}
    `,
    onSubmit: async (form) => {
      const nova = readValue(form, "dataVencimento");
      if (nova && nova < hoje) throw new Error("A nova data já passou — escolha uma data a partir de hoje.");
      await salvar({ statusCupom: "Ativo", dataVencimento: nova });
    },
  });
}

function row(p, n, grupos) {
  const status = statusExibido(p);
  const classesCupom = ["pr-col-cupom", cupomEm50(p, grupos) ? "cupom-codigo--50" : "", status !== "Ativo" ? "cupom-pausado" : ""].filter(Boolean).join(" ");
  const acaoStatus = status === "Ativo" ? "Pausar" : "Reativar";
  return `<tr class="sheet-row clickable" data-id="${esc(p.id)}">
    <td class="sheet-n">${n}</td>
    <td>${p.tipo ? `<strong>${esc(p.tipo)}</strong>` : `<span class="pr-col-vazio">—</span>`}${p.tipoDetalhe ? `<div class="sheet-sub">${esc(p.tipoDetalhe)}</div>` : ""}</td>
    <td>${esc(p.nome || "—")}</td>
    <td>${p.cupom ? `<span class="${classesCupom}">${esc(p.cupom.toUpperCase())}</span>` : `<span class="pr-col-vazio">—</span>`}</td>
    <td>${esc(p.responsavel || "—")}</td>
    <td>${esc(p.contato || "—")}</td>
    <td>
      <span class="status-acao">
        <span class="status-acao-badge">${badge(status, COR_STATUS[status])}</span>
        <button type="button" class="status-acao-btn status-acao-btn--${status === "Ativo" ? "pausar" : "reativar"} edit-only" data-action="status" title="${acaoStatus} cupom">${acaoStatus}</button>
      </span>
    </td>
  </tr>`;
}
