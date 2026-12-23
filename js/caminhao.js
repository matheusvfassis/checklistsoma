/* ============================================================
   Tela dos caminhões basculantes.

   O dia do caminhão é um "diário": km e horímetro de saída, os
   trajetos feitos e, no fim, km e horímetro de chegada. Cada
   viagem é um toque em +1, no lugar do risquinho da folha.

   Todo toque é gravado na hora. Se o celular desligar no meio do
   dia, nada se perde: ao abrir de novo, o diário está lá.

   O diário só vai para a planilha depois de encerrado.
   ============================================================ */
import { MATERIAIS, LOCAIS_VIAGEM, LOCAIS_COM_VALA, OBJETIVOS, TRAJETOS_COMUNS, REGRAS } from './config.js';
import * as db from './db.js';
import { nomeMaquina, brHorimetro, viagensDe, horasDiario, kmDe } from './planilha.js';
import { lerNumero, lerOpcional, brKm } from './numero.js';
import { esc } from './texto.js';
import { dataLocal } from './turno.js';
import { sincronizar } from './envio.js';

const $ = (s) => document.querySelector(s);
const OUTRO = '__outro';
const MAX_TRAJETOS = 40;
const brData = (iso) => (iso || '').split('-').reverse().join('/').slice(0, 5);
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const RUIM = 'escreva só números, ou deixe em branco.';
const ruim = (n) => n !== null && !Number.isFinite(n);
const brHoras = (d) => (horasDiario(d) === null ? '' : ` · ${String(horasDiario(d)).replace('.', ',')} h`);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const novoId = () =>
  Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

const formInicio = $('#form-inicio-cam');
const formTrajeto = $('#form-trajeto');
const formFim = $('#form-fim-cam');

let maquina = null;
let diario = null;          // o que está aberto nesta tela
let editando = null;        // id do trajeto no formulário, ou null = novo
let avisosAceitos = false;
let antigoAceito = false;
let gravando = Promise.resolve();

/* uma gravação por vez, na ordem dos toques */
const gravar = () => {
  const copia = structuredCopy(diario);
  gravando = gravando.then(() => db.salvarRegistro(copia));
  return gravando;
};
const structuredCopy = (o) => JSON.parse(JSON.stringify(o));

const ehAntigo = (d) =>
  Date.now() - Date.parse(d.criadoEm) > REGRAS.horasDiarioAntigo * 3600000;

/* ---------- mensagens ---------- */
function mostrar(alvo, tipo, titulo, linhas = []) {
  $(alvo).innerHTML = `<div class="msg ${tipo}"><strong>${esc(titulo)}</strong>`
    + linhas.map((t) => `<div>${esc(t)}</div>`).join('') + '</div>';
}
const limpar = (alvo) => { $(alvo).innerHTML = ''; };

/* ---------- partes da tela ---------- */
function abrirParte(qual) {
  formInicio.hidden = qual !== 'inicio';
  $('#diario-cam').hidden = qual !== 'diario';
  formTrajeto.hidden = qual !== 'trajeto';
  formFim.hidden = qual !== 'fim';
  $('#area-dias-cam').hidden = qual === 'trajeto' || qual === 'fim';
  window.scrollTo(0, 0);
}

/* ---------- listas fechadas com "Outro" ---------- */
const par = (it) => (Array.isArray(it) ? it : [it, it]);

function encher(campo, itens) {
  campo.innerHTML = '';
  campo.append(new Option('Escolha…', ''));
  for (const it of itens) { const [v, rot] = par(it); campo.append(new Option(rot, v)); }
  campo.append(new Option('Outro (escrever)', OUTRO));
}

const CAMPOS = [
  ['material', MATERIAIS, 'o material'],
  ['origem', LOCAIS_VIAGEM, 'a origem'],
  ['destino', LOCAIS_VIAGEM, 'o destino'],
  ['objetivo', OBJETIVOS, 'o objetivo'],
];

function valorDe(nome) {
  const e = formTrajeto.elements;
  return e[nome].value === OUTRO ? e[nome + 'Outro'].value.trim() : e[nome].value;
}

function ajustarCampo(nome) {
  const e = formTrajeto.elements;
  e[nome + 'Outro'].hidden = e[nome].value !== OUTRO;
  const vala = $(`#vala-${nome}`);
  if (vala) vala.hidden = !LOCAIS_COM_VALA.includes(e[nome].value);
}

function porValor(nome, lista, valor) {
  const e = formTrajeto.elements;
  const conhecido = !valor || lista.some((it) => par(it)[0] === valor);
  e[nome].value = conhecido ? (valor || '') : OUTRO;
  e[nome + 'Outro'].value = conhecido ? '' : valor;
  ajustarCampo(nome);
}

function preencherTrajeto(t) {
  for (const [nome, lista] of CAMPOS) porValor(nome, lista, t[nome]);
  formTrajeto.elements.valaOrigem.value = t.valaOrigem || '';
  formTrajeto.elements.valaDestino.value = t.valaDestino || '';
}

/* ---------- atalhos: o que ele mais fez neste celular, depois os
   mais comuns da Base ---------- */
const chave = (t) => [t.material, t.origem, t.valaOrigem, t.destino, t.valaDestino, t.objetivo]
  .map((x) => String(x || '').trim().toLowerCase()).join('|');

async function atalhos() {
  const diarios = await db.listarDiarios();
  const vezes = new Map();
  for (const d of diarios.slice(-30)) {
    for (const t of d.trajetos) {
      const k = chave(t);
      const v = vezes.get(k) || { t, n: 0 };
      v.n++; vezes.set(k, v);
    }
  }
  const lista = [...vezes.values()].sort((a, b) => b.n - a.n).map((v) => v.t);
  for (const [material, origem, destino, objetivo] of TRAJETOS_COMUNS) {
    lista.push({ material, origem, destino, objetivo });
  }
  const vistos = new Set(diario.trajetos.map(chave));
  return lista.filter((t) => !vistos.has(chave(t)) && vistos.add(chave(t))).slice(0, 6);
}

const comVala = (local, vala) => (vala ? `${local} (vala ${vala})` : local);
const rota = (t) => `${comVala(t.origem, t.valaOrigem)} → ${comVala(t.destino, t.valaDestino)}`;

/* nos atalhos, com o nome que o motorista fala entre parênteses */
const falado = (lista, valor) => (lista.map(par).find(([v]) => v === valor) || [, valor])[1];

async function abrirTrajeto(t = null) {
  if (!t && !confirmarAntigo()) return;
  if (!t && diario.trajetos.length >= MAX_TRAJETOS) {
    mostrar('#msg-diario', 'aviso', 'Este dia já tem trajetos demais.', ['Encerre o dia e comece outro.']);
    return;
  }
  editando = t ? t.id : null;
  limpar('#msg-trajeto');
  preencherTrajeto(t || {});
  $('#titulo-trajeto').textContent = t ? 'Corrigir trajeto' : 'Novo trajeto';
  $('#btn-salvar-trajeto').textContent = t ? 'Salvar correção' : 'Usar este trajeto';
  $('#btn-apagar-trajeto').hidden = !t;

  const caixa = $('#atalhos-trajeto');
  caixa.innerHTML = '';
  const sugestoes = t ? [] : await atalhos();
  $('#area-atalhos').hidden = !sugestoes.length;
  for (const s of sugestoes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'atalho';
    const nomes = { ...s, origem: falado(LOCAIS_VIAGEM, s.origem), destino: falado(LOCAIS_VIAGEM, s.destino) };
    b.innerHTML = `<strong>${esc(falado(MATERIAIS, s.material))}</strong><span>${esc(rota(nomes))} · ${esc(s.objetivo)}</span>`;
    b.addEventListener('click', () => {
      preencherTrajeto(s);
      limpar('#msg-trajeto');
      for (const o of caixa.children) o.classList.toggle('escolhido', o === b);
      $('#campos-trajeto').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    caixa.append(b);
  }
  abrirParte('trajeto');
}

async function salvarTrajeto(ev) {
  ev.preventDefault();
  const e = formTrajeto.elements;
  const t = {};
  const erros = [];
  for (const [nome, , rotulo] of CAMPOS) {
    t[nome] = valorDe(nome);
    if (!t[nome]) erros.push(`Falta ${rotulo}.`);
  }
  t.valaOrigem = LOCAIS_COM_VALA.includes(t.origem) ? e.valaOrigem.value.trim() : '';
  t.valaDestino = LOCAIS_COM_VALA.includes(t.destino) ? e.valaDestino.value.trim() : '';
  if (!erros.length && diario.trajetos.some((o) => o.id !== editando && chave(o) === chave(t))) {
    erros.push('Este trajeto já está na lista. Volte e toque em +1 nele.');
  }
  if (erros.length) {
    mostrar('#msg-trajeto', 'erro', 'Falta corrigir:', erros);
    $('#msg-trajeto').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const atual = diario.trajetos.find((o) => o.id === editando);
  if (atual) Object.assign(atual, t);
  else diario.trajetos.push({ id: novoId(), ...t, n: 0, ultima: '' });
  await gravar();
  pintarDiario();
  abrirParte('diario');
}

async function apagarTrajeto() {
  const t = diario.trajetos.find((o) => o.id === editando);
  if (!t) return;
  if (!confirm(`Apagar este trajeto${t.n ? ` e ${plural(t.n, 'viagem', 'viagens')}` : ''}?`)) return;
  diario.trajetos = diario.trajetos.filter((o) => o !== t);
  await gravar();
  pintarDiario();
  abrirParte('diario');
}

/* ---------- viagens ---------- */
function confirmarAntigo() {
  if (!ehAntigo(diario) || antigoAceito) return true;
  antigoAceito = confirm(`Este diário é do dia ${brData(diario.data)}.\n\n`
    + 'A viagem é daquele dia mesmo? Se for de hoje, encerre este dia primeiro.');
  return antigoAceito;
}

function contar(t, passo) {
  if (passo > 0 && !confirmarAntigo()) return;
  t.n = Math.max(0, t.n + passo);
  if (passo > 0) {
    t.ultima = new Date().toISOString();
    try { if (navigator.vibrate) navigator.vibrate(40); } catch { /* sem suporte */ }
  }
  gravar().catch(() => mostrar('#msg-diario', 'erro', 'Não consegui guardar no celular.',
    ['Anote no papel e avise a engenharia.']));
  pintarDiario();
}

/* ---------- desenho do diário ---------- */
function pintarDiario() {
  $('#cabeca-diario').innerHTML = `<strong>${esc(diario.operador)}</strong>`
    + `<span>Dia ${brData(diario.data)} · desde ${hora(diario.criadoEm)}</span>`
    + `<span>Km ${brKm(diario.kmIni)}${diario.hIni === null ? '' : ` · Horímetro ${brHorimetro(diario.hIni)}`}</span>`;

  const antigo = $('#diario-antigo');
  antigo.hidden = !ehAntigo(diario);
  antigo.textContent = `Este dia (${brData(diario.data)}) ficou aberto. Encerre antes de começar o de hoje.`;

  const alvo = $('#lista-trajetos');
  alvo.innerHTML = '';
  if (!diario.trajetos.length) {
    alvo.innerHTML = '<p class="vazio">Toque em "Novo trajeto" para começar.</p>';
  }
  for (const t of diario.trajetos) {
    const div = document.createElement('div');
    div.className = 'trajeto';
    div.innerHTML = '<div class="trajeto-topo"><div>'
      + `<strong>${esc(t.material)}</strong>`
      + `<span>${esc(rota(t))}</span><span>${esc(t.objetivo)}</span></div>`
      + '<button type="button" class="link corrigir">Corrigir</button></div>'
      + '<div class="contagem">'
      + `<button type="button" class="menos" aria-label="Tirar uma viagem de ${esc(t.material)}">−</button>`
      + `<div class="quantas"><b>${t.n}</b><span>${t.n === 1 ? 'viagem' : 'viagens'}${
        t.n && t.ultima ? ` · última ${hora(t.ultima)}` : ''}</span></div>`
      + `<button type="button" class="mais" aria-label="Mais uma viagem de ${esc(t.material)}">+1</button></div>`;
    div.querySelector('.menos').disabled = t.n === 0;
    div.querySelector('.menos').addEventListener('click', () => contar(t, -1));
    div.querySelector('.mais').addEventListener('click', () => contar(t, 1));
    div.querySelector('.corrigir').addEventListener('click', () => abrirTrajeto(t));
    alvo.append(div);
  }
  const total = viagensDe(diario);
  $('#total-viagens').textContent = total ? `Total do dia: ${plural(total, 'viagem', 'viagens')}` : '';
}

/* ---------- começo do dia ---------- */
async function criarDiario({ operador, km, hIni }) {
  diario = {
    id: novoId(), tipo: 'basculante', data: dataLocal(), operador, maquina,
    kmIni: km, kmFim: null, hIni, hFim: null, trajetos: [], obs: '',
    criadoEm: new Date().toISOString(), aberto: true, entregue: false,
  };
  await gravar();
  await db.guardar('ultimoOperador', operador);
}

async function comecar(ev) {
  ev.preventDefault();
  const e = formInicio.elements;
  const d = { operador: e.operador.value.trim(), km: lerNumero(e.km.value), hIni: lerOpcional(e.hIni.value) };
  const erros = [];
  if (!d.operador) erros.push('Falta o nome do motorista.');
  if (!Number.isFinite(d.km)) erros.push('Falta o km.');
  if (ruim(d.hIni)) erros.push('Horímetro: ' + RUIM);
  if (erros.length) { mostrar('#msg-inicio-cam', 'erro', 'Falta corrigir:', erros); return; }
  await criarDiario(d);
  limpar('#msg-diario');
  pintarDiario();
  abrirParte('diario');
}

/* ---------- fim do dia ---------- */
function lerFim() {
  const e = formFim.elements;
  return {
    kmIni: lerNumero(e.kmIni.value), kmFim: lerNumero(e.kmFim.value),
    hIni: lerOpcional(e.hIni.value), hFim: lerOpcional(e.hFim.value),
    obs: e.obs.value.trim(),
  };
}

function rotuloFim() {
  $('#btn-encerrar-cam').textContent = avisosAceitos ? 'Está certo, pode encerrar' : 'Encerrar o dia';
}

function contaFim() {
  const f = lerFim();
  const partes = [];
  if (Number.isFinite(f.kmIni) && f.kmFim >= f.kmIni) partes.push(`${brKm(kmDe(f))} km rodados`);
  const h = horasDiario(f);
  if (h !== null && h >= 0) partes.push(`${String(h).replace('.', ',')} h`);
  const alvo = $('#conta-cam');
  alvo.hidden = !partes.length;
  alvo.textContent = partes.join(' · ');
}

function abrirFim() {
  const e = formFim.elements;
  formFim.reset();
  e.kmIni.value = brKm(diario.kmIni);
  e.hIni.value = diario.hIni === null ? '' : brHorimetro(diario.hIni);
  avisosAceitos = false;
  rotuloFim();
  contaFim();
  limpar('#msg-fim-cam');
  const com = diario.trajetos.filter((t) => t.n > 0);
  $('#resumo-fim').innerHTML = com.length
    ? com.map((t) => `<li><b>${t.n}</b> ${esc(t.material)} · ${esc(rota(t))} · ${esc(t.objetivo)}</li>`).join('')
    : '<li>Nenhuma viagem marcada.</li>';
  abrirParte('fim');
}

async function encerrar(ev) {
  ev.preventDefault();
  const f = lerFim();
  const erros = [];
  const avisos = [];
  if (!Number.isFinite(f.kmIni)) erros.push('Falta o km inicial.');
  if (!Number.isFinite(f.kmFim)) erros.push('Falta o km final.');
  if (ruim(f.hIni)) erros.push('Horímetro inicial: ' + RUIM);
  if (ruim(f.hFim)) erros.push('Horímetro final: ' + RUIM);
  if (f.kmFim < f.kmIni) erros.push(`O km final (${brKm(f.kmFim)}) é menor que o inicial (${brKm(f.kmIni)}).`);
  const horas = horasDiario(f);
  if (horas !== null && horas < 0) erros.push(`O horímetro final (${brHorimetro(f.hFim)}) é menor que o inicial (${brHorimetro(f.hIni)}).`);
  if (erros.length) {
    avisosAceitos = false; rotuloFim();
    mostrar('#msg-fim-cam', 'erro', 'Falta corrigir:', erros);
    return;
  }
  const total = viagensDe(diario);
  const vazios = diario.trajetos.filter((t) => !t.n).length;
  if (!total) avisos.push('Nenhuma viagem marcada neste dia.');
  else if (vazios) avisos.push(`${plural(vazios, 'trajeto', 'trajetos')} sem viagem não ${vazios === 1 ? 'vai' : 'vão'} para a planilha.`);
  if (kmDe(f) > REGRAS.kmMaximoDia) avisos.push(`${brKm(kmDe(f))} km no dia. Confere?`);
  if (f.hIni !== null && f.hFim === null) avisos.push('O horímetro final está em branco.');
  if (horas > REGRAS.horasMaximasTurno) avisos.push(`${String(horas).replace('.', ',')} horas no dia. Confere?`);
  if (total && kmDe(f) === 0) avisos.push('O km final está igual ao inicial, mas há viagens.');
  if (avisos.length && !avisosAceitos) {
    avisosAceitos = true; rotuloFim();
    mostrar('#msg-fim-cam', 'aviso', 'Confere antes de encerrar:', avisos);
    return;
  }
  Object.assign(diario, f, { aberto: false, encerradoEm: new Date().toISOString() });
  await gravar();
  mostrar('#msg-inicio-cam', 'ok', 'Dia encerrado.', [
    `${nomeMaquina(maquina)} · ${plural(total, 'viagem', 'viagens')} · ${brKm(kmDe(f))} km`,
  ]);
  diario = null;
  await prepararInicio();
  abrirParte('inicio');
  sincronizar();
}

async function apagarDiario() {
  if (!confirm(`Apagar o dia inteiro do ${nomeMaquina(maquina)}, com ${plural(viagensDe(diario), 'viagem', 'viagens')}?\n\nUse só se escolheu o caminhão errado.`)) return;
  await gravando;
  await db.apagarRegistro(diario.id);
  diario = null;
  limpar('#msg-inicio-cam');
  await prepararInicio();
  abrirParte('inicio');
}

/* ---------- dias já encerrados ---------- */
export async function recarregarDias() {
  if (!maquina) return;
  const dias = (await db.listarDiarios()).filter((d) => !d.aberto).reverse().slice(0, 15);
  $('#lista-dias-cam').innerHTML = dias.length
    ? dias.map((d) => `<li class="${d.enviado ? 'entregue' : ''}"><div>`
      + `<div class="quando">${brData(d.data)} · ${esc(nomeMaquina(d.maquina))}</div>`
      + `<div class="detalhe">${esc(d.operador)} · ${brKm(kmDe(d))} km${brHoras(d)}</div>`
      + `<div class="detalhe">${d.enviado ? 'Enviado' : 'Guardado, esperando enviar'}</div></div>`
      + `<span class="horas">${plural(viagensDe(d), 'viagem', 'viagens')}</span></li>`).join('')
    : '<li class="vazio">Nenhum dia encerrado ainda.</li>';
}

async function prepararInicio() {
  formInicio.reset();
  formInicio.elements.operador.value = (await db.ler('ultimoOperador')) || '';
  const jaRodou = (await db.listarDiarios())
    .some((d) => !d.aberto && d.maquina === maquina && d.data === dataLocal());
  $('#titulo-inicio-cam').textContent = jaRodou ? 'Vai rodar mais hoje?' : 'Começar o dia';
  await recarregarDias();
}

/* ---------- entrada ---------- */
export async function diarioAberto(id) {
  return (await db.listarDiarios()).find((d) => d.aberto && d.maquina === id) || null;
}

/* leitura = { operador, km, hIni } do checklist recém-feito: o dia já
   começa com ela, sem digitar duas vezes                          */
export async function abrirCaminhao(id, leitura = null) {
  await gravando.catch(() => {});
  maquina = id;
  antigoAceito = false;
  $('#caminhao-nome').textContent = nomeMaquina(id);
  limpar('#msg-inicio-cam');
  limpar('#msg-diario');
  diario = await diarioAberto(id);
  if (!diario && leitura) await criarDiario(leitura);
  await prepararInicio();
  if (diario) { pintarDiario(); abrirParte('diario'); } else abrirParte('inicio');
}

export function ligarCaminhao(voltar) {
  for (const [nome, lista] of CAMPOS) {
    encher(formTrajeto.elements[nome], lista);
    formTrajeto.elements[nome].addEventListener('change', () => {
      ajustarCampo(nome);
      const outro = formTrajeto.elements[nome + 'Outro'];
      if (!outro.hidden) outro.focus();
    });
  }
  formInicio.addEventListener('submit', comecar);
  formTrajeto.addEventListener('submit', salvarTrajeto);
  formFim.addEventListener('submit', encerrar);
  formFim.addEventListener('input', () => { avisosAceitos = false; rotuloFim(); contaFim(); });
  $('#btn-novo-trajeto').addEventListener('click', () => abrirTrajeto());
  $('#btn-apagar-trajeto').addEventListener('click', apagarTrajeto);
  $('#btn-voltar-trajeto').addEventListener('click', () => abrirParte('diario'));
  $('#btn-abrir-fim').addEventListener('click', abrirFim);
  $('#btn-voltar-fim').addEventListener('click', () => abrirParte('diario'));
  $('#btn-apagar-diario').addEventListener('click', apagarDiario);
  $('#btn-sair-caminhao').addEventListener('click', voltar);
}
