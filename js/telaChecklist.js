/* ============================================================
   Tela do checklist de saída da oficina.

   Os 14 itens são montados a partir de config.js, não escritos
   no HTML: mudar a lista lá muda a tela, sem mexer aqui.

   Marcar N/C abre o campo de observação e já põe o cursor nele,
   porque é essa frase que vira ordem de serviço. Sem ela o
   checklist não salva — mas N/C nunca impede operar.
   ============================================================ */
import { CHECKLIST } from './config.js';
import * as db from './db.js';
import { validarChecklist } from './checklist.js';
import { dataLocal, turnoDe, idDoTurno } from './turno.js';
import { nomeMaquina } from './planilha.js';
import { esc } from './texto.js';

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

/* ---------- montagem dos itens ---------- */
function montarItens() {
  const alvo = $('#itens-checklist');
  alvo.innerHTML = '';
  let n = 0;

  for (const secao of CHECKLIST) {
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
  const itens = [...document.querySelectorAll('#itens-checklist .item-checklist')];
  const marcados = itens.filter((d) => d.querySelector('input[type=radio]:checked')).length;
  const completo = marcados === itens.length;
  const alvo = $('#checklist-progresso');
  alvo.textContent = completo
    ? `${itens.length} de ${itens.length} — pode salvar`
    : `${marcados} de ${itens.length} itens marcados`;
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
  const checklist = {
    id: novoId(),
    data: dataLocal(),
    turno: idDoTurno(turnoDe()),
    operador: form.elements.operador.value.trim(),
    maquina: maquinaId,
    hIni: num(form.elements.hIni.value),
    ...marcacoes,
    obsGerais: form.elements.obsGerais.value.trim(),
    criadoEm: new Date().toISOString(),
    entregue: false,
  };

  const { erros } = validarChecklist(checklist);
  if (erros.length) {
    const primeiro = marcarPendentes(marcacoes);
    mostrar('erro', 'Falta corrigir:', erros);
    (primeiro || $('#mensagens-checklist')).scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  await db.salvarChecklist(checklist);
  await db.guardar('ultimoOperador', checklist.operador);
  aoSair({ maquina: maquinaId, hIni: checklist.hIni });
}

/* ---------- entrada ---------- */
export function ligarTelaChecklist(sair) {
  aoSair = sair;
  montarItens();
  form.addEventListener('submit', salvar);
  $('#btn-voltar-checklist').addEventListener('click', () => aoSair(null));
}

export async function abrirChecklist(id) {
  maquinaId = id;
  form.reset();
  for (const div of document.querySelectorAll('#itens-checklist .item-checklist')) {
    div.classList.remove('pendente');
    div.querySelector('.obs-item').hidden = true;
  }
  $('#mensagens-checklist').innerHTML = '';
  atualizarProgresso();
  $('#checklist-maquina').textContent = nomeMaquina(id);

  const t = turnoDe();
  $('#checklist-turno').textContent =
    `Vale para o turno ${t.turno === 'noite' ? 'da noite' : 'do dia'} (${brData(t.dia).slice(0, 5)}).`;

  const op = await db.ler('ultimoOperador');
  if (op) form.elements.operador.value = op;
  window.scrollTo(0, 0);
}
