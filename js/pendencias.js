/* ============================================================
   Pendências da manutenção (cartões abertos no Trello).

   A lista vem do arquivo pendencias.json, publicado junto com o
   app depois de cada conferência semanal. O celular baixa a lista
   quando vê internet e guarda uma cópia: no campo, sem rede, vale
   a última que ele conseguiu baixar.

   No checklist, as pendências da máquina aparecem no topo, cada
   uma com Continua / Resolvido / Não sei. Por padrão a pergunta é
   feita no primeiro checklist DA SEMANA de cada máquina, neste
   aparelho (ou de novo quando chega uma lista nova). Nos outros
   dias a lista aparece só para leitura.
   "perguntar": "sempre" no pendencias.json faz perguntar em todo
   checklist.
   ============================================================ */
import * as db from './db.js';
import { dataLocal } from './turno.js';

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

/* chamada ao abrir o app e ao abrir o checklist. Sem rede, não faz
   nada e fica a cópia guardada. O "?t=" passa por fora do cache. */
export async function atualizarPendencias() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  /* rede fraca no campo não pode prender ninguém esperando */
  const corte = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const relogio = corte ? setTimeout(() => corte.abort(), 6000) : null;
  try {
    const r = await fetch('pendencias.json?t=' + Date.now(), { cache: 'no-store', signal: corte ? corte.signal : undefined });
    if (!r.ok) return;
    const lista = valida(await r.json());
    if (lista) await db.guardar('pendencias', lista);
  } catch { /* sem rede ou arquivo quebrado: segue com a cópia */ }
  finally { if (relogio) clearTimeout(relogio); }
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
  const respondida = ultima && ultima.versao === lista.versao && ultima.semana === semanaDe(dataLocal());
  return { itens, perguntar: !respondida, gerado: lista.gerado, versao: lista.versao };
}

export async function marcarRespondida(maquinaId, versao) {
  await db.guardar('pendResp:' + maquinaId, { versao, semana: semanaDe(dataLocal()) });
}
