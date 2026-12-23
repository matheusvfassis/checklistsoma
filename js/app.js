/* Arranque e navegação entre as telas.

   Caminho do operador: painel de máquinas -> checklist (só se a
   máquina ainda não foi liberada neste turno) -> horímetro. O
   botão "Máquinas" no alto volta ao painel para trocar de
   máquina no meio do dia.                                      */
import * as db from './db.js';
import { confere, temCripto } from './codigo.js';
import { iniciarOperador, definirMaquina, recarregarLista } from './operador.js';
import { ligarTelaMaquinas, pintarMaquinas } from './telaMaquinas.js';
import { ligarTelaChecklist, abrirChecklist } from './telaChecklist.js';
import { ligarEntrega, abrirEntrega } from './entrega.js';
import { iniciarSupervisora, pararTudo } from './supervisora.js';
import { atualizarPendencias } from './pendencias.js';
import { iniciarEnvio, sincronizar } from './envio.js';
import { ehBasculante, VERSAO_APP } from './config.js';
import { ligarCaminhao, abrirCaminhao, diarioAberto, recarregarDias } from './caminhao.js';

const $ = (s) => document.querySelector(s);
const TELAS = ['#tela-inicio', '#tela-maquinas', '#tela-checklist',
  '#tela-operador', '#tela-caminhao', '#tela-entrega', '#tela-supervisora'];

let operadorPronto = false;
let supervisoraPronta = false;

function mostrarTela(alvo) {
  for (const t of TELAS) $(t).hidden = t !== alvo;
  window.scrollTo(0, 0);
}

/* ---------- trava do modo "Faço a planilha" ---------- */
function mostrarTrava(ligada) {
  $('#trava-supervisora').hidden = !ligada;
  for (const el of document.querySelectorAll('#tela-inicio .escolha, #tela-inicio .intro, #tela-inicio .rodape')) {
    el.hidden = ligada;
  }
  if (ligada) {
    $('#codigo').value = '';
    $('#codigo-msg').innerHTML = '';
    $('#codigo').focus();
  }
}

async function pedirSupervisora() {
  if (await db.ler('supervisoraLiberada')) { await entrarComo('supervisora'); return; }
  mostrarTrava(true);
}

async function conferirCodigo() {
  const digitado = $('#codigo').value.trim();
  if (!digitado) return;

  if (!temCripto()) {
    $('#codigo-msg').innerHTML =
      '<div class="msg erro">Abra o app pelo endereço https para conferir o código.</div>';
    return;
  }

  /* a conferência é lenta de propósito (PBKDF2) — avisa que
     está trabalhando para não parecer travado                 */
  const botao = $('#btn-entrar-supervisora');
  botao.disabled = true;
  botao.textContent = 'Conferindo…';
  const certo = await confere(digitado);
  botao.disabled = false;
  botao.textContent = 'Entrar';

  if (!certo) {
    $('#codigo-msg').innerHTML = '<div class="msg erro">Código errado.</div>';
    $('#codigo').value = '';
    $('#codigo').focus();
    return;
  }
  /* liberado uma vez, fica liberado neste aparelho — ela não vai
     digitar código toda vez que abrir                           */
  await db.guardar('supervisoraLiberada', true);
  mostrarTrava(false);
  await entrarComo('supervisora');
}

/* ---------- operador ---------- */
async function irParaMaquinas() {
  await pintarMaquinas();
  mostrarTela('#tela-maquinas');
}

async function prepararOperador() {
  if (operadorPronto) return;

  await iniciarOperador((partes, pendentes, abertos, checklists) => {
    abrirEntrega(partes, pendentes, abertos, checklists);
    mostrarTela('#tela-entrega');
  });

  ligarEntrega({
    aoVoltar: () => mostrarTela('#tela-operador'),
    aoConcluir: async () => { await recarregarLista(); mostrarTela('#tela-operador'); },
  });

  ligarCaminhao(irParaMaquinas);

  ligarTelaMaquinas(async (maquina, liberada) => {
    /* caminhão com o dia aberto volta direto para as viagens */
    if (ehBasculante(maquina) && (liberada || await diarioAberto(maquina))) {
      await abrirCaminhao(maquina);
      mostrarTela('#tela-caminhao');
      return;
    }
    if (liberada) {
      await definirMaquina(maquina);
      mostrarTela('#tela-operador');
      return;
    }
    await abrirChecklist(maquina);
    mostrarTela('#tela-checklist');
  });

  ligarTelaChecklist(async (resultado) => {
    if (!resultado) { await irParaMaquinas(); return; }
    sincronizar();
    if (ehBasculante(resultado.maquina)) {
      await abrirCaminhao(resultado.maquina, resultado);
      mostrarTela('#tela-caminhao');
      return;
    }
    /* o horímetro do checklist é a mesma leitura do painel, de
       minutos atrás: entra preenchido para não digitar duas vezes */
    await definirMaquina(resultado.maquina, { hIni: resultado.hIni });
    mostrarTela('#tela-operador');
  });

  $('#btn-trocar-maquina').addEventListener('click', irParaMaquinas);
  operadorPronto = true;
}

/* ---------- perfis ---------- */
async function entrarComo(perfil, guardando = true) {
  if (guardando) await db.guardar('perfil', perfil);
  $('#btn-trocar-perfil').hidden = false;
  if (guardando) sincronizar();

  if (perfil === 'operador') {
    await prepararOperador();
    await irParaMaquinas();
  } else {
    if (!supervisoraPronta) { await iniciarSupervisora(); supervisoraPronta = true; }
    mostrarTela('#tela-supervisora');
  }
}

async function iniciar() {
  for (const el of document.querySelectorAll('.versao')) el.textContent = `Versão ${VERSAO_APP}`;

  /* lista de pendências da manutenção: baixa em segundo plano */
  atualizarPendencias();

  for (const b of document.querySelectorAll('[data-perfil]')) {
    b.addEventListener('click', () => {
      if (b.dataset.perfil === 'supervisora') pedirSupervisora();
      else entrarComo('operador');
    });
  }

  $('#btn-entrar-supervisora').addEventListener('click', conferirCodigo);
  $('#codigo').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); conferirCodigo(); }
  });
  $('#btn-cancelar-codigo').addEventListener('click', () => mostrarTrava(false));

  $('#btn-trocar-perfil').addEventListener('click', async () => {
    pararTudo();
    await db.guardar('perfil', null);
    $('#btn-trocar-perfil').hidden = true;
    mostrarTrava(false);
    mostrarTela('#tela-inicio');
  });

  const perfil = await db.ler('perfil');
  const liberada = await db.ler('supervisoraLiberada');
  if (perfil === 'operador') await entrarComo('operador', false);
  else if (perfil === 'supervisora' && liberada) await entrarComo('supervisora', false);
  else mostrarTela('#tela-inicio');

  /* fila de envio: por último, para nunca atrasar a abertura */
  iniciarEnvio(async () => { if (operadorPronto) { await recarregarLista(); await recarregarDias(); } }).catch(() => {});

  if ('serviceWorker' in navigator) {
    /* falha aqui não pode derrubar o app: sem service worker
       ele ainda funciona, só não abre offline               */
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

iniciar();
