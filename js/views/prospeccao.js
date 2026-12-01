/* Lista de Prospecção — cadastro simples de lugares que podem virar
   parceiro (só tipo/nome/local/responsável/contato/observações, sem
   Área nem Status). O estágio de cada negócio é sempre derivado do
   Kanban (ver js/views/kanban.js): sem nenhum registro em `partners`
   (ou stage "lead"), a linha aparece "crua"; assim que alguém arrasta
   o card pra "Negociação / Em contato" no Kanban, a linha aqui ganha
   o badge "Em contato". O botão "Fechar parceria" (que registra o
   cupom e marca ehParceiro=true — ver cadastros.js:abrirFecharParceria)
   fica disponível o tempo todo, desde o cadastro até fechar — não
   precisa esperar o card avançar no Kanban.

   "Ver parceiro →" aparece pra registros já fechados (ehParceiro=true);
   clicar em qualquer outro ponto da linha leva pra página do negócio.

   Formato de planilha: coluna numerada, colunas ordenáveis pelo
   cabeçalho, texto quebrando linha (a tabela não alarga) e Prioridade
   (Baixo/Médio/Alto, campo `prioridade`) editável direto na linha. */

import { store } from "../data/store.js";
import { esc } from "../ui/dom.js";
import { badge } from "../ui/badges.js";
import { usuarioAtual } from "../data/auth.js";

export const PRIORIDADES = ["Baixo", "Médio", "Alto"];
import { abrirNovoProspecto, abrirFecharParceria } from "./cadastros.js";
import { acoesLaterais } from "../ui/acoes-laterais.js";
import { geocodeEndereco, geocodeEnderecoEstruturado, distanciaMetros, formatarDistancia } from "../util/geocoding.js";

export async function renderProspeccao(app) {
  const [negocios, partners, loja] = await Promise.all([
    store.listParceiros(), store.listPartners(), store.getLojaAtual(),
  ]);
  const partnersById = Object.fromEntries(partners.map((p) => [p.id, p]));
  const lojaComMapa = !!(loja?.lat != null && loja?.lng != null);

  let busca = "";
  const ordem = { chave: "empresa", dir: "asc" };
  const podeEditar = !!usuarioAtual();

  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Prospecção</h1>
        <div class="page-sub" id="contador">${negocios.length} negócios</div>
      </div>
      <div class="toolbar edit-only">
        <button class="btn btn-primary" data-act="novo">+ Nova prospecção</button>
      </div>
    </div>

    ${lojaComMapa
      ? `<div class="chart-card" style="margin-bottom:16px;padding:0"><div id="prospeccao-mapa"></div></div>`
      : `<div class="chart-card" style="margin-bottom:16px"><div id="prospeccao-mapa-aviso" class="muted">Defina o endereço da loja em <a href="#/backup">Backup e dados → Editar lojas</a> pra habilitar o mapa de prospecção.</div></div>`}

    <div class="toolbar" style="margin-bottom:16px">
      <input class="input" id="busca" type="search" placeholder="Buscar por empresa, endereço, responsável, contato ou observação…" style="flex:1" />
    </div>

    <div class="sheet-wrap">
      <table class="sheet" id="tabela-prospeccao">
        <colgroup>
          <col style="width:40px"><col style="width:9%"><col style="width:8%"><col style="width:12%">
          <col style="width:10%"><col style="width:10%"><col style="width:11%"><col style="width:100px">
          <col><col style="width:134px">
        </colgroup>
        <thead>
          <tr>
            <th class="sheet-n">#</th>
            <th data-sort="tipo">Tipo</th>
            <th data-sort="perfil">Perfil/<wbr>Segmento</th>
            <th data-sort="empresa">Empresa</th>
            <th data-sort="responsavel">Responsável</th>
            <th data-sort="contato">Contato</th>
            <th data-sort="endereco">Endereço</th>
            <th data-sort="prioridade">Prioridade</th>
            <th data-sort="obs">Observações</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="lista"></tbody>
      </table>
    </div>
  `;

  const lista = app.querySelector("#lista");
  const porId = Object.fromEntries(negocios.map((p) => [p.id, p]));
  const lado = acoesLaterais(app.querySelector(".sheet-wrap"), lista, {
    botoes: [
      { acao: "editar", icone: "✎", titulo: "Editar" },
      { acao: "excluir", icone: "🗑", titulo: "Excluir", perigo: true },
    ],
    onAcao: async (acao, id) => {
      const p = porId[id];
      if (!p) return;
      if (acao === "editar") return abrirNovoProspecto(p);
      if (acao === "excluir") {
        if (!confirm(`Excluir "${p.nome}" da prospecção?`)) return;
        await store.removeParceiro(p.id);
        window.dispatchEvent(new CustomEvent("data-changed"));
      }
    },
  });

  function valorOrdem(p) {
    switch (ordem.chave) {
      case "tipo": return (p.tipo || "").toLowerCase();
      case "perfil": return (p.tipoDetalhe || "").toLowerCase();
      case "empresa": return (p.nome || "").toLowerCase();
      case "responsavel": return (p.responsavel || "").toLowerCase();
      case "contato": return (p.contato || "").toLowerCase();
      case "endereco": return (p.local || "").toLowerCase();
      case "prioridade": return p.prioridade ? String(PRIORIDADES.indexOf(p.prioridade)) : "";
      case "obs": return (p.observacoes || "").toLowerCase();
      default: return "";
    }
  }

  function desenhar() {
    const termo = busca.trim().toLowerCase();
    const mul = ordem.dir === "asc" ? 1 : -1;
    const arr = negocios.filter((p) => !termo
      || (p.nome || "").toLowerCase().includes(termo)
      || (p.local || "").toLowerCase().includes(termo)
      || (p.responsavel || "").toLowerCase().includes(termo)
      || (p.contato || "").toLowerCase().includes(termo)
      || (p.observacoes || "").toLowerCase().includes(termo)
      || (p.tipoDetalhe || "").toLowerCase().includes(termo)
    ).sort((a, b) => {
      const va = valorOrdem(a), vb = valorOrdem(b);
      // vazios sempre no fim, em qualquer direção
      if (!va !== !vb) return va ? -1 : 1;
      return va.localeCompare(vb, "pt-BR") * mul || (a.nome || "").localeCompare(b.nome || "", "pt-BR");
    });

    lado.limpar();
    lista.innerHTML = arr.length
      ? arr.map((p, i) => row(p, i + 1, partnersById, loja, podeEditar)).join("")
      : `<tr><td colspan="10" class="empty">Nenhum negócio encontrado.</td></tr>`;

    app.querySelector("#contador").textContent = `${arr.length} negócios`;
    app.querySelectorAll("#tabela-prospeccao th[data-sort]").forEach((th) => {
      th.classList.toggle("sort-active", th.dataset.sort === ordem.chave);
      th.dataset.sortDir = th.dataset.sort === ordem.chave ? ordem.dir : "";
    });
  }
  desenhar();

  app.querySelector("#busca").addEventListener("input", (e) => { busca = e.target.value; desenhar(); });
  app.querySelector("#tabela-prospeccao thead").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (!th) return;
    if (ordem.chave === th.dataset.sort) ordem.dir = ordem.dir === "asc" ? "desc" : "asc";
    // prioridade começa do Alto
    else { ordem.chave = th.dataset.sort; ordem.dir = th.dataset.sort === "prioridade" ? "desc" : "asc"; }
    desenhar();
  });
  lista.addEventListener("change", async (e) => {
    const sel = e.target.closest(".prio-select");
    if (!sel) return;
    const p = porId[sel.dataset.id];
    if (!p) return;
    const anterior = p.prioridade || "";
    p.prioridade = sel.value;
    sel.className = `prio-select prio--${prioClasse(sel.value)}`;
    try {
      await store.updateParceiro(p.id, { prioridade: sel.value });
    } catch (err) {
      p.prioridade = anterior;
      sel.value = anterior;
      sel.className = `prio-select prio--${prioClasse(anterior)}`;
      throw err;
    }
  });

  app.querySelector(".page-head .toolbar").addEventListener("click", (e) => {
    if (e.target.closest("[data-act='novo']")) abrirNovoProspecto();
  });

  lista.addEventListener("click", async (e) => {
    if (e.target.closest(".prio-select")) return;
    const id = e.target.closest("[data-id]")?.dataset.id;
    if (!id) return;
    const p = porId[id];
    if (!p) return;
    const action = e.target.dataset.action;
    if (action === "fechar") return abrirFecharParceria(p);
    if (e.target.closest("a")) return;
    location.hash = `#/parceiro/${id}`;
  });

  if (!lojaComMapa) return;
  inicializarMapa(loja, negocios, desenhar);
}

/* mapa Leaflet (via CDN, ver index.html) + geocodificação preguiçosa dos
   negócios que ainda não têm coordenada cacheada. Usa L.circleMarker (SVG
   nativo do Leaflet) em vez do ícone padrão pra não depender dos arquivos
   de imagem marker-icon.png que o pacote normalmente serve — só carregamos
   o CSS/JS do Leaflet via CDN, sem os assets extras. */
function inicializarMapa(loja, negocios, desenhar) {
  const mapa = L.map("prospeccao-mapa", { scrollWheelZoom: false }).setView([loja.lat, loja.lng], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors", maxZoom: 19,
  }).addTo(mapa);
  L.circleMarker([loja.lat, loja.lng], { radius: 10, color: "#fff", weight: 2, fillColor: "#376946", fillOpacity: 1 })
    .addTo(mapa).bindPopup(`<strong>${esc(loja.nome)}</strong><br>Sua loja`);

  let marcadores = [];
  function atualizarPins() {
    marcadores.forEach((m) => mapa.removeLayer(m));
    marcadores = negocios.filter((p) => p.lat != null && p.lng != null).map((p) => {
      const dist = formatarDistancia(distanciaMetros(loja.lat, loja.lng, p.lat, p.lng));
      return L.circleMarker([p.lat, p.lng], { radius: 6, color: "#fff", weight: 1.5, fillColor: "#2a65d7", fillOpacity: 0.9 })
        .addTo(mapa)
        .bindPopup(`<strong>${esc(p.nome)}</strong><br>${esc(p.tipo || "")}<br>${esc(dist)}`);
    });
  }
  atualizarPins();

  // fila sequencial (rate-limit já garantido por geocodeEndereco) — só
  // quem tem endereço preenchido e ainda não foi geocodificado com o
  // endereço atual (localGeocodado divergente cobre tanto "nunca tentou"
  // quanto "endereço mudou desde a última tentativa"); falha também
  // grava localGeocodado, pra não bater na mesma tentativa ruim de novo
  // a cada vez que a tela abre.
  (async () => {
    const pendentes = negocios.filter((p) => (p.local || "").trim() && p.localGeocodado !== p.local);
    for (const p of pendentes) {
      const bias = { lat: loja.lat, lng: loja.lng };
      // cadastros novos/editados vêm com rua/número/CEP separados (mais
      // confiável — ver js/ui/endereco-fields.js); cadastros antigos, só
      // com o texto livre de "local", caem no geocodeEndereco de sempre.
      const coord = (p.enderecoRua || "").trim()
        ? await geocodeEnderecoEstruturado({ rua: p.enderecoRua, numero: p.enderecoNumero, cep: p.enderecoCep, bairro: p.enderecoBairro }, bias)
        : await geocodeEndereco(p.local, bias);
      p.lat = coord?.lat ?? null;
      p.lng = coord?.lng ?? null;
      p.localGeocodado = p.local;
      store.updateParceiro(p.id, { lat: p.lat, lng: p.lng, localGeocodado: p.local })
        .catch((err) => console.error("Falha ao salvar geocode do endereço:", err));
      desenhar();
      atualizarPins();
    }
  })();
}

function prioClasse(v) {
  return { Baixo: "baixo", "Médio": "medio", Alto: "alto" }[v] || "vazio";
}

function row(p, n, partnersById, loja, podeEditar) {
  const stage = partnersById[p.id]?.stage;
  const acao = p.ehParceiro
    ? `<a class="btn btn-sm btn-ghost" href="#/parceiro/${esc(p.id)}">Ver parceiro →</a>`
    : `<button class="btn btn-sm btn-primary edit-only" data-action="fechar" data-id="${esc(p.id)}">Fechar parceria</button>`;
  const statusBadge = !p.ehParceiro && stage === "negociacao" ? badge("Em contato", "amber")
    : !p.ehParceiro && stage === "perdido" ? badge("Perdido", "red")
    : "";
  const dist = loja?.lat != null && loja?.lng != null && p.lat != null && p.lng != null
    ? formatarDistancia(distanciaMetros(loja.lat, loja.lng, p.lat, p.lng)) : "";
  const prio = p.prioridade || "";
  const vazio = `<span class="pr-col-vazio">—</span>`;
  return `<tr class="sheet-row clickable" data-id="${esc(p.id)}">
    <td class="sheet-n">${n}</td>
    <td>${p.tipo ? esc(p.tipo) : vazio}</td>
    <td>${p.tipoDetalhe ? esc(p.tipoDetalhe) : vazio}</td>
    <td><strong>${esc(p.nome)}</strong>${statusBadge ? `<div style="margin-top:3px">${statusBadge}</div>` : ""}</td>
    <td>${p.responsavel ? esc(p.responsavel) : vazio}</td>
    <td>${p.contato ? esc(p.contato) : vazio}</td>
    <td>${p.local ? esc(p.local) : vazio}${dist ? `<div class="sheet-sub">${esc(dist)}</div>` : ""}</td>
    <td>
      <select class="prio-select prio--${prioClasse(prio)}" data-id="${esc(p.id)}" ${podeEditar ? "" : "disabled"} aria-label="Prioridade">
        <option value="" ${prio ? "" : "selected"}>—</option>
        ${PRIORIDADES.map((v) => `<option value="${v}" ${v === prio ? "selected" : ""}>${v}</option>`).join("")}
      </select>
    </td>
    <td class="sheet-obs">${esc(p.observacoes || "")}</td>
    <td class="sheet-acoes">${acao}</td>
  </tr>`;
}
