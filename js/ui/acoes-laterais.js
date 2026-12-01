/* Ações por linha FORA da tabela (Prospecção e Parceiros).

   Em vez de uma coluna fixa com ✎/🗑 ocupando largura, a tabela fica
   inteira pras colunas de dado e, ao passar o mouse numa linha, os
   botões aparecem numa faixa estreita à direita, do lado de fora da
   tabela, alinhados com a linha (que fica marcada como selecionada).

   acoesLaterais(sheetWrap, tbody, { botoes, onAcao })
     botoes: [{ acao, icone, titulo, perigo? }]
     onAcao(acao, id) — id = data-id da <tr>
   Só aparece pra quem edita (classe edit-only). */

import { esc } from "./dom.js";

export function acoesLaterais(sheetWrap, tbody, { botoes, onAcao }) {
  const lado = document.createElement("div");
  lado.className = "sheet-lado";
  sheetWrap.parentNode.insertBefore(lado, sheetWrap);
  lado.appendChild(sheetWrap);

  const barra = document.createElement("div");
  barra.className = "sheet-lado-acoes edit-only";
  barra.hidden = true;
  barra.innerHTML = botoes.map((b) =>
    `<button type="button" class="icon-btn${b.perigo ? " danger" : ""}" data-lado-acao="${esc(b.acao)}" title="${esc(b.titulo)}" aria-label="${esc(b.titulo)}">${b.icone}</button>`
  ).join("");
  lado.appendChild(barra);

  let trAtual = null;
  function marcar(tr) {
    if (trAtual === tr) return;
    trAtual?.classList.remove("sheet-row--sel");
    trAtual = tr;
    if (!tr) { barra.hidden = true; return; }
    tr.classList.add("sheet-row--sel");
    const rLado = lado.getBoundingClientRect();
    const rTr = tr.getBoundingClientRect();
    barra.hidden = false;
    // centraliza a faixa na linha (linhas baixas: a faixa pode passar um pouco)
    const alto = barra.offsetHeight;
    barra.style.top = `${rTr.top - rLado.top + (rTr.height - alto) / 2}px`;
  }

  tbody.addEventListener("mouseover", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (tr && tbody.contains(tr)) marcar(tr);
  });
  lado.addEventListener("mouseleave", () => marcar(null));
  barra.addEventListener("click", (e) => {
    const b = e.target.closest("[data-lado-acao]");
    if (!b || !trAtual) return;
    onAcao(b.dataset.ladoAcao, trAtual.dataset.id);
  });

  // a lista é redesenhada (busca/ordenação): a linha marcada some do DOM
  return { limpar() { trAtual = null; barra.hidden = true; } };
}
