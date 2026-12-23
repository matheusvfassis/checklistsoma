/* ============================================================
   Envio automático, lado da tela.

   Três camadas, da mais cômoda para a mais garantida:
     1) Android: o service worker envia com o app fechado, quando
        a internet volta (Background Sync). iPhone não tem isso.
     2) Qualquer celular: envia ao abrir o app, ao voltar para ele,
        ao salvar e quando a internet volta com ele aberto.
     3) QR / WhatsApp, como sempre foi.

   Com ENVIO_URL vazio em config.js, nada disto aparece.
   ============================================================ */
import './envio-nucleo.js';
import * as db from './db.js';
import { ENVIO_URL, ENVIO_CODIGO } from './config.js';
import { COLUNAS, COLUNAS_VIAGEM, colunasChecklistDe, paraPlanilha, paraPlanilhaChecklist,
  viagensParaPlanilha } from './planilha.js';

const $ = (s) => document.querySelector(s);
const ligado = () => /^https:\/\/script\.google\.com\//.test(ENVIO_URL);
let aoMudar = () => {};
let emCurso = null;
let deNovo = false;

/* a linha já vai pronta, com os títulos da planilha de sempre */
const montar = (colunas, dados) =>
  Object.fromEntries(colunas.map((c) => [c.titulo, dados[c.campo] ?? '']));

async function prepararLinhas() {
  const f = await self.EnvioSoma.fila();
  for (const r of f.registros) {
    if (r.tipo === 'basculante') {
      if (!r.linhas) {
        await db.salvarRegistro({ ...r, linhas: {
          viagens: viagensParaPlanilha(r).map((v, n) => ({ id: r.id + 't' + n, linha: montar(COLUNAS_VIAGEM, v) })),
          caminhoes: [],   // aba antiga (v9): o km agora vai na Movimentação
        } });
      }
    } else if (!r.linha) await db.salvarRegistro({ ...r, linha: montar(COLUNAS, paraPlanilha([r])[0]) });
  }
  for (const c of f.checklists) {
    if (!c.linha) await db.salvarChecklist({ ...c, linha: montar(colunasChecklistDe([c]), paraPlanilhaChecklist([c])[0]) });
  }
  return f.registros.length + f.checklists.length;
}

/* pede ao Android para enviar mesmo com o app fechado */
async function agendar() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg && reg.sync) await reg.sync.register('envio-soma');
  } catch { /* iPhone ou navegador sem suporte: vale a camada 2 */ }
}

const hora = (iso) => new Date(iso).toLocaleString('pt-BR',
  { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function pintar(enviando = false) {
  const caixa = $('#envio');
  if (!ligado()) { caixa.hidden = true; return; }
  const [cfg, est, f, perfil, confirmado] = await Promise.all([
    db.ler('envioCfg'), db.ler('envioEstado'), self.EnvioSoma.fila(), db.ler('perfil'), db.ler('envioConfirmado'),
  ]);
  /* antes de escolher o perfil não há o que mostrar */
  if (!perfil) { caixa.hidden = true; return; }
  const n = f.registros.length + f.checklists.length;
  const itens = `${n} lançamento${n === 1 ? '' : 's'}`;
  const erroCodigo = !cfg || !cfg.codigo || (est && est.estado === 'codigo');
  let classe = 'ok';
  let texto;
  let semConfirmar = false;
  if (!cfg || !cfg.codigo) {
    classe = 'aviso'; texto = 'Falta ativar o envio automático neste celular.';
  } else if (enviando) {
    classe = 'aviso'; texto = n ? `Enviando ${itens}…` : 'Conferindo…';
  } else if (est && est.estado === 'codigo') {
    classe = 'erro'; texto = 'Código de envio recusado. Confira e digite de novo.';
  } else if (n) {
    classe = 'aviso';
    texto = est && est.estado === 'servidor' && navigator.onLine
      ? `${itens} esperando: a planilha não respondeu. O app tenta de novo sozinho.`
      : `${itens} esperando internet. Está guardado no celular.`;
  } else if (est && est.estado !== 'ok' && confirmado) {
    /* fila vazia = a planilha confirmou tudo; a falha foi numa
       tentativa que já não tinha nada para mandar              */
    texto = `Tudo enviado · ${hora(confirmado)}`;
  } else if (est && est.estado !== 'ok') {
    /* fila vazia, mas a planilha nunca confirmou o código */
    classe = 'aviso'; semConfirmar = true;
    texto = 'A planilha não respondeu. O app tenta de novo sozinho.';
  } else {
    texto = est && est.estado === 'ok' ? `Tudo enviado · ${hora(est.em)}` : 'Nada para enviar.';
  }
  caixa.hidden = false;
  caixa.className = 'envio ' + classe;
  $('#envio-texto').textContent = texto;
  $('#envio-agora').hidden = enviando || erroCodigo || !(n || semConfirmar);
  $('#envio-ativar').hidden = enviando || !erroCodigo;
}

/* chamada em todo momento bom para enviar; nunca atrapalha a tela */
export async function sincronizar({ testar = false } = {}) {
  if (!ligado()) return null;
  if (emCurso) { deNovo = true; return emCurso; }
  emCurso = (async () => {
    let r = null;
    try {
      const n = await prepararLinhas();
      if (n) await agendar();
      /* fila vazia com falha antiga gravada: sem novo teste, o aviso
         amarelo ficaria na tela até o próximo lançamento            */
      if (!n && !testar) {
        const [est, confirmado] = await Promise.all([db.ler('envioEstado'), db.ler('envioConfirmado')]);
        testar = !!est && (est.estado === 'rede' || est.estado === 'servidor') && !confirmado;
      }
      if (navigator.onLine !== false && (n || testar)) {
        await pintar(true);
        r = await self.EnvioSoma.enviar({ testar });
      }
    } catch { /* o que falhou continua na fila */ }
    await pintar();
    if (r && r.enviados) await aoMudar();
    return r;
  })();
  try { return await emCurso; } finally {
    emCurso = null;
    /* salvaram outro lançamento durante o envio */
    if (deNovo) { deNovo = false; sincronizar(); }
  }
}

async function ativar(codigo) {
  const limpo = String(codigo || '').replace(/\s+/g, '').toUpperCase();
  if (!limpo) return;
  await db.guardar('envioCfg', { url: ENVIO_URL, codigo: limpo });
  await db.guardar('envioEstado', null);
  await db.guardar('envioConfirmado', null);   // código novo: precisa confirmar de novo
  await sincronizar({ testar: true });
}

export async function iniciarEnvio(quandoMudar) {
  aoMudar = quandoMudar;
  /* pede para o celular não apagar o que ainda não foi enviado
     quando faltar espaço                                       */
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* sem suporte */ }
  if (!ligado()) return;

  /* já vem ativado. Código digitado à mão só vale enquanto a
     planilha aceitar; recusado, volta para o que vem no app   */
  const [cfg, est] = await Promise.all([db.ler('envioCfg'), db.ler('envioEstado')]);
  const recusado = est && est.estado === 'codigo';
  const codigo = cfg && cfg.codigo && !recusado ? cfg.codigo : ENVIO_CODIGO;
  if (!cfg || cfg.codigo !== codigo || cfg.url !== ENVIO_URL) {
    await db.guardar('envioCfg', { url: ENVIO_URL, codigo });
  }

  $('#envio-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const campo = $('#envio-codigo');
    ativar(campo.value);
    campo.value = '';
  });
  $('#envio-agora').addEventListener('click', () => sincronizar({ testar: true }));
  addEventListener('online', () => sincronizar());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  setInterval(() => { if (!document.hidden) sincronizar(); }, 120000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', async (ev) => {
      if (ev.data === 'envio-soma') { await pintar(); await aoMudar(); }
    });
  }

  /* link de ativação: .../checklistsoma/#ativar=CODIGO */
  const m = /^#ativar=([A-Za-z0-9]{4,30})$/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    await ativar(m[1]);
  } else await sincronizar();
}
