/* Campanhas — cupons próprios de ações da 2V (não são negócios
   parceiros). Cadastro simples: nome, cupom, vigência, desconto e
   observações. Ficam na coleção `parceiros` com ehCampanha=true (ver
   store.listCampanhas/addCampanha), então os lançamentos usam o mesmo
   parceiroId de sempre e o cupom aparece em Cupons, Base de dados e no
   Desempenho (guia "Campanhas" ou "Todas"). Não aparecem em Parceiros,
   Prospecção, Pipeline nem Início. */

import { store } from "../data/store.js";
import { esc, formatMoeda, formatDataBR } from "../ui/dom.js";
import { badge } from "../ui/badges.js";
import { openModal, fieldText, fieldTextarea, readValue } from "../ui/modal.js";
import { normalizarCupom } from "../util/cupom.js";
import { dedupLancamentos } from "../util/periodo.js";

function hojeISO() { return new Date().toISOString().slice(0, 10); }

function situacao(c) {
  const hoje = hojeISO();
  if (c.statusCupom === "Pausado") return ["Pausada", "amber"];
  if (c.dataInicio && hoje < c.dataInicio) return ["Agendada", "blue"];
  if (c.dataVencimento && hoje > c.dataVencimento) return ["Encerrada", "gray"];
  return ["Vigente", "green"];
}
function vigenciaTexto(c) {
  if (!c.dataInicio && !c.dataVencimento) return "—";
  return `${c.dataInicio ? formatDataBR(c.dataInicio) : "…"} – ${c.dataVencimento ? formatDataBR(c.dataVencimento) : "…"}`;
}

export async function renderCampanhas(app) {
  const [campanhas, donosDeCupom, lancamentosBrutos] = await Promise.all([
    store.listCampanhas(),
    store.listParceirosFechados(),
    store.listLancamentos(),
  ]);
  const lancamentos = dedupLancamentos(lancamentosBrutos);
  const totais = new Map();
  for (const l of lancamentos) {
    if (!l.parceiroId) continue;
    if (!totais.has(l.parceiroId)) totais.set(l.parceiroId, { uso: 0, fat: 0 });
    const t = totais.get(l.parceiroId);
    t.uso += l.quantidadeUso;
    t.fat += l.faturamentoCupom;
  }
  const ordem = { chave: "inicio", dir: "desc" };

  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Campanhas</h1>
        <div class="page-sub">${campanhas.length} campanha${campanhas.length === 1 ? "" : "s"} · cupons próprios, somados no Desempenho em "Campanhas"</div>
      </div>
      <div class="toolbar edit-only">
        <button class="btn btn-primary" id="camp-nova">+ Nova campanha</button>
      </div>
    </div>

    <div class="sheet-wrap">
      <table class="sheet" id="tabela-campanhas">
        <colgroup>
          <col style="width:44px"><col style="width:22%"><col style="width:13%"><col style="width:16%">
          <col style="width:8%"><col style="width:9%"><col style="width:10%"><col><col style="width:84px">
        </colgroup>
        <thead>
          <tr>
            <th class="sheet-n">#</th>
            <th data-sort="nome">Campanha</th>
            <th data-sort="cupom">Cupom</th>
            <th data-sort="inicio">Vigência</th>
            <th data-sort="desconto" class="num">Desconto</th>
            <th data-sort="situacao">Situação</th>
            <th data-sort="uso" class="num">Usos · fat.</th>
            <th>Observações</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="lista-campanhas"></tbody>
      </table>
    </div>
  `;

  function desenhar() {
    const mul = ordem.dir === "asc" ? 1 : -1;
    const val = (c) => {
      switch (ordem.chave) {
        case "nome": return (c.nome || "").toLowerCase();
        case "cupom": return normalizarCupom(c.cupom);
        case "inicio": return c.dataInicio || "";
        case "desconto": return Number(c.descontoBase) || 0;
        case "situacao": return situacao(c)[0];
        case "uso": return totais.get(c.id)?.uso || 0;
        default: return "";
      }
    };
    const arr = [...campanhas].sort((a, b) => {
      const va = val(a), vb = val(b);
      return (typeof va === "string" ? va.localeCompare(vb, "pt-BR") : va - vb) * mul;
    });
    const corpo = app.querySelector("#lista-campanhas");
    corpo.innerHTML = arr.length ? arr.map((c, i) => {
      const [sit, cor] = situacao(c);
      const t = totais.get(c.id) || { uso: 0, fat: 0 };
      return `<tr data-id="${esc(c.id)}">
        <td class="sheet-n">${i + 1}</td>
        <td><strong>${esc(c.nome)}</strong></td>
        <td><span class="pr-col-cupom">${esc(normalizarCupom(c.cupom))}</span></td>
        <td>${esc(vigenciaTexto(c))}</td>
        <td class="num">${Number(c.descontoBase) || 20}%</td>
        <td>${badge(sit, cor)}</td>
        <td class="num">${t.uso}<div class="sheet-sub">${esc(formatMoeda(t.fat))}</div></td>
        <td class="sheet-obs">${esc(c.observacoes || "")}</td>
        <td class="sheet-acoes edit-only">
          <button class="icon-btn" data-action="editar" title="Editar">✎</button>
          <button class="icon-btn danger" data-action="excluir" title="Excluir">🗑</button>
        </td>
      </tr>`;
    }).join("") : `<tr><td colspan="9" class="empty">Nenhuma campanha cadastrada ainda.</td></tr>`;

    app.querySelectorAll("#tabela-campanhas th[data-sort]").forEach((th) => {
      th.classList.toggle("sort-active", th.dataset.sort === ordem.chave);
      th.dataset.sortDir = th.dataset.sort === ordem.chave ? ordem.dir : "";
    });
  }

  app.querySelector("#tabela-campanhas thead").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (!th) return;
    if (ordem.chave === th.dataset.sort) ordem.dir = ordem.dir === "asc" ? "desc" : "asc";
    else { ordem.chave = th.dataset.sort; ordem.dir = "asc"; }
    desenhar();
  });
  app.querySelector("#camp-nova")?.addEventListener("click", () => abrirFormCampanha(null, donosDeCupom));
  app.querySelector("#lista-campanhas").addEventListener("click", async (e) => {
    const tr = e.target.closest("tr[data-id]");
    const c = campanhas.find((x) => x.id === tr?.dataset.id);
    if (!c) return;
    if (e.target.closest("[data-action='editar']")) return abrirFormCampanha(c, donosDeCupom);
    if (e.target.closest("[data-action='excluir']")) {
      const t = totais.get(c.id);
      const aviso = t?.uso ? `\n\nOs lançamentos desse cupom (${t.uso} usos) também serão apagados.` : "";
      if (!confirm(`Excluir a campanha "${c.nome}"?${aviso}`)) return;
      await store.removeParceiro(c.id);
      window.dispatchEvent(new CustomEvent("data-changed"));
    }
  });

  desenhar();
}

function abrirFormCampanha(c, donosDeCupom) {
  const novo = !c;
  openModal({
    title: novo ? "Nova campanha" : "Editar campanha",
    submitLabel: novo ? "Criar campanha" : "Salvar",
    bodyHtml: `
      ${fieldText("nome", "Nome da campanha", { required: true, value: c?.nome || "", placeholder: "Ex.: Black Friday 2V" })}
      <div class="field-2col">
        ${fieldText("cupom", "Cupom", { required: true, value: c?.cupom || "", placeholder: "Ex.: BLACK2V" })}
        ${fieldText("descontoBase", "Desconto (%)", { type: "number", required: true, value: String(c?.descontoBase ?? 20) })}
      </div>
      <div class="field-2col">
        ${fieldText("dataInicio", "Início da vigência", { type: "date", value: c?.dataInicio || "" })}
        ${fieldText("dataVencimento", "Fim da vigência", { type: "date", value: c?.dataVencimento || "" })}
      </div>
      ${fieldTextarea("observacoes", "Observações", { value: c?.observacoes || "" })}
    `,
    onSubmit: async (form) => {
      const campos = {
        nome: readValue(form, "nome"),
        cupom: normalizarCupom(readValue(form, "cupom")),
        descontoBase: parseInt(readValue(form, "descontoBase"), 10),
        dataInicio: readValue(form, "dataInicio"),
        dataVencimento: readValue(form, "dataVencimento"),
        observacoes: readValue(form, "observacoes"),
      };
      if (!campos.nome) throw new Error("Informe o nome da campanha.");
      if (!campos.cupom) throw new Error("Informe o código do cupom.");
      if (!(campos.descontoBase >= 1 && campos.descontoBase <= 100)) throw new Error("O desconto deve ser entre 1% e 100%.");
      if (campos.dataInicio && campos.dataVencimento && campos.dataVencimento < campos.dataInicio) throw new Error("O fim da vigência está antes do início.");
      const dono = donosDeCupom.find((p) => p.id !== c?.id && normalizarCupom(p.cupom) === campos.cupom);
      if (dono) throw new Error(`O cupom ${campos.cupom} já é usado por "${dono.nome}". Escolha outro código.`);
      if (novo) await store.addCampanha(campos);
      else await store.updateParceiro(c.id, campos);
      window.dispatchEvent(new CustomEvent("data-changed"));
    },
  });
}
