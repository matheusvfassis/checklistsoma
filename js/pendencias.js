/* ============================================================
   Pendências da manutenção (cartões abertos no Trello).

   A lista vem da planilha Google, que lê o Trello de hora em hora.
   Se ela não responder, vale o arquivo pendencias.json publicado
   com o app, desde que seja mais novo que a cópia do celular.
   O celular baixa quando vê internet e guarda uma cópia: no campo,
   sem rede, vale a última que ele conseguiu baixar.

   No checklist, as pendências da máquina aparecem no topo, cada
   uma com Continua / Resolvido / Não sei. Por padrão a pergunta é
   feita no primeiro checklist DA SEMANA de cada máquina, neste
   aparelho (ou de novo quando entra cartão novo nela). Nos outros
   dias a lista aparece só para leitura.
   "perguntar": "sempre" no pendencias.json faz perguntar em todo
   checklist.
   ============================================================ */
import * as db from './db.js';
import { dataLocal } from './turno.js';
import { ENVIO_URL } from './config.js';

export const RESPOSTAS = [
  ['c', 'Continua'],
  ['r', 'Resolvido'],
  ['n', 'Não sei'],
];
export const rotuloResposta = (r) => (RESPOSTAS.find(([v]) => v === r) || [, ''])[1];

/* aceita só o formato esperado: arquivo estranho não entra */
function valida(o) {
  if (!o || typeof o !== 'object' || typeof o.versao !== 'string' || !o.maquinas) return null;
  const maquinas = {};
  for (const [id, lista] of Object.entries(o.maquinas)) {
    if (!Array.isArray(lista)) continue;
    maquinas[id] = lista
      .filter((p) => p && /^[A-Za-z0-9]{4,12}$/.test(p.c) && typeof p.t === 'string' && p.t.trim())
      .map((p) => ({ c: p.c, t: p.t.trim().slice(0, 200) }));
  }
  return {
    versao: o.versao.slice(0, 30),
    gerado: String(o.gerado || '').slice(0, 30),
    perguntar: o.perguntar === 'sempre' ? 'sempre' : 'semana',
    maquinas,
  };
}

async function baixar(url, espera) {
  /* rede fraca no campo não pode prender nada: roda em segundo
     plano e desiste sozinho                                     */
  const corte = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const relogio = corte ? setTimeout(() => corte.abort(), espera) : null;
  try {
    const r = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: corte ? corte.signal : undefined });
    return r.ok ? valida(await r.json()) : null;
  } catch { return null; /* sem rede ou resposta quebrada */ }
  finally { if (relogio) clearTimeout(relogio); }
}

/* chamada ao abrir o app e ao abrir o checklist. Sem rede, não faz
   nada e fica a cópia guardada. */
export async function atualizarPendencias() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const daPlanilha = ENVIO_URL ? await baixar(`${ENVIO_URL}?pendencias=1`, 25000) : null;
  if (daPlanilha) { await db.guardar('pendencias', daPlanilha); return; }
  const doArquivo = await baixar('pendencias.json?t=' + Date.now(), 6000);
  if (!doArquivo) return;
  const guardada = await listaGuardada();
  if (!guardada || doArquivo.versao > guardada.versao) await db.guardar('pendencias', doArquivo);
}
export async function listaGuardada() {
  return valida(await db.ler('pendencias'));
}

/* segunda-feira da semana de uma data AAAA-MM-DD */
export function semanaDe(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return dataLocal(dt);
}

/* o que mostrar no checklist desta máquina:
   { itens, perguntar, gerado } — itens vazio = não mostra o bloco */
export async function pendenciasDoChecklist(maquinaId) {
  const lista = await listaGuardada();
  const itens = (lista && lista.maquinas[maquinaId]) || [];
  if (!itens.length) return { itens: [], perguntar: false, gerado: '' };
  if (lista.perguntar === 'sempre') return { itens, perguntar: true, gerado: lista.gerado, versao: lista.versao };
  const ultima = await db.ler('pendResp:' + maquinaId);
  /* cartão arquivado some da lista sem perguntar de novo; cartão
     que ainda não foi respondido nesta semana reabre a pergunta  */
  const respondida = ultima && Array.isArray(ultima.cartoes) && ultima.semana === semanaDe(dataLocal())
    && itens.every((p) => ultima.cartoes.includes(p.c));
  return { itens, perguntar: !respondida, gerado: lista.gerado, versao: lista.versao };
}

export async function marcarRespondida(maquinaId, cartoes) {
  await db.guardar('pendResp:' + maquinaId, { cartoes, semana: semanaDe(dataLocal()) });
}
