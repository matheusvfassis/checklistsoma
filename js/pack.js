/* ============================================================
   Formato de transporte por QR code.
   Objetivo: caber MUITA linha em POUCO pixel, porque quem lê é
   uma câmera apontada para uma tela — quanto menos denso o QR,
   mais rápido e confiável o scan.

   S3 (atual): cada envio leva o próprio dicionário. Todo texto
   que aparece (operador, máquina, local, serviço, item de
   checklist, observação) vai UMA vez no começo, e as linhas
   apontam para ele por número. "Compactação de Resíduos" 30
   vezes na semana custa o texto uma vez só.

   Por que o dicionário viaja junto, em vez de usar as listas de
   config.js: o celular do operador só se atualiza quando vê
   internet. Celular com lista velha + supervisora com lista nova
   = "serviço nº 3" vira outro serviço, sem erro nenhum. Com o
   dicionário dentro do QR, a versão de cada aparelho não importa
   — vale também para os itens do checklist, que vão nomeados.

   Corpo: dicionário # registros # itens do checklist # checklists
   S2 (sem checklist) e S1 (por índice, listas congeladas abaixo)
   continuam sendo lidos: celular sem rede passa semanas sem
   atualizar.
   ============================================================ */
import { itensDa } from './config.js';

const BYTES_POR_QR = 400;   // mantém o QR em ~57-85 módulos: lê de primeira

/* encodeURIComponent já protege "," "|" "#" e espaço; falta "~" e "*" */
const esc = (s) => encodeURIComponent(String(s ?? ''))
  .replace(/~/g, '%7E').replace(/\*/g, '%2A');

/* QR adulterado não pode derrubar a leitura dos outros */
const desesc = (s) => {
  try { return decodeURIComponent(s || ''); } catch { return ''; }
};

const dataCompacta = (iso) => iso.slice(2).replace(/-/g, '');            // 2026-09-04 -> 260904
const dataLonga = (c) => `20${c.slice(0, 2)}-${c.slice(2, 4)}-${c.slice(4, 6)}`;

/* ---------------- S3: geração ---------------- */
export function empacotar(registros, checklists = []) {
  if (!registros.length && !checklists.length) return [];

  const termos = [];
  const posicao = new Map();
  const ref = (valor) => {
    const s = String(valor ?? '');
    if (s === '') return '';
    if (!posicao.has(s)) { posicao.set(s, termos.length); termos.push(s); }
    return posicao.get(s).toString(36);
  };

  const linhas = registros.map((r) => [
    r.id,
    dataCompacta(r.data),
    ref(r.operador),
    ref(r.maquina),
    String(r.hIni),
    String(r.hFim),
    ref(r.local),
    ref(r.vala),
    ref(r.atividade),
    ref(r.obs),
  ].join(','));

  /* a ordem dos itens vai junto: quem recebe lê a marcação pela
     lista DO ENVIO, não pela lista que tem instalada           */
  const itens = [...new Set(checklists.flatMap((c) => itensDa(c.maquina)))];
  const linhasChecklist = checklists.map((c) => [
    c.id,
    dataCompacta(c.data),
    ref(c.turno),
    ref(c.operador),
    ref(c.maquina),
    String(c.hIni ?? ''),
    itens.map((i) => (c.itens && c.itens[i] === 'nc' ? '0' : '1')).join(''),
    itens.map((i, n) => [n, i])
      .filter(([, i]) => c.obsItens && String(c.obsItens[i] ?? '').trim())
      .map(([n, i]) => `${n.toString(36)}:${ref(String(c.obsItens[i]).trim())}`)
      .join(';'),
    ref(c.obsGerais),
    c.criadoEm ? Date.parse(c.criadoEm).toString(36) : '',
  ].join(','));

  /* os refs dos nomes dos itens precisam entrar no dicionário
     ANTES de ele ser serializado — senão os nomes não viajam  */
  const refsItens = itens.map(ref).join(',');

  /* 5ª parte: respostas às pendências da manutenção, uma por
     linha (checklist, cartão, texto, resposta c/r/n). Leitor
     antigo só lê as 4 primeiras partes e ignora esta.          */
  const linhasPend = checklists.flatMap((c) => (c.pend || [])
    .filter((p) => p && p.c && /^[crn]$/.test(p.r))
    .map((p) => [c.id, ref(p.c), ref(p.t), p.r].join(',')));

  const dicionario = termos.map(esc).join(',');

  const partesCorpo = [dicionario, linhas.join('~'), refsItens, linhasChecklist.join('~')];
  if (linhasPend.length) partesCorpo.push(linhasPend.join('~'));
  const corpo = partesCorpo.join('#');

  /* corta em pedaços do mesmo tamanho; quem recebe junta tudo
     antes de ler, então o corte pode cair em qualquer lugar    */
  const pedacos = [];
  for (let i = 0; i < corpo.length; i += BYTES_POR_QR) {
    pedacos.push(corpo.slice(i, i + BYTES_POR_QR));
  }
  const sid = Math.random().toString(36).slice(2, 7).padEnd(5, '0');
  return pedacos.map((p, i) => `S3|${i + 1}|${pedacos.length}|${sid}|${p}`);
}

/* ---------------- S3 e S2: leitura ---------------- */
function lerDicionario(corpo) {
  const partes = corpo.split('#');
  const cabeca = partes[0] || '';
  return {
    termos: cabeca === '' ? [] : cabeca.split(',').map(desesc),
    registros: partes[1] || '',
    itens: partes[2] || '',
    checklists: partes[3] || '',
    pendencias: partes[4] || '',
  };
}

function lerS2ouS3(corpo) {
  const { termos, registros, itens, checklists, pendencias } = lerDicionario(corpo);
  const termo = (c) => (c === '' || c === undefined ? '' : (termos[parseInt(c, 36)] ?? ''));

  const regs = registros.split('~').map((txt) => {
    const c = txt.split(',');
    if (c.length !== 10 || !c[0]) return null;
    return {
      id: c[0],
      data: dataLonga(c[1]),
      operador: termo(c[2]),
      maquina: termo(c[3]),
      hIni: Number(c[4]),
      hFim: Number(c[5]),
      local: termo(c[6]),
      vala: termo(c[7]),
      atividade: termo(c[8]),
      obs: termo(c[9]),
      criadoEm: 0,
      entregue: true,
    };
  }).filter(Boolean);

  const nomesItens = itens === '' ? [] : itens.split(',').map(termo);
  const chks = checklists.split('~').map((txt) => {
    const c = txt.split(',');
    if (c.length !== 10 || !c[0]) return null;
    const marcas = c[6] || '';
    const marcados = {};
    nomesItens.forEach((nome, n) => { marcados[nome] = marcas[n] === '0' ? 'nc' : 'ok'; });
    const obsItens = {};
    for (const par of (c[7] || '').split(';')) {
      if (!par) continue;
      const [pos, txtRef] = par.split(':');
      const nome = nomesItens[parseInt(pos, 36)];
      if (nome) obsItens[nome] = termo(txtRef);
    }
    return {
      id: c[0],
      data: dataLonga(c[1]),
      turno: termo(c[2]),
      operador: termo(c[3]),
      maquina: termo(c[4]),
      hIni: c[5] === '' ? null : Number(c[5]),
      itens: marcados,
      obsItens,
      obsGerais: termo(c[8]),
      criadoEm: c[9] ? new Date(parseInt(c[9], 36)).toISOString() : '',
      entregue: true,
    };
  }).filter(Boolean);

  /* respostas às pendências: penduradas no checklist de origem */
  const porId = new Map(chks.map((c) => [c.id, c]));
  for (const txt of pendencias ? pendencias.split('~') : []) {
    const [cid, cartao, texto, r] = txt.split(',');
    const c = porId.get(cid);
    if (!c || !/^[crn]$/.test(r || '')) continue;
    (c.pend = c.pend || []).push({ c: termo(cartao), t: termo(texto), r });
  }

  return { registros: regs, checklists: chks };
}

/* ---------------- S1: só leitura ----------------
   Formato antigo, que mandava a POSIÇÃO na lista em vez do texto.
   Continua sendo lido porque celular sem internet pode passar
   semanas sem atualizar. As listas abaixo são as da época,
   congeladas — NÃO editar, nem quando config.js mudar.         */
const LISTAS_S1 = {
  maquinas: ['EH05', 'EH09', 'EP02', 'PP01', 'RE01', 'TE03', 'TEA279', 'TEA340', 'TP44', 'TP45', 'TP52'],
  operadores: ['Armando', 'Elismar', 'Glauber', 'Gustavo', 'Pedro'],
  locais: ['Classe I', 'Classe II', 'Classe II A'],
  atividades: ['Compactação de resíduos', 'Empurrar material', 'Cobertura de manta',
    'Ampliação Classe II', 'Rampa', 'Pátio'],
};

function valorS1(campo, lista) {
  if (!campo) return '';
  if (campo[0] === '*') return desesc(campo.slice(1));
  return lista[Number(campo)] ?? '';
}

function lerS1(corpo) {
  const registros = corpo.split('~').map((txt) => {
    const c = txt.split(',');
    if (c.length < 9) return null;
    return {
      id: c[0],
      data: dataLonga(c[1]),
      operador: valorS1(c[2], LISTAS_S1.operadores),
      maquina: valorS1(c[3], LISTAS_S1.maquinas),
      hIni: Number(c[4]),
      hFim: Number(c[5]),
      local: valorS1(c[6], LISTAS_S1.locais),
      vala: desesc(c[7]),
      atividade: valorS1(c[8], LISTAS_S1.atividades),
      obs: desesc(c[9] || ''),
      criadoEm: 0,
      entregue: true,
    };
  }).filter(Boolean);
  return { registros, checklists: [] };
}

/* Reconhece uma linha nossa em texto colado (WhatsApp, e-mail).
   Mora aqui, junto do formato, e não na tela: quando surgir um
   S4 é esta linha que precisa saber, e o teste cobre.          */
export const linhasDeTexto = (bruto) =>
  String(bruto || '').split(/\s+/).filter((l) => /^S[123]\|/.test(l));

/* ---- leitura: junta as partes até fechar o conjunto ---- */
export class Montador {
  constructor() { this.limpar(); }

  limpar() { this.sid = null; this.versao = null; this.total = 0; this.partes = new Map(); }

  /* devolve {ok, estado, registros?, checklists?} — "estado" alimenta a UI */
  receber(texto) {
    const m = /^(S[123])\|(\d+)\|(\d+)\|([a-z0-9]+)\|([\s\S]*)$/.exec(texto || '');
    if (!m) return { ok: false, estado: 'nao-e-nosso' };
    const [, versao, parteTxt, totalTxt, sid, corpo] = m;
    const parte = Number(parteTxt);
    const total = Number(totalTxt);
    if (parte < 1 || parte > total) return { ok: false, estado: 'nao-e-nosso' };

    if (this.sid !== sid || this.versao !== versao) this.limpar();
    this.sid = sid;
    this.versao = versao;
    this.total = total;

    const repetida = this.partes.has(parte);
    this.partes.set(parte, corpo);

    if (this.partes.size < this.total) {
      return {
        ok: true, estado: 'parcial', repetida,
        lidas: this.partes.size, total: this.total,
        faltando: Array.from({ length: this.total }, (_, i) => i + 1)
          .filter((n) => !this.partes.has(n)),
      };
    }

    const emOrdem = Array.from({ length: this.total }, (_, i) => this.partes.get(i + 1));
    const lido = versao === 'S1'
      ? lerS1(emOrdem.join('~'))
      : lerS2ouS3(emOrdem.join(''));
    const partesLidas = this.total;
    this.limpar();
    return {
      ok: true, estado: 'completo', partes: partesLidas,
      registros: lido.registros, checklists: lido.checklists,
    };
  }
}
