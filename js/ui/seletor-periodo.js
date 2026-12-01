/* ============================================================
   Seletor de período único (Desempenho e Cupons).

   Um botão só, "‹ Semana passada · 17/11 – 23/11 ▾ ›". Clicar no
   rótulo abre um menu com Semanal / Mensal / Anual / Total / Período:
   - Semanal, Mensal e Anual navegam com as setas (anterior/seguinte,
     nunca pro futuro);
   - Total = todo o histórico (sem datas, setas desligadas);
   - Período = calendário: clique no dia de início e no dia de fim
     (setas desligadas).

   criarSeletorPeriodo(container, { inicial, onChange }) devolve
   { valor() } → { modo, offset?, de, ate } (de/ate vazios em "total";
   o próprio valor serve de `inicial` pra recriar o seletor igual).
   ============================================================ */

import { esc } from "./dom.js";
import { inicioSemanaISO, fimSemanaISO } from "../util/periodo.js";

const MESES_LONGOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MESES_CAL = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const OPCOES = [
  { modo: "semana", rotulo: "Semanal" },
  { modo: "mes", rotulo: "Mensal" },
  { modo: "ano", rotulo: "Anual" },
  { modo: "total", rotulo: "Total" },
];
// ao escolher um modo pelo menu, de onde ele começa
const OFFSET_PADRAO = { semana: -1, mes: 0, ano: 0 };

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function curta(isoData) {
  const [, m, d] = isoData.split("-");
  return `${d}/${m}`;
}
function curtaAno(isoData) {
  const [a, m, d] = isoData.split("-");
  return `${d}/${m}/${a.slice(2)}`;
}

export function rangePeriodo(modo, offset) {
  const hoje = new Date();
  if (modo === "semana") {
    const ref = new Date(hoje); ref.setDate(ref.getDate() + 7 * offset);
    return [inicioSemanaISO(ref), fimSemanaISO(ref)];
  }
  if (modo === "mes") {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() + offset, 1);
    const fim = offset === 0 ? hoje : new Date(hoje.getFullYear(), hoje.getMonth() + offset + 1, 0);
    return [iso(ini), iso(fim)];
  }
  if (modo === "ano") {
    const ano = hoje.getFullYear() + offset;
    return [`${ano}-01-01`, offset === 0 ? iso(hoje) : `${ano}-12-31`];
  }
  return ["", ""];
}

function rotulo(estado) {
  const { modo, offset } = estado;
  const hoje = new Date();
  if (modo === "semana") return offset === 0 ? "Esta semana" : offset === -1 ? "Semana passada" : `Há ${-offset} semanas`;
  if (modo === "mes") {
    if (offset === 0) return "Este mês";
    if (offset === -1) return "Mês passado";
    const d = new Date(hoje.getFullYear(), hoje.getMonth() + offset, 1);
    return `${MESES_LONGOS[d.getMonth()]}${d.getFullYear() !== hoje.getFullYear() ? `/${d.getFullYear()}` : ""}`;
  }
  if (modo === "ano") return offset === 0 ? "Este ano" : offset === -1 ? "Ano passado" : String(hoje.getFullYear() + offset);
  if (modo === "total") return "Total";
  return "Período";
}

function datasTexto(estado, de, ate) {
  if (estado.modo === "total") return "todo o histórico";
  if (estado.modo === "semana") return `${curta(de)} – ${curta(ate)}`;
  if (estado.modo === "periodo") return `${curtaAno(de)} – ${curtaAno(ate)}`;
  if (estado.modo === "ano" && estado.offset >= -1) return de.slice(0, 4);
  return "";
}

export function criarSeletorPeriodo(container, { inicial = { modo: "semana", offset: -1 }, onChange } = {}) {
  const estado = { modo: inicial.modo, offset: inicial.offset ?? OFFSET_PADRAO[inicial.modo] ?? 0, de: inicial.de || "", ate: inicial.ate || "" };
  const cal = { ano: new Date().getFullYear(), mes: new Date().getMonth(), inicio: "", fim: "" };
  let menuAberto = false;
  let calAberto = false;

  container.classList.add("sp");
  container.innerHTML = `
    <div class="nav-periodo active">
      <button type="button" class="nav-periodo-seta" data-sp-seta="-1" aria-label="Período anterior">‹</button>
      <button type="button" class="nav-periodo-rotulo sp-rotulo" data-sp-abrir aria-haspopup="true">
        <span><span data-sp-rotulo></span> <span class="sp-caret">▾</span></span>
        <span class="nav-periodo-datas" data-sp-datas></span>
      </button>
      <button type="button" class="nav-periodo-seta" data-sp-seta="1" aria-label="Período seguinte">›</button>
    </div>
    <div class="sp-menu" data-sp-menu hidden>
      ${OPCOES.map((o) => `<button type="button" class="sp-op" data-sp-modo="${o.modo}">${esc(o.rotulo)}</button>`).join("")}
      <div class="sp-sep"></div>
      <button type="button" class="sp-op" data-sp-modo="periodo">Período…</button>
      <div class="sp-cal" data-sp-cal hidden>
        <div class="sp-cal-msg muted" data-sp-cal-msg></div>
        <div class="pd-cal" data-sp-cal-grade></div>
      </div>
    </div>
  `;
  const $ = (sel) => container.querySelector(sel);

  function valor() {
    if (estado.modo === "total") return { modo: "total", de: "", ate: "" };
    if (estado.modo === "periodo") return { modo: "periodo", de: estado.de, ate: estado.ate };
    const [de, ate] = rangePeriodo(estado.modo, estado.offset);
    return { modo: estado.modo, offset: estado.offset, de, ate };
  }

  function sincronizar() {
    const v = valor();
    $("[data-sp-rotulo]").textContent = rotulo(estado);
    $("[data-sp-datas]").textContent = datasTexto(estado, v.de, v.ate);
    const navegavel = ["semana", "mes", "ano"].includes(estado.modo);
    $('[data-sp-seta="-1"]').disabled = !navegavel;
    $('[data-sp-seta="1"]').disabled = !navegavel || estado.offset >= 0;
    container.querySelectorAll("[data-sp-modo]").forEach((b) => b.classList.toggle("active", b.dataset.spModo === estado.modo));
  }

  function emitir() {
    sincronizar();
    onChange?.(valor());
  }

  function abrirMenu(abrir) {
    menuAberto = abrir;
    $("[data-sp-menu]").hidden = !abrir;
    if (!abrir) { calAberto = false; $("[data-sp-cal]").hidden = true; }
  }

  function desenharCalendario() {
    const hoje = iso(new Date());
    const primeiro = new Date(cal.ano, cal.mes, 1);
    const offset = (primeiro.getDay() + 6) % 7;
    const diasNoMes = new Date(cal.ano, cal.mes + 1, 0).getDate();
    const celulas = [];
    for (let i = 0; i < offset; i++) celulas.push(`<span></span>`);
    for (let d = 1; d <= diasNoMes; d++) {
      const dia = iso(new Date(cal.ano, cal.mes, d));
      const classes = ["pd-dia"];
      const fimSel = cal.fim || cal.inicio;
      if (cal.inicio && dia >= cal.inicio && dia <= fimSel) classes.push("pd-dia--sel");
      if (dia === cal.inicio || dia === cal.fim) classes.push("pd-dia--ponta");
      if (dia === hoje) classes.push("pd-dia--hoje");
      celulas.push(`<button type="button" class="${classes.join(" ")}" data-sp-dia="${dia}">${d}</button>`);
    }
    $("[data-sp-cal-grade]").innerHTML = `
      <div class="pd-cal-head">
        <button type="button" class="pd-nav" data-sp-mes="-1" aria-label="Mês anterior">‹</button>
        <strong>${MESES_CAL[cal.mes]} ${cal.ano}</strong>
        <button type="button" class="pd-nav" data-sp-mes="1" aria-label="Próximo mês">›</button>
      </div>
      <div class="pd-grade">
        ${DIAS_SEMANA.map((d) => `<span class="pd-dsem">${d}</span>`).join("")}
        ${celulas.join("")}
      </div>`;
    $("[data-sp-cal-msg]").textContent = !cal.inicio
      ? "Clique no dia de início."
      : `Início: ${curtaAno(cal.inicio)} — agora clique no dia de término.`;
  }

  function abrirCalendario() {
    calAberto = true;
    const ref = estado.modo === "periodo" && estado.de ? estado.de : valor().de;
    const base = ref ? new Date(`${ref}T12:00:00`) : new Date();
    cal.ano = base.getFullYear(); cal.mes = base.getMonth();
    cal.inicio = ""; cal.fim = "";
    $("[data-sp-cal]").hidden = false;
    desenharCalendario();
  }

  container.addEventListener("click", (e) => {
    const seta = e.target.closest("[data-sp-seta]");
    if (seta) {
      if (seta.disabled) return;
      estado.offset = Math.min(0, estado.offset + Number(seta.dataset.spSeta));
      abrirMenu(false);
      return emitir();
    }
    if (e.target.closest("[data-sp-abrir]")) return abrirMenu(!menuAberto);
    const op = e.target.closest("[data-sp-modo]");
    if (op) {
      const modo = op.dataset.spModo;
      if (modo === "periodo") {
        if (!calAberto) return abrirCalendario();
        calAberto = false;
        $("[data-sp-cal]").hidden = true;
        return;
      }
      estado.modo = modo;
      estado.offset = OFFSET_PADRAO[modo] ?? 0;
      abrirMenu(false);
      return emitir();
    }
    const mes = e.target.closest("[data-sp-mes]");
    if (mes) {
      cal.mes += Number(mes.dataset.spMes);
      if (cal.mes < 0) { cal.mes = 11; cal.ano--; }
      if (cal.mes > 11) { cal.mes = 0; cal.ano++; }
      return desenharCalendario();
    }
    const dia = e.target.closest("[data-sp-dia]");
    if (dia) {
      const d = dia.dataset.spDia;
      if (!cal.inicio || d < cal.inicio) { cal.inicio = d; return desenharCalendario(); }
      cal.fim = d;
      estado.modo = "periodo";
      estado.de = cal.inicio;
      estado.ate = cal.fim;
      abrirMenu(false);
      emitir();
    }
  });
  // fecha ao clicar fora ou com Esc (composedPath: o calendário se
  // redesenha no clique, então o alvo já pode ter saído do DOM)
  document.addEventListener("click", (e) => {
    if (menuAberto && container.isConnected && !e.composedPath().includes(container)) abrirMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuAberto) abrirMenu(false);
  });

  sincronizar();
  return { valor };
}
