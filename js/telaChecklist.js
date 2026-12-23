/* ============================================================
   Tela do checklist de saída da oficina.

   Os itens são montados a partir de config.js, não escritos
   no HTML: mudar a lista lá muda a tela, sem mexer aqui.

   Marcar N/C abre o campo de observação e já põe o cursor nele,
   porque é essa frase que vira ordem de serviço. Sem ela o
   checklist não salva — mas N/C nunca impede operar.
   ============================================================ */
import { checklistDa, ehBasculante } from './config.js';
import * as db from './db.js';
import { validarChecklist } from './checklist.js';
import { dataLocal, turnoDe, idDoTurno } from './turno.js';
import { nomeMaquina } from './planilha.js';
import { esc } from './texto.js';
import { lerNumero, lerOpcional } from './numero.js';
import { RESPOSTAS, pendenciasDoChecklist, marcarRespondida, atualizarPendencias } from './pendencias.js';

const $ = (s) => document.querySelector(s);
const brData = (iso) => (iso || '').split('-').reverse().join('/');
const num = (v) => {
  const s = String(v ?? '').trim().replace(',', '.');
  return s === '' ? NaN : Number(s);
};
const novoId = () =>
  Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

const form = $('#form-checklist');
let maquinaId = null;
let aoSair = null;
/* pendências da máquina aberta: { itens, perguntar, versao, gerado } */
let pend = { itens: [], perguntar: false };
/* muda a cada checklist aberto ou salvo: lista que chega atrasada
   só entra no checklist que a pediu                             */
let abertura = 0;
let buscando = false;

/* ---------- pendências da manutenção, no topo ---------- */
function montarPendencias() {
  const alvo = $('#pendencias-checklist');
  alvo.innerHTML = '';
  alvo.hidden = false;
  if (!pend.itens.length) {
    /* vazio precisa dizer por quê: sem pendência é diferente de
       lista que ainda não chegou                                */
    const p = document.createElement('p');
    p.className = 'pend-intro pend-vazia';
    p.textContent = buscando ? 'Buscando as pendências da manutenção…'
      : pend.semLista ? 'A lista de pendências da manutenção ainda não chegou neste celular. Pode fazer o checklist normalmente.'
        : `Nenhuma pendência da manutenção para esta máquina${pend.gerado ? ` (lista de ${pend.gerado})` : ''}.`;
    alvo.append(p);
    return;
  }

  const titulo = document.createElement('h3');
  titulo.className = 'secao-checklist';
  titulo.textContent = `Pendências desta máquina (${pend.itens.length})`;
  alvo.append(titulo);

  const intro = document.createElement('p');
  intro.className = 'pend-intro';
  intro.textContent = pend.perguntar
    ? 'Problemas já registrados na manutenção. Olhe a máquina e responda cada um.'
    : 'Já conferidas hoje. Se alguma mudou, escreva em Observações gerais.';
  alvo.append(intro);

  pend.itens.forEach((p, n) => {
    const div = document.createElement('div');
    div.className = 'item-checklist item-pendencia' + (pend.perguntar ? '' : ' so-leitura');
    div.dataset.cartao = p.c;
    div.innerHTML = `<span class="nome">${esc(p.t)}</span>`
      + (pend.perguntar
        ? '<div class="marcacao tres">'
          + RESPOSTAS.map(([v, rot]) =>
            `<label class="r-${v}"><input type="radio" name="pend${n}" value="${v}"><span>${rot}</span></label>`).join('')
          + '</div>'
        : '');
    div.addEventListener('change', () => { div.classList.remove('pendente'); atualizarProgresso(); });
    alvo.append(div);
  });

  const depois = document.createElement('p');
  depois.className = 'pend-depois';
  const seta = document.createElement('span');
  seta.className = 'seta'; seta.setAttribute('aria-hidden', 'true'); seta.textContent = '⬇';
  const txt = document.createElement('span');
  const forte = document.createElement('strong'); forte.textContent = 'NOVO';
  txt.append('Abaixo, o checklist de sempre: aponte só o que for ', forte, '.');
  depois.append(seta, txt);
  alvo.append(depois);
}

/* a lista nova chegou com o checklist aberto: entra na hora, sem
   perder resposta já marcada nem fazer a tela pular             */
async function receberLista(id, vez) {
  const nova = await pendenciasDoChecklist(id);
  if (vez !== abertura) return;
  buscando = false;
  const chave = (p) => JSON.stringify([p.perguntar, p.itens]);
  if (nova.itens.length && chave(nova) === chave(pend)) { pend = nova; return; }

  const marcadas = new Map(coletarPendencias().filter((p) => p.r).map((p) => [p.c, p.r]));
  const itens = $('#itens-checklist');
  const antes = itens.getBoundingClientRect().top;
  pend = nova;
  montarPendencias();
  for (const div of document.querySelectorAll('#pendencias-checklist .item-pendencia')) {
    const campo = div.querySelector(`input[value=${marcadas.get(div.dataset.cartao) || 'x'}]`);
    if (campo) campo.checked = true;
  }
  atualizarProgresso();
  /* já passou das pendências: mantém no lugar o item que está vendo */
  if (antes < 0) window.scrollBy(0, itens.getBoundingClientRect().top - antes);
}

function coletarPendencias() {
  if (!pend.perguntar) return [];
  return [...document.querySelectorAll('#pendencias-checklist .item-pendencia')].map((div) => {
    const r = div.querySelector('input[type=radio]:checked');
    return { c: div.dataset.cartao, t: div.querySelector('.nome').textContent, r: r ? r.value : '' };
  });
}

/* ---------- montagem dos itens ---------- */
function montarItens() {
  const alvo = $('#itens-checklist');
  alvo.innerHTML = '';
  let n = 0;

  for (const secao of checklistDa(maquinaId)) {
    const titulo = document.createElement('h3');
    titulo.className = 'secao-checklist';
    titulo.textContent = secao.secao;
    alvo.append(titulo);

    for (const item of secao.itens) {
      const campo = 'item' + (n++);
      const div = document.createElement('div');
      div.className = 'item-checklist';
      div.dataset.item = item;
      div.innerHTML =
        `<span class="nome">${esc(item)}</span>`
        + '<div class="marcacao">'
        + `<label class="ok"><input type="radio" name="${campo}" value="ok"><span>OK</span></label>`
        + `<label class="nc"><input type="radio" name="${campo}" value="nc"><span>N/C</span></label>`
        + '</div>'
        + '<input type="text" class="obs-item" autocomplete="off" placeholder="O que houve?" hidden>';

      div.addEventListener('change', () => {
        const naoConforme = div.querySelector('input[value=nc]').checked;
        const obs = div.querySelector('.obs-item');
        const apareceuAgora = naoConforme && obs.hidden;
        obs.hidden = !naoConforme;
        div.classList.remove('pendente');
        atualizarProgresso();
        if (apareceuAgora) obs.focus();
      });

      alvo.append(div);
    }
  }
}

/* O checklist tem três telas de rolagem. Sem isto, só rolando
   até o fim para descobrir quanto falta.                      */
function atualizarProgresso() {
  /* as pendências a responder contam junto com os itens */
  const itens = [...document.querySelectorAll('#itens-checklist .item-checklist, #pendencias-checklist .item-pendencia:not(.so-leitura)')];
  const marcados = itens.filter((d) => d.querySelector('input[type=radio]:checked')).length;
  const completo = marcados === itens.length;
  const alvo = $('#checklist-progresso');
  alvo.textContent = completo
    ? `${itens.length} de ${itens.length} — pode salvar`
    : `${marcados} de ${itens.length} marcados`;
  alvo.classList.toggle('completo', completo);
}

function coletar() {
  const itens = {};
  const obsItens = {};
  for (const div of document.querySelectorAll('#itens-checklist .item-checklist')) {
    const marcado = div.querySelector('input[type=radio]:checked');
    if (marcado) itens[div.dataset.item] = marcado.value;
    const obs = div.querySelector('.obs-item').value.trim();
    if (obs) obsItens[div.dataset.item] = obs;
  }
  return { itens, obsItens };
}

/* deixa visível QUAL item falta, em vez de só dizer quantos */
function marcarPendentes({ itens, obsItens }) {
  let primeiro = null;
  for (const div of document.querySelectorAll('#itens-checklist .item-checklist')) {
    const item = div.dataset.item;
    const falta = !itens[item]
      || (itens[item] === 'nc' && !String(obsItens[item] ?? '').trim());
    div.classList.toggle('pendente', falta);
    if (falta && !primeiro) primeiro = div;
  }
  return primeiro;
}

function mostrar(tipo, titulo, linhas) {
  $('#mensagens-checklist').innerHTML = `<div class="msg ${tipo}"><strong>${esc(titulo)}</strong>`
    + linhas.map((t) => `<div>${esc(t)}</div>`).join('') + '</div>';
}

/* ---------- salvar ---------- */
async function salvar(ev) {
  ev.preventDefault();
  $('#mensagens-checklist').innerHTML = '';

  const marcacoes = coletar();
  const respostas = coletarPendencias();
  const semResposta = respostas.filter((p) => !p.r);
  const checklist = {
    id: novoId(),
    data: dataLocal(),
    turno: idDoTurno(turnoDe()),
    operador: form.elements.operador.value.trim(),
    maquina: maquinaId,
    hIni: ehBasculante(maquinaId) ? lerOpcional(form.elements.hIni.value) : num(form.elements.hIni.value),
    ...marcacoes,
    obsGerais: form.elements.obsGerais.value.trim(),
    criadoEm: new Date().toISOString(),
    entregue: false,
  };
  if (ehBasculante(maquinaId)) checklist.km = lerNumero(form.elements.km.value);
  if (respostas.length) { checklist.pend = respostas; checklist.pendVer = pend.versao; }

  const { erros } = validarChecklist(checklist);
  if (semResposta.length) {
    erros.unshift(semResposta.length === 1
      ? `Responda a pendência do topo: ${semResposta[0].t}.`
      : `Responda as ${semResposta.length} pendências do topo.`);
  }
  if (erros.length) {
    /* a primeira que falta, de cima para baixo: pendências antes */
    let primeiro = null;
    for (const div of document.querySelectorAll('#pendencias-checklist .item-pendencia:not(.so-leitura)')) {
      const falta = !div.querySelector('input[type=radio]:checked');
      div.classList.toggle('pendente', falta);
      if (falta && !primeiro) primeiro = div;
    }
    const primeiroItem = marcarPendentes(marcacoes);
    primeiro = primeiro || primeiroItem;
    mostrar('erro', 'Falta corrigir:', erros);
    (primeiro || $('#mensagens-checklist')).scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  abertura++;
  await db.salvarChecklist(checklist);
  await db.guardar('ultimoOperador', checklist.operador);
  if (respostas.length) await marcarRespondida(maquinaId, respostas.map((p) => p.c));
  aoSair({ maquina: maquinaId, hIni: checklist.hIni, km: checklist.km, operador: checklist.operador });
}

/* ---------- entrada ---------- */
export function ligarTelaChecklist(sair) {
  aoSair = sair;
  form.addEventListener('submit', salvar);
  $('#btn-voltar-checklist').addEventListener('click', () => { abertura++; aoSair(null); });
}

export async function abrirChecklist(id) {
  maquinaId = id;
  form.reset();
  montarItens();   // caminhão e máquina têm listas diferentes
  const caminhao = ehBasculante(id);
  $('#checklist-km').hidden = !caminhao;
  $('#checklist-h-opcional').hidden = !caminhao;
  $('#checklist-quem').textContent = caminhao ? 'Motorista' : 'Operador';
  $('#btn-salvar-checklist').textContent = caminhao ? 'Salvar e liberar o caminhão' : 'Salvar e liberar a máquina';
  $('#mensagens-checklist').innerHTML = '';
  /* mostra a lista guardada na hora, sem ninguém esperar download;
     se houver rede, a nova entra assim que chegar              */
  const vez = ++abertura;
  pend = await pendenciasDoChecklist(id);
  if (vez !== abertura) return;
  buscando = navigator.onLine !== false;
  montarPendencias();
  atualizarPendencias().catch(() => {}).then(() => receberLista(id, vez));
  atualizarProgresso();
  $('#checklist-maquina').textContent = nomeMaquina(id);

  const t = turnoDe();
  $('#checklist-turno').textContent =
    `Vale para o turno ${t.turno === 'noite' ? 'da noite' : 'do dia'} (${brData(t.dia).slice(0, 5)}).`;

  const op = await db.ler('ultimoOperador');
  if (op) form.elements.operador.value = op;
  window.scrollTo(0, 0);
}
