/* ============================================================
   Núcleo do envio automático para a planilha Google.

   Roda em dois lugares: na página (app aberto) e no service
   worker (Android, app fechado). Por isso não usa import/export:
   deixa tudo em self.EnvioSoma.

   Regra de ouro: um lançamento só sai da fila quando a planilha
   devolve o id dele confirmando que gravou. Mandar duas vezes não
   duplica, porque a planilha confere o id.
   ============================================================ */
(function (raiz) {
  const LOTE = 40;
  const ESPERA_MS = 45000;
  const TIPOS = ['checklists', 'registros'];

  function abrir() {
    return new Promise((ok, erro) => {
      /* sem número de versão: abre o banco do app como ele estiver.
         Se ainda não existe, não cria (quem cria é o db.js)       */
      const req = indexedDB.open('soma-controle');
      req.onupgradeneeded = () => req.transaction.abort();
      req.onsuccess = () => ok(req.result);
      req.onerror = () => erro(req.error);
    });
  }

  async function comBanco(lojas, modo, fn) {
    const banco = await abrir();
    try {
      return await new Promise((ok, erro) => {
        const t = banco.transaction(lojas, modo);
        const saida = fn(t);
        t.oncomplete = () => ok(saida);
        t.onerror = () => erro(t.error);
        t.onabort = () => erro(t.error);
      });
    } finally { banco.close(); }
  }

  const ler = (k) => comBanco(['kv'], 'readonly', (t) => {
    const s = {};
    t.objectStore('kv').get(k).onsuccess = (ev) => { s.v = ev.target.result; };
    return s;
  }).then((s) => s.v);

  const guardar = (k, v) => comBanco(['kv'], 'readwrite', (t) => { t.objectStore('kv').put(v, k); });

  const naFila = (r) => !r.enviado && !r.aberto;

  /* diário de caminhão (r.linhas) vira várias linhas: uma por
     trajeto e uma do dia. Só sai da fila com todas confirmadas.  */
  const PARTES = ['viagens', 'caminhoes'];
  const pronto = (r) => r.linha || r.linhas;
  const peso = (r) => (r.linhas ? Math.max(1, r.linhas.viagens.length) : 1);
  const chegou = (r, tipo, recebidos) => {
    const tem = (t, id) => ((recebidos && recebidos[t]) || []).includes(id);
    return r.linhas ? PARTES.every((p) => r.linhas[p].every((l) => tem(p, l.id))) : tem(tipo, r.id);
  };

  async function fila() {
    const s = await comBanco(TIPOS, 'readonly', (t) => {
      const o = {};
      for (const tipo of TIPOS) {
        t.objectStore(tipo).getAll().onsuccess = (ev) => { o[tipo] = ev.target.result.filter(naFila); };
      }
      return o;
    });
    return s;
  }

  /* marca só o que ainda está igual ao que foi mandado */
  const confirmar = (lote, recebidos) => comBanco(TIPOS, 'readwrite', (t) => {
    const s = { n: 0 };
    const quando = new Date().toISOString();
    for (const tipo of TIPOS) {
      const loja = t.objectStore(tipo);
      for (const it of lote[tipo]) {
        if (!chegou(it, tipo, recebidos)) continue;
        loja.get(it.id).onsuccess = (ev) => {
          const atual = ev.target.result;
          if (!atual || atual.hFim !== it.hFim || atual.criadoEm !== it.criadoEm) return;
          loja.put({ ...atual, enviado: quando, entregue: true });
          s.n++;
        };
      }
    }
    return s;
  }).then((s) => s.n);

  async function mandar(cfg, lote) {
    const corte = new AbortController();
    const relogio = setTimeout(() => corte.abort(), ESPERA_MS);
    try {
      const corpo = { codigo: cfg.codigo };
      for (const tipo of TIPOS) {
        corpo[tipo] = lote[tipo].filter((r) => !r.linhas).map((r) => ({ id: r.id, criadoEm: r.criadoEm || '', linha: r.linha }));
      }
      const diarios = lote.registros.filter((r) => r.linhas);
      if (diarios.length) {
        for (const p of PARTES) {
          corpo[p] = diarios.flatMap((r) => r.linhas[p].map((l) => ({ id: l.id, criadoEm: r.criadoEm || '', linha: l.linha })));
        }
      }
      /* text/plain de propósito: com application/json o navegador
         faz uma pergunta antes (preflight) que o Google não responde */
      const r = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(corpo),
        redirect: 'follow',
        credentials: 'omit',
        signal: corte.signal,
      });
      if (!r.ok) return { ok: false, erro: 'servidor' };
      try { return await r.json(); } catch { return { ok: false, erro: 'servidor' }; }
    } catch {
      return { ok: false, erro: 'rede' };
    } finally { clearTimeout(relogio); }
  }

  /* devolve { estado, enviados, faltam }
     estado: 'desligado' | 'ok' | 'rede' | 'codigo' | 'servidor' */
  async function enviarAgora({ testar = false } = {}) {
    const cfg = await ler('envioCfg');
    if (!cfg || !cfg.url || !cfg.codigo) return { estado: 'desligado', enviados: 0, faltam: 0 };
    let enviados = 0;
    let estado = 'ok';
    for (let volta = 0; volta < 50; volta++) {
      const f = await fila();
      const lote = { checklists: [], registros: [] };
      let n = 0;
      for (const tipo of TIPOS) {
        for (const r of f[tipo]) if (pronto(r) && n < LOTE) { lote[tipo].push(r); n += peso(r); }
      }
      if (!n && !(testar && volta === 0)) break;
      const resp = await mandar(cfg, lote);
      if (!resp || !resp.ok) {
        const e = resp && resp.erro;
        estado = e === 'rede' || e === 'codigo' ? e : 'servidor';
        break;
      }
      if (!n) break;
      const c = await confirmar(lote, resp.recebidos);
      enviados += c;
      if (!c) { estado = 'servidor'; break; }
    }
    const f = await fila();
    const faltam = f.checklists.length + f.registros.length;
    const em = new Date().toISOString();
    await guardar('envioEstado', { estado, em });
    if (estado === 'ok' && (enviados || testar)) await guardar('envioConfirmado', em);
    return { estado, enviados, faltam };
  }

  /* a tela e o service worker podem querer enviar no mesmo instante:
     um espera o outro. Sem isso, a falha de um cobria o sucesso do
     outro no aviso. Celular antigo sem essa trava envia direto.   */
  const enviar = (opcoes) => (raiz.navigator && raiz.navigator.locks
    ? raiz.navigator.locks.request('envio-soma', () => enviarAgora(opcoes))
    : enviarAgora(opcoes));

  raiz.EnvioSoma = { enviar, fila };
})(self);
