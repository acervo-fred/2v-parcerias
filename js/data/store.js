/* ============================================================
   Store — única fonte de acesso a dados das telas.

   Backend LOCAL (padrão): dados persistidos no localStorage do
   navegador. Backend Firestore: opcional, ligado por USE_FIRESTORE
   (js/config/firebase-config.js) — mesma lógica da Plataforma
   Giros Imagens. Ambos implementam a MESMA API — as telas não mudam.

   Modelo: PARCEIROS é um único registro por negócio, que evolui de
   "prospecção" pra "parceiro fechado" (ehParceiro=true) quando ganha
   um cupom. LANÇAMENTOS são o desempenho por período de cada parceiro.

   Campo DERIVADO (nunca gravado): lancamento.ticketMedio = faturamento / uso.
   ============================================================ */

import * as mock from "./mock.js";
import { USE_FIRESTORE } from "../config/firebase-config.js";
import { getLojaAtualId, setLojaAtualId } from "./loja-atual.js";

const LS_KEY = "2v-parcerias-db-v1";

function estadoInicial() {
  return {
    parceiros: structuredClone(mock.parceiros),
    lancamentos: structuredClone(mock.lancamentos),
    listas: structuredClone(mock.listas),
    lojas: [],
    grupos: [],
  };
}

function carregar() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Não consegui ler o armazenamento local; usando dados de exemplo.", e);
  }
  return estadoInicial();
}

const db = carregar();
if (!db.grupos) db.grupos = [];

function persistir() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
  } catch (e) {
    console.warn("Falha ao salvar localmente.", e);
  }
}

function novoId(prefixo) {
  return `${prefixo}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

// resolve a loja atual (localStorage) e cai pra primeira loja cadastrada
// se não houver seleção válida; cacheada pro resto da sessão (troca de
// loja recarrega a página, então não precisa invalidar em runtime).
let lojaCache;
async function lojaAtual() {
  if (lojaCache !== undefined) return lojaCache;
  const lojas = db.lojas;
  let id = getLojaAtualId();
  let achada = lojas.find((l) => l.id === id);
  if (!achada && lojas.length) {
    achada = [...lojas].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))[0];
    setLojaAtualId(achada.id);
  }
  lojaCache = achada || null;
  return lojaCache;
}
async function lojaAtualIdOuErro() {
  const l = await lojaAtual();
  if (!l) throw new Error("Nenhuma loja selecionada. Crie uma loja primeiro.");
  return l.id;
}

function atualizar(colecao, id, campos) {
  const item = colecao.find((x) => x.id === id);
  if (!item) return null;
  Object.assign(item, campos);
  persistir();
  return structuredClone(item);
}

function remover(colecao, id) {
  const i = colecao.findIndex((x) => x.id === id);
  if (i === -1) return false;
  colecao.splice(i, 1);
  persistir();
  return true;
}

// enriquece um lançamento com campos derivados (nunca gravados) e faz
// fallback pra registros antigos (campo único "data" e
// "faturamentoTotalSemCupom") que ainda não foram regravados no
// schema novo (dataInicio/dataFim + faturamentoTotal).
function enrichLancamento(l) {
  const faturamentoCupom = Number(l.faturamentoCupom) || 0;
  const faturamentoDelivery = Number(l.faturamentoDelivery) || 0;
  const dataInicio = l.dataInicio || l.data || "";
  const dataFim = l.dataFim || dataInicio;
  const faturamentoTotal = l.faturamentoTotal !== undefined
    ? Number(l.faturamentoTotal) || 0
    : faturamentoCupom + (Number(l.faturamentoTotalSemCupom) || 0);
  return {
    ...l,
    dataInicio, dataFim, faturamentoCupom, faturamentoTotal, faturamentoDelivery,
    faturamentoSemCupom: Math.max(0, faturamentoTotal - faturamentoCupom),
    ticketMedio: l.quantidadeUso > 0 ? faturamentoCupom / l.quantidadeUso : 0,
  };
}

const localStore = {
  /* ---------- lojas (venues) ---------- */
  async listLojas() { return structuredClone(db.lojas); },
  async getLojaAtual() { return lojaAtual(); },
  async addLoja(nome) {
    const novo = { id: novoId("lj"), nome, criadoEm: new Date().toISOString().slice(0, 10) };
    db.lojas.push(novo);
    persistir();
    return structuredClone(novo);
  },
  async updateLoja(id, campos) { return atualizar(db.lojas, id, campos); },
  async wipeLancamentosDaLoja() { throw new Error("Apagar base de dados da loja ainda não está disponível no modo local (sem Firestore)."); },
  async removeLoja() { throw new Error("Excluir loja ainda não está disponível no modo local (sem Firestore)."); },

  /* ---------- grupos de cupons ---------- */
  async listGrupos() {
    const lojaId = await lojaAtualIdOuErro();
    return structuredClone(db.grupos.filter((g) => g.lojaId === lojaId));
  },
  async addGrupo(dados) {
    const lojaId = await lojaAtualIdOuErro();
    const novo = { id: novoId("gp"), lojaId, ...dados };
    db.grupos.push(novo);
    persistir();
    return structuredClone(novo);
  },
  async updateGrupo(id, campos) { return atualizar(db.grupos, id, campos); },
  async removeGrupo(id) { return remover(db.grupos, id); },


  /* ---------- listas de configuração ---------- */
  async getListas() { return structuredClone(db.listas); },
  async saveLista(chave, valores) {
    db.listas[chave] = structuredClone(valores);
    persistir();
    return structuredClone(db.listas[chave]);
  },

  /* ---------- caderno da Equipe ---------- */
  async getCadernoEquipe() { return { itens: structuredClone(db.cadernoEquipe || {}), secoes: {} }; },
  async getEquipe() { return structuredClone(db.equipe || []); },
  async saveEquipe(membros) { db.equipe = structuredClone(membros); persistir(); return membros; },
  async saveItensCaderno(secao, membro, lista) {
    db.cadernoEquipe = db.cadernoEquipe || {};
    db.cadernoEquipe[secao] = { ...(db.cadernoEquipe[secao] || {}), [membro]: structuredClone(lista) };
    persistir();
    return lista;
  },

  /* ---------- PARCEIROS ---------- */
  async listParceiros() {
    const lojaId = await lojaAtualIdOuErro();
    return structuredClone(db.parceiros.filter((p) => p.lojaId === lojaId && !p.ehCampanha));
  },
  // sem filtro de loja — usado pelo comparativo "parceiros por loja" no Início
  async listParceirosTodasLojas() { return structuredClone(db.parceiros.filter((p) => !p.ehCampanha)); },
  async getParceiro(id) {
    const p = db.parceiros.find((x) => x.id === id);
    return p ? structuredClone(p) : null;
  },
  // já são parceiros ativos/fechados
  async listParceirosFechados() {
    const lojaId = await lojaAtualIdOuErro();
    return db.parceiros.filter((p) => p.ehParceiro && p.lojaId === lojaId).map((p) => structuredClone(p));
  },
  /* ---------- CAMPANHAS (ver firestore.js) ---------- */
  async listCampanhas() {
    const lojaId = await lojaAtualIdOuErro();
    return structuredClone(db.parceiros.filter((p) => p.lojaId === lojaId && p.ehCampanha));
  },
  async addCampanha(dados) {
    const lojaId = await lojaAtualIdOuErro();
    const novo = {
      id: novoId("cp"), lojaId, ehCampanha: true, ehParceiro: true, statusProspeccao: "Campanha",
      nome: dados.nome, cupom: dados.cupom, descontoBase: Number(dados.descontoBase) || 20,
      dataInicio: dados.dataInicio || "", dataVencimento: dados.dataVencimento || "",
      observacoes: dados.observacoes || "", statusCupom: dados.statusCupom || "Ativo",
      tipo: "", responsavel: "", contato: "", local: "",
      dataCadastro: new Date().toISOString().slice(0, 10),
    };
    db.parceiros.push(novo);
    persistir();
    return structuredClone(novo);
  },
  async addParceiro(dados) {
    const lojaId = await lojaAtualIdOuErro();
    const novo = {
      id: novoId("pc"),
      lojaId,
      area: dados.area || "",
      nome: dados.nome,
      local: dados.local || "",
      enderecoRua: dados.enderecoRua || "", enderecoNumero: dados.enderecoNumero || "",
      enderecoCep: dados.enderecoCep || "", enderecoBairro: dados.enderecoBairro || "",
      contato: dados.contato || "",
      tipo: dados.tipo || "",
      tipoDetalhe: dados.tipoDetalhe || "",
      responsavel: dados.responsavel || "",
      observacoes: dados.observacoes || "",
      prioridade: dados.prioridade || "",
      statusProspeccao: dados.statusProspeccao || "Prospecção",
      dataCadastro: new Date().toISOString().slice(0, 10),
      ehParceiro: false,
      cupom: "", statusCupom: "", periodoDesconto: "",
      dataInicio: "", dataVencimento: "",
      lat: null, lng: null, localGeocodado: "",
    };
    db.parceiros.push(novo);
    persistir();
    return structuredClone(novo);
  },
  async updateParceiro(id, campos) { return atualizar(db.parceiros, id, campos); },
  async removeParceiro(id) {
    db.lancamentos = db.lancamentos.filter((l) => l.parceiroId !== id);
    return remover(db.parceiros, id);
  },
  // transforma um prospecto em parceiro fechado (preenche os campos de cupom)
  async fecharParceria(id, dadosCupom) {
    return atualizar(db.parceiros, id, { ...dadosCupom, ehParceiro: true, statusProspeccao: "Fechado" });
  },

  /* ---------- LANÇAMENTOS (Base de Dados) ---------- */
  async lancamentosDoParceiro(parceiroId) {
    return db.lancamentos
      .filter((l) => l.parceiroId === parceiroId)
      .map(enrichLancamento)
      .sort((a, b) => (b.dataInicio || "").localeCompare(a.dataInicio || ""));
  },
  async listLancamentosTodasLojas() { return db.lancamentos.map(enrichLancamento); },
  async listLancamentos() {
    const lojaId = await lojaAtualIdOuErro();
    return db.lancamentos.filter((l) => l.lojaId === lojaId).map(enrichLancamento);
  },
  async addLancamento(dados) {
    const lojaId = await lojaAtualIdOuErro();
    const novo = {
      id: novoId("lz"),
      lojaId,
      parceiroId: dados.parceiroId,
      dataInicio: dados.dataInicio,
      dataFim: dados.dataFim || dados.dataInicio,
      periodoTipo: dados.periodoTipo || "dia",
      periodoLabel: dados.periodoLabel || "",
      quantidadeUso: Number(dados.quantidadeUso) || 0,
      faturamentoCupom: Number(dados.faturamentoCupom) || 0,
      faturamentoTotal: Number(dados.faturamentoTotal) || 0,
      faturamentoDelivery: Number(dados.faturamentoDelivery) || 0,
      observacoes: dados.observacoes || "",
    };
    db.lancamentos.push(novo);
    persistir();
    return enrichLancamento(novo);
  },
  // grava vários lançamentos de uma vez (um período, vários cupons) — um só save no final
  async addLancamentosLote(linhas) {
    const lojaId = await lojaAtualIdOuErro();
    const novos = linhas.map((dados) => ({
      id: novoId("lz"),
      lojaId,
      parceiroId: dados.parceiroId,
      dataInicio: dados.dataInicio,
      dataFim: dados.dataFim || dados.dataInicio,
      periodoTipo: dados.periodoTipo || "dia",
      periodoLabel: dados.periodoLabel || "",
      quantidadeUso: Number(dados.quantidadeUso) || 0,
      faturamentoCupom: Number(dados.faturamentoCupom) || 0,
      faturamentoTotal: Number(dados.faturamentoTotal) || 0,
      faturamentoDelivery: Number(dados.faturamentoDelivery) || 0,
      observacoes: dados.observacoes || "",
    }));
    db.lancamentos.push(...novos);
    persistir();
    return novos.map(enrichLancamento);
  },
  async updateLancamento(id, campos) {
    const l = db.lancamentos.find((x) => x.id === id);
    if (!l) return null;
    Object.assign(l, {
      ...campos,
      quantidadeUso: campos.quantidadeUso !== undefined ? Number(campos.quantidadeUso) : l.quantidadeUso,
      faturamentoCupom: campos.faturamentoCupom !== undefined ? Number(campos.faturamentoCupom) : l.faturamentoCupom,
      faturamentoTotal: campos.faturamentoTotal !== undefined ? Number(campos.faturamentoTotal) : l.faturamentoTotal,
      faturamentoDelivery: campos.faturamentoDelivery !== undefined ? Number(campos.faturamentoDelivery) : l.faturamentoDelivery,
    });
    persistir();
    return enrichLancamento(l);
  },
  async removeLancamento(id) { return remover(db.lancamentos, id); },

  /* ---------- CRM (Fase 2/3 — só existe no backend Firestore, ver firestore.js) ---------- */
  async listPartners() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async getPartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async addPartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async updatePartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async removePartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async interactionsDoPartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async addInteraction() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async removeInteraction() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async campaignPartnersDoPartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async getCampaign() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async couponPartnersDoPartner() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async getCoupon() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async listTasksGerais() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async listTasksTodasLojas() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async addTaskGeral() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async updateTaskGeral() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },
  async removeTaskGeral() { throw new Error("Este recurso do novo CRM ainda não está disponível no modo local (sem Firestore)."); },

  /* ---------- BACKUP ---------- */
  async exportAll() {
    return structuredClone({ parceiros: db.parceiros, lancamentos: db.lancamentos, listas: db.listas, lojas: db.lojas });
  },
  async importAll(data) {
    ["parceiros", "lancamentos", "lojas"].forEach((k) => {
      if (Array.isArray(data[k])) db[k] = structuredClone(data[k]);
    });
    if (data.listas) db.listas = structuredClone(data.listas);
    persistir();
  },
};

/* ---------- Seleção de backend ----------
   USE_FIRESTORE=false → local em localStorage (acima).
   USE_FIRESTORE=true  → importa o backend Firestore dinamicamente
   (assim o SDK do Firebase só é baixado quando realmente usado).
   Os dois objetos implementam a MESMA API — as telas não mudam. */
let store = localStore;
if (USE_FIRESTORE) {
  try {
    const mod = await import("./firestore.js");
    store = mod.firestoreStore;
    console.info("Usando Firestore como backend.");
  } catch (e) {
    console.warn("Firestore indisponível — usando localStorage como fallback.", e);
  }
}

export { store };
