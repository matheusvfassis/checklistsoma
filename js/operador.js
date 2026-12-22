/* ============================================================
   Tela do operador.
   Duas obsessões aqui:
   1) não perder registro — grava local, sempre, e nunca apaga
      o que já foi entregue;
   2) máquina, local e tipo de serviço são lista fechada — e o
      serviço só mostra o que a máquina escolhida faz; operador,
      vala e observação são texto livre. A conta das horas
      aparece antes de salvar.

   Registro em aberto: o operador anota o inicial de manhã e só
   tem o final no fim do dia, às vezes de mais de uma máquina.
   Com o horímetro final em branco o registro fica guardado "em
   aberto", no topo da tela, até ele voltar e finalizar. Não vai
   na entrega enquanto não tiver final.
   ============================================================ */
import { LOCAIS, atividadesDa } from './config.js';
import * as db from './db.js';
import { validar, acharVizinhos } from './validacao.js';
import { horasDe, nomeMaquina, brHorimetro } from './planilha.js';
import { empacotar } from './pack.js';
import { esc } from './texto.js';
import { dataLocal } from './turno.js';
import { sincronizar } from './envio.js';

const $ = (s, raiz = document) => raiz.querySelector(s);
/* data do aparelho, não UTC: depois das 21:00 o relógio UTC já
   virou o dia e o formulário abria com a data de amanhã        */
const hoje = () => dataLocal();
const brData = (iso) => (iso || '').split('-').reverse().join('/');
const brNum = (n) => String(n).replace('.', ',');
const horaDe = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const num = (v) => {
  const s = String(v ?? '').trim().replace(',', '.');
  return s === '' ? NaN : Number(s);
};
const novoId = () =>
  Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

const form = $('#form-registro');
let avisosAceitos = false;   // segundo toque confirma o que é só suspeito
let aoEntregar = null;       // callback para trocar de tela
let emFinalizacao = null;    // registro em aberto que está no formulário

/* ---------- montagem dos campos ---------- */
function encher(select, itens, { vazio = null } = {}) {
  select.innerHTML = '';
  if (vazio !== null) select.append(new Option(vazio, ''));
  for (const it of itens) {
    const [valor, rotulo] = Array.isArray(it) ? it : [it, it];
    select.append(new Option(rotulo, valor));
  }
}

/* ---------- mensagens ---------- */
const caixa = $('#mensagens');
const limparMensagens = () => { caixa.innerHTML = ''; };

function mostrar(tipo, titulo, itens) {
  const div = document.createElement('div');
  div.className = 'msg ' + tipo;
  div.innerHTML = '<strong>' + esc(titulo) + '</strong>' +
    itens.map((t) => '<div>' + esc(t) + '</div>').join('');
  caixa.append(div);
}

/* O horímetro inicial NÃO é preenchido pelo app, de propósito.
   Ele é uma leitura do painel da máquina, não um número que dê
   para deduzir. Sugerir o valor convidava o operador a aceitar
   sem olhar — e aí o campo virava cópia do registro anterior em
   vez de observação, deixando a cadeia bonita e talvez errada.
   A conferência continua, só que na hora de salvar: comparar
   uma leitura real com a expectativa é útil; fabricá-la, não.
   (Registro em aberto é outra coisa: ali o inicial é o que o
   próprio operador leu de manhã, só guardado até o fim do dia.) */

function atualizarConta() {
  const alvo = $('#conta-horas');
  const ini = num(form.elements.hIni.value);
  const fim = num(form.elements.hFim.value);
  if (Number.isNaN(ini) || Number.isNaN(fim)) { alvo.hidden = true; return; }
  const h = Math.round((fim - ini) * 10) / 10;
  alvo.hidden = false;
  alvo.textContent = h < 0
    ? `Isso daria ${brNum(h)} hora — o final está menor que o inicial.`
    : `${brNum(h)} hora${h === 1 ? '' : 's'} trabalhada${h === 1 ? '' : 's'}.`;
  alvo.style.background = h < 0 ? 'var(--erro-fundo)' : 'var(--ok-fundo)';
  alvo.style.color = h < 0 ? 'var(--erro)' : 'var(--ok)';
}

/* ---------- botão principal: o texto diz o que vai acontecer ---------- */
function rotuloBotao() {
  const botao = form.querySelector('button[type="submit"]');
  if (avisosAceitos) botao.textContent = 'Está certo, pode salvar';
  else if (emFinalizacao) botao.textContent = 'Finalizar';
  else botao.textContent = form.elements.hFim.value.trim() ? 'Salvar registro' : 'Deixar em aberto';
}

/* ---------- em aberto ---------- */
function pintarAbertos(registros) {
  const abertos = registros.filter((r) => r.aberto);
  const lista = $('#lista-abertos');
  $('#area-abertos').hidden = abertos.length === 0;
  $('#contador-abertos').textContent = abertos.length ? `(${abertos.length})` : '';

  lista.innerHTML = '';
  for (const r of abertos) {
    const li = document.createElement('li');
    /* aberto em outro dia pode ter ficado esquecido: destaca */
    const deOutroDia = r.data < hoje();
    if (deOutroDia) li.className = 'antigo';
    const desde = deOutroDia ? `Desde ${brData(r.data).slice(0, 5)}` : `Desde ${horaDe(r.criadoEm)}`;

    const info = document.createElement('div');
    info.innerHTML =
      `<div class="quando">${esc(nomeMaquina(r.maquina))} · ${esc(desde)}</div>` +
      `<div class="detalhe">Inicial ${brHorimetro(r.hIni)} · ${esc(r.local)} · ${esc(r.atividade)}</div>`;

    const lado = document.createElement('div');
    const finalizar = document.createElement('button');
    finalizar.type = 'button';
    finalizar.className = 'secundario btn-finalizar';
    finalizar.textContent = 'Finalizar';
    finalizar.addEventListener('click', () => comecarFinalizacao(r));

    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'apagar';
    x.textContent = '×';
    x.title = 'Apagar este registro em aberto';
    x.addEventListener('click', async () => {
      if (!confirm(`Apagar o registro em aberto da ${nomeMaquina(r.maquina)}?`)) return;
      if (emFinalizacao && emFinalizacao.id === r.id) sairDaFinalizacao();
      await db.apagarRegistro(r.id);
      pintarTudo();
    });

    lado.append(finalizar, x);
    li.append(info, lado);
    lista.append(li);
  }
}

/* ---------- lista e pendências (só registros finalizados) ---------- */
function pintarLista(registros, checklists = []) {
  const fechados = registros.filter((r) => !r.aberto);
  const lista = $('#lista-registros');
  const pendentes = fechados.filter((r) => !r.entregue);
  const checklistsPendentes = checklists.filter((c) => !c.entregue);

  /* o aviso cobre tudo que ainda não foi entregue, horas e
     checklists: é o mesmo envio                                */
  const banner = $('#aviso-pendentes');
  const aEntregar = [...pendentes, ...checklistsPendentes];
  if (aEntregar.length) {
    const antigo = aEntregar.map((r) => r.data).sort()[0];
    banner.hidden = false;
    banner.textContent = `${aEntregar.length} lançamento${aEntregar.length === 1 ? '' : 's'} `
      + `ainda não entregue${aEntregar.length === 1 ? '' : 's'} — o mais antigo é de ${brData(antigo)}.`;
  } else {
    banner.hidden = true;
  }

  const botao = $('#btn-entregar');
  botao.hidden = aEntregar.length === 0;
  botao.textContent = checklistsPendentes.length
    ? `Entregar ${pendentes.length} registro${pendentes.length === 1 ? '' : 's'} e `
      + `${checklistsPendentes.length} checklist${checklistsPendentes.length === 1 ? '' : 's'}`
    : `Entregar ${pendentes.length} registro${pendentes.length === 1 ? '' : 's'}`;

  const entregues = fechados.length - pendentes.length;
  $('#contador-registros').textContent = !fechados.length ? ''
    : entregues ? `(${pendentes.length} a entregar · ${entregues} entregue${entregues === 1 ? '' : 's'})`
    : `(${pendentes.length} a entregar)`;

  if (!fechados.length) {
    lista.innerHTML = '<li class="vazio">Nenhum registro ainda.</li>';
    return;
  }

  const ordem = [...pendentes.reverse(),
    ...fechados.filter((r) => r.entregue).reverse()].slice(0, 40);

  lista.innerHTML = '';
  for (const r of ordem) {
    const li = document.createElement('li');
    if (r.entregue) li.className = 'entregue';
    const info = document.createElement('div');
    info.innerHTML =
      `<div class="quando">${brData(r.data)} · ${esc(nomeMaquina(r.maquina))}</div>` +
      `<div class="detalhe">${esc(r.operador)} · ${esc(r.local)}${r.vala ? ' · vala ' + esc(r.vala) : ''} · ${esc(r.atividade)}</div>` +
      `<div class="detalhe">${brHorimetro(r.hIni)} → ${brHorimetro(r.hFim)}${r.entregue ? ' · entregue' : ''}</div>`;
    const lado = document.createElement('div');
    lado.innerHTML = `<span class="horas">${brNum(horasDe(r))} h</span>`;
    if (!r.entregue) {
      const x = document.createElement('button');
      x.className = 'apagar';
      x.textContent = '×';
      x.title = 'Apagar este registro';
      x.addEventListener('click', async () => {
        if (!confirm(`Apagar o registro de ${brData(r.data)}, ${brNum(horasDe(r))} h?`)) return;
        await db.apagarRegistro(r.id);
        pintarTudo();
      });
      lado.append(x);
    }
    li.append(info, lado);
    lista.append(li);
  }
}

async function pintarTudo() {
  const [registros, checklists] = await Promise.all([
    db.listarRegistros(), db.listarChecklists(),
  ]);
  pintarAbertos(registros);
  pintarLista(registros, checklists);
}

/* ---------- finalizar um registro em aberto ----------
   Usa o próprio formulário, já preenchido e editável: o serviço
   planejado de manhã nem sempre é o que aconteceu.              */
function comecarFinalizacao(r) {
  emFinalizacao = r;
  avisosAceitos = false;
  limparMensagens();

  form.elements.data.value = r.data;
  form.elements.operador.value = r.operador;
  form.elements.maquina.value = r.maquina;
  pintarBarraMaquina();
  encherAtividades();
  if (atividadesDa(r.maquina).includes(r.atividade)) {
    form.elements.atividade.value = r.atividade;
  } else if (r.atividade) {
    form.elements.atividade.value = OUTRA;
    form.elements.atividadeOutra.value = r.atividade;
  }
  mostrarOutra({ focar: false });
  form.elements.hIni.value = brHorimetro(r.hIni);
  form.elements.hFim.value = '';
  form.elements.local.value = r.local;
  form.elements.vala.value = r.vala || '';
  form.elements.obs.value = r.obs || '';
  atualizarConta();

  const faixa = $('#modo-finalizar');
  const deOutroDia = r.data < hoje() ? ` · de ${brData(r.data).slice(0, 5)}` : '';
  $('#modo-finalizar-texto').textContent =
    `Finalizando ${nomeMaquina(r.maquina)}${deOutroDia}`;
  faixa.hidden = false;
  rotuloBotao();

  window.scrollTo({ top: faixa.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
  form.elements.hFim.focus({ preventScroll: true });
}

function sairDaFinalizacao() {
  emFinalizacao = null;
  avisosAceitos = false;
  $('#modo-finalizar').hidden = true;
  form.elements.data.value = hoje();
  form.elements.hIni.value = '';
  form.elements.hFim.value = '';
  form.elements.obs.value = '';
  $('#conta-horas').hidden = true;
  rotuloBotao();
}

/* ---------- salvar ---------- */
async function salvar(ev) {
  ev.preventDefault();
  limparMensagens();

  const hFim = num(form.elements.hFim.value);
  /* final em branco = deixar em aberto; na finalização o final
     é obrigatório (quem cobra é validar)                        */
  const ficaAberto = !emFinalizacao && Number.isNaN(hFim);

  const registro = {
    id: emFinalizacao ? emFinalizacao.id : novoId(),
    data: form.elements.data.value,
    operador: form.elements.operador.value.trim(),
    maquina: form.elements.maquina.value,
    hIni: num(form.elements.hIni.value),
    hFim: ficaAberto ? null : hFim,
    local: form.elements.local.value.trim(),
    vala: form.elements.vala.value.trim(),
    atividade: atividadeEscolhida(),
    obs: form.elements.obs.value.trim(),
    criadoEm: emFinalizacao ? emFinalizacao.criadoEm : new Date().toISOString(),
    aberto: ficaAberto,
    entregue: false,
  };

  const todos = await db.listarRegistros();
  const vizinhos = acharVizinhos(todos, registro.maquina, registro.data, registro.id);
  const { erros, avisos } = validar(registro, vizinhos);

  /* a mesma máquina aberta duas vezes quase sempre é engano */
  if (ficaAberto && todos.some((r) => r.aberto && r.maquina === registro.maquina)) {
    erros.push(`A ${nomeMaquina(registro.maquina)} já está em aberto. Finalize antes de abrir de novo.`);
  }

  if (erros.length) {
    avisosAceitos = false;
    rotuloBotao();
    mostrar('erro', 'Falta corrigir:', erros);
    caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (avisos.length && !avisosAceitos) {
    avisosAceitos = true;
    rotuloBotao();
    mostrar('aviso', 'Confere antes de salvar:', avisos);
    caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  await db.salvarRegistro(registro);

  /* o que quase sempre se repete fica guardado para o próximo */
  await db.guardar('ultimoOperador', registro.operador);
  await db.guardar('ultimaMaquina', registro.maquina);

  const eraFinalizacao = !!emFinalizacao;
  if (eraFinalizacao) sairDaFinalizacao();
  else {
    avisosAceitos = false;
    form.elements.hIni.value = '';
    form.elements.hFim.value = '';
    form.elements.obs.value = '';
    $('#conta-horas').hidden = true;
    rotuloBotao();
  }

  if (ficaAberto) {
    mostrar('ok', 'Deixado em aberto.', [
      `${nomeMaquina(registro.maquina)} · inicial ${brHorimetro(registro.hIni)}. Finalize no fim do dia.`,
    ]);
  } else {
    mostrar('ok', eraFinalizacao ? 'Finalizado.' : 'Registro salvo.', [
      `${brData(registro.data)} · ${nomeMaquina(registro.maquina)} · ${brNum(horasDe(registro))} h`,
    ]);
  }
  setTimeout(limparMensagens, 4000);

  await pintarTudo();
  sincronizar();
}

/* ---------- tipo de serviço depende da máquina ---------- */
const OUTRA = '__outra';

function encherAtividades() {
  const campo = form.elements.atividade;
  const maquina = form.elements.maquina.value;
  if (!maquina) {
    encher(campo, [], { vazio: 'Escolha a máquina primeiro' });
    campo.disabled = true;
    mostrarOutra();
    return;
  }
  /* mantém a escolha só se a nova máquina também faz aquilo —
     nunca sobra um serviço que a máquina não faz. "Outra" vale
     para qualquer máquina, então também é mantida.             */
  const escolhida = campo.value;
  const lista = atividadesDa(maquina);
  encher(campo, lista, { vazio: 'Escolha…' });
  campo.append(new Option('Outra (escrever)', OUTRA));
  campo.disabled = false;
  if (escolhida === OUTRA || lista.includes(escolhida)) campo.value = escolhida;
  mostrarOutra();
}

/* o campo de texto só aparece com "Outra" escolhida. Quando o
   formulário é preenchido por código, não puxa o foco.        */
function mostrarOutra({ focar = true } = {}) {
  const texto = form.elements.atividadeOutra;
  const ativa = form.elements.atividade.value === OUTRA;
  if (ativa === !texto.hidden) return;
  texto.hidden = !ativa;
  if (ativa && focar) texto.focus();
}

/* o que vai para o registro: o item da lista, ou o que foi digitado */
const atividadeEscolhida = () => (form.elements.atividade.value === OUTRA
  ? form.elements.atividadeOutra.value.trim()
  : form.elements.atividade.value);

/* ---------- máquina escolhida no painel ---------- */
function pintarBarraMaquina() {
  const id = form.elements.maquina.value;
  $('#operador-maquina').textContent = id ? nomeMaquina(id) : '';
}

/* Chamada pelo painel de máquinas e pelo checklist. O horímetro
   só vem preenchido quando acabou de ser lido no checklist: é a
   mesma leitura do painel da máquina, de minutos atrás, e não um
   número deduzido do registro anterior.                        */
export async function definirMaquina(id, { hIni } = {}) {
  sairDaFinalizacao();
  form.elements.maquina.value = id;
  pintarBarraMaquina();
  encherAtividades();
  if (Number.isFinite(hIni)) form.elements.hIni.value = brHorimetro(hIni);
  /* o nome vem do checklist que ele acabou de fazer; só não
     sobrescreve o que ele já tiver digitado aqui               */
  if (!form.elements.operador.value) {
    const op = await db.ler('ultimoOperador');
    if (op) form.elements.operador.value = op;
  }
  atualizarConta();
  limparMensagens();
  await pintarTudo();
}

/* ---------- entrada ---------- */
export async function iniciarOperador(irParaEntrega) {
  aoEntregar = irParaEntrega;

  encher(form.elements.local, LOCAIS, { vazio: 'Escolha…' });

  form.elements.data.value = hoje();
  form.elements.data.max = hoje();

  /* a máquina não é mais escolhida aqui: vem do painel */
  const op = await db.ler('ultimoOperador');
  if (op) form.elements.operador.value = op;
  encherAtividades();

  form.elements.atividade.addEventListener('change', mostrarOutra);
  form.elements.hIni.addEventListener('input', atualizarConta);
  form.elements.hFim.addEventListener('input', () => { atualizarConta(); rotuloBotao(); });
  form.addEventListener('input', () => {
    if (!avisosAceitos) return;
    avisosAceitos = false;
    rotuloBotao();
  });
  form.addEventListener('submit', salvar);
  $('#btn-cancelar-finalizar').addEventListener('click', () => {
    limparMensagens();
    sairDaFinalizacao();
  });

  $('#btn-entregar').addEventListener('click', async () => {
    const [todos, checklists] = await Promise.all([
      db.listarRegistros(), db.listarChecklists(),
    ]);
    /* registro em aberto não vai: ainda não tem horímetro final */
    const pendentes = todos.filter((r) => !r.entregue && !r.aberto);
    const checklistsPendentes = checklists.filter((c) => !c.entregue);
    if (!pendentes.length && !checklistsPendentes.length) return;
    aoEntregar(
      empacotar(pendentes, checklistsPendentes),
      pendentes,
      todos.filter((r) => r.aberto).length,
      checklistsPendentes,
    );
  });

  rotuloBotao();
  await pintarTudo();
}

export const recarregarLista = pintarTudo;
