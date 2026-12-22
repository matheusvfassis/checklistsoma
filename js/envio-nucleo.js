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
      const ids = new Set((recebidos && recebidos[tipo]) || []);
      for (const it of lote[tipo]) {
        if (!ids.has(it.id)) continue;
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
        corpo[tipo] = lote[tipo].map((r) => ({ id: r.id, criadoEm: r.criadoEm || '', linha: r.linha }));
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
  async function enviar({ testar = false } = {}) {
    const cfg = await ler('envioCfg');
    if (!cfg || !cfg.url || !cfg.codigo) return { estado: 'desligado', enviados: 0, faltam: 0 };
    let enviados = 0;
    let estado = 'ok';
    for (let volta = 0; volta < 50; volta++) {
      const f = await fila();
      const lote = { checklists: [], registros: [] };
      let n = 0;
      for (const tipo of TIPOS) {
        for (const r of f[tipo]) if (r.linha && n < LOTE) { lote[tipo].push(r); n++; }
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
    await guardar('envioEstado', { estado, em: new Date().toISOString() });
    return { estado, enviados, faltam };
  }

  raiz.EnvioSoma = { enviar, fila };
})(self);
