/* ============================================================
   Contrato de saída para o Excel.
   As 8 primeiras colunas são EXATAMENTE as que ela já usa hoje,
   na mesma ordem. "Vala" e "Observação" entram no fim, então
   quem já tem a planilha antiga pode simplesmente ignorá-las.

   Duas colunas nunca mais precisam ser digitadas:
     - "Máquina" vem do caderno/aparelho escolhido;
     - "Horas trabalhada" é subtração pura.
   ============================================================ */
import { MAQUINAS, ITENS_CHECKLIST, CHECKLIST_BASCULANTE, itensDa, ehBasculante } from './config.js';
import { partesDoId, rotuloTurno } from './turno.js';
import { naoConformidades } from './checklist.js';

export const COLUNAS = [
  { titulo: 'Data',             campo: 'data',      tipo: 'data',   largura: 12 },
  { titulo: 'Operador',         campo: 'operador',  tipo: 'texto',  largura: 14 },
  { titulo: 'Máquina',          campo: 'maquina',   tipo: 'texto',  largura: 18 },
  { titulo: 'H inicial',        campo: 'hIni',      tipo: 'numero', largura: 11 },
  { titulo: 'H final',          campo: 'hFim',      tipo: 'numero', largura: 11 },
  { titulo: 'Horas trabalhada', campo: 'horas',     tipo: 'numero', largura: 16 },
  { titulo: 'Local',            campo: 'local',     tipo: 'texto',  largura: 14 },
  { titulo: 'Tipo de serviço',  campo: 'atividade', tipo: 'texto',  largura: 26 },
  { titulo: 'Vala',             campo: 'vala',      tipo: 'texto',  largura: 8  },
  { titulo: 'Observação',       campo: 'obs',       tipo: 'texto',  largura: 30 },
];

export const horasDe = (r) => Math.round((r.hFim - r.hIni) * 10) / 10;

/* Horímetro na tela sempre com uma casa, como aparece no painel
   da máquina. "3050" e "3050,0" são o mesmo número, mas só o
   segundo parece a leitura que o operador acabou de fazer.     */
export const brHorimetro = (n) => Number(n).toFixed(1).replace('.', ',');

export const rotuloMaquina = (id) => {
  const m = MAQUINAS.find((x) => x.id === id);
  return m ? m.planilha : id;
};

export const nomeMaquina = (id) => {
  const m = MAQUINAS.find((x) => x.id === id);
  return m ? m.nome : id;
};

export function paraPlanilha(registros) {
  return registros
    .slice()
    .sort((a, b) => a.data.localeCompare(b.data)
      || rotuloMaquina(a.maquina).localeCompare(rotuloMaquina(b.maquina))
      || a.hIni - b.hIni)
    .map((r) => ({
      data: r.data,
      operador: r.operador,
      maquina: rotuloMaquina(r.maquina),
      hIni: r.hIni,
      hFim: r.hFim,
      horas: horasDe(r),
      local: r.local,
      atividade: r.atividade,
      vala: r.vala || '',
      obs: r.obs || '',
    }));
}

/* ------------------------------------------------------------
   Aba dos checklists. Um checklist por linha, uma coluna por
   item: é assim que ela consegue bater o olho numa semana
   inteira. O que exige ação fica junto, na coluna "Não
   conformidades" — e não espalhado em 14 colunas de observação.
   ------------------------------------------------------------ */
export const COLUNAS_CHECKLIST = [
  { titulo: 'Data',      campo: 'data',     tipo: 'data',   largura: 12 },
  { titulo: 'Hora',      campo: 'hora',     tipo: 'texto',  largura: 8 },
  { titulo: 'Turno',     campo: 'turno',    tipo: 'texto',  largura: 16 },
  { titulo: 'Operador',  campo: 'operador', tipo: 'texto',  largura: 14 },
  { titulo: 'Máquina',   campo: 'maquina',  tipo: 'texto',  largura: 18 },
  { titulo: 'Horímetro', campo: 'hIni',     tipo: 'numero', largura: 11 },
  ...ITENS_CHECKLIST.map((item) => ({
    titulo: item, campo: 'item:' + item, tipo: 'texto', largura: 16,
  })),
  { titulo: 'Não conformidades',   campo: 'naoConformidades', tipo: 'texto', largura: 50 },
  { titulo: 'Observações gerais',  campo: 'obsGerais',        tipo: 'texto', largura: 40 },
  /* respostas às pendências do Trello: "texto [cartão]: Continua | …"
     O código do cartão entre colchetes é o que a página de
     liberação de máquinas usa para achar o cartão.               */
  { titulo: 'Pendências (manutenção)', campo: 'pendencias', tipo: 'texto', largura: 60 },
];

/* caminhão: as mesmas colunas, menos o item que ele não tem, e as
   dele no fim. A linha das máquinas não muda em nada.          */
const ITENS_SO_CAMINHAO = CHECKLIST_BASCULANTE.flatMap((s) => s.itens).filter((i) => !ITENS_CHECKLIST.includes(i));
const COLUNAS_SO_CAMINHAO = [
  { titulo: 'Km', campo: 'km', tipo: 'numero', largura: 11 },
  ...ITENS_SO_CAMINHAO.map((item) => ({ titulo: item, campo: 'item:' + item, tipo: 'texto', largura: 16 })),
];
export const colunasChecklistDe = (checklists) => (checklists.some((c) => ehBasculante(c.maquina))
  ? [...COLUNAS_CHECKLIST, ...COLUNAS_SO_CAMINHAO] : COLUNAS_CHECKLIST);

/* ---------- viagens dos basculantes ----------
   As 7 primeiras colunas são as da Movimentação interna da Base
   SOMA, na mesma ordem: dá para copiar e colar direto.          */
export const COLUNAS_VIAGEM = [
  { titulo: 'Caminhão',            campo: 'placa' },
  { titulo: 'Data',                campo: 'data' },
  { titulo: 'Tipo de material',    campo: 'material' },
  { titulo: 'Origem',              campo: 'origem' },
  { titulo: 'Destino',             campo: 'destino' },
  { titulo: 'Objetivo',            campo: 'objetivo' },
  { titulo: 'Número de caçambas',  campo: 'viagens' },
  { titulo: 'Frota',               campo: 'frota' },
  { titulo: 'Motorista',           campo: 'motorista' },
  { titulo: 'Vala origem',         campo: 'valaOrigem' },
  { titulo: 'Vala destino',        campo: 'valaDestino' },
  /* do dia inteiro: só na primeira linha do dia, para a soma da
     coluna sair certa                                           */
  { titulo: 'Km inicial',          campo: 'kmIni' },
  { titulo: 'Km final',            campo: 'kmFim' },
  { titulo: 'Km rodado',           campo: 'km' },
  { titulo: 'H inicial',           campo: 'hIni' },
  { titulo: 'H final',             campo: 'hFim' },
  { titulo: 'Horas trabalhadas',   campo: 'horas' },
  { titulo: 'Observação',          campo: 'obs' },
];
export const placaDe = (id) => (MAQUINAS.find((m) => m.id === id) || {}).placa || rotuloMaquina(id);
export const viagensDe = (d) => d.trajetos.reduce((s, t) => s + t.n, 0);
/* horas do caminhão: null quando falta uma das leituras */
export const horasDiario = (d) => (Number.isFinite(d.hIni) && Number.isFinite(d.hFim) ? horasDe(d) : null);
export const kmDe = (d) => Math.round((d.kmFim - d.kmIni) * 10) / 10;
export function viagensParaPlanilha(d) {
  const feitos = d.trajetos.filter((t) => t.n > 0);
  /* dia sem viagem ainda leva uma linha, para não perder o km */
  const linhas = feitos.length ? feitos : [{ material: 'Sem viagem', origem: '', destino: '', objetivo: '', n: 0 }];
  return linhas.map((t, i) => ({
    placa: placaDe(d.maquina), data: d.data, material: t.material, origem: t.origem, destino: t.destino,
    objetivo: t.objetivo, viagens: t.n, frota: nomeMaquina(d.maquina), motorista: d.operador,
    valaOrigem: t.valaOrigem || '', valaDestino: t.valaDestino || '',
    ...(i === 0 ? {
      kmIni: d.kmIni, kmFim: d.kmFim, km: kmDe(d),
      hIni: d.hIni, hFim: d.hFim, horas: horasDiario(d), obs: d.obs || '',
    } : {}),
  }));
}
const ROTULO_PEND = { c: 'Continua', r: 'Resolvido', n: 'Não sei' };
export const textoPendencias = (c) => (c.pend || [])
  .filter((p) => ROTULO_PEND[p.r])
  .map((p) => `${p.t} [${p.c}]: ${ROTULO_PEND[p.r]}`).join(' | ');

const horaDoChecklist = (c) => {
  if (!c.criadoEm) return '';
  const d = new Date(c.criadoEm);
  return Number.isNaN(d.getTime()) ? ''
    : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function paraPlanilhaChecklist(checklists) {
  return checklists
    .slice()
    .sort((a, b) => (a.data + (a.criadoEm || '')).localeCompare(b.data + (b.criadoEm || '')))
    .map((c) => {
      const linha = {
        data: c.data,
        hora: horaDoChecklist(c),
        turno: c.turno ? rotuloTurno(partesDoId(c.turno)) : '',
        operador: c.operador,
        maquina: rotuloMaquina(c.maquina),
        hIni: c.hIni,
        naoConformidades: naoConformidades(c)
          .map(({ item, obs }) => `${item}: ${obs}`).join(' | '),
        obsGerais: c.obsGerais || '',
        pendencias: textoPendencias(c),
      };
      if (Number.isFinite(c.km)) linha.km = c.km;
      for (const item of itensDa(c.maquina)) {
        linha['item:' + item] = (c.itens && c.itens[item]) === 'nc' ? 'N/C' : 'OK';
      }
      return linha;
    });
}

/* CSV com BOM e ";" — o Excel em português abre direto,
   sem passar pelo assistente de importação.                   */
export function paraCsv(registros) {
  const linhas = paraPlanilha(registros);
  /* O Excel avalia como FÓRMULA toda célula que começa com
     = + - @ (ou tab/CR). Num CSV, aspas não protegem — ele
     avalia mesmo entre aspas. Então um operador que digitasse
     "=1+1" num campo "Outro" mandaria uma fórmula para rodar na
     máquina dela. O apóstrofo à frente desarma.
     O .xlsx não precisa disso: lá tudo vira <inlineStr>, que o
     Excel nunca interpreta como fórmula.                       */
  const desarmarFormula = (s) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);

  const campo = (v) => {
    const s = desarmarFormula(String(v ?? ''));
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const brData = (iso) => iso.split('-').reverse().join('/');
  const brNum = (n) => String(n).replace('.', ',');

  const saida = [COLUNAS.map((c) => campo(c.titulo)).join(';')];
  for (const l of linhas) {
    saida.push(COLUNAS.map((c) => {
      const v = l[c.campo];
      if (c.tipo === 'data') return campo(brData(v));
      if (c.tipo === 'numero') return campo(brNum(v));
      return campo(v);
    }).join(';'));
  }
  return '﻿' + saida.join('\r\n');
}
