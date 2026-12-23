/* Armazenamento local (IndexedDB). O envio automático (envio.js)
   lê daqui; "enviado" = a planilha confirmou que gravou.      */

const NOME_DB = 'soma-controle';
/* v2 acrescentou "checklists". Subir este número é o que faz o
   navegador criar a coleção nova em quem já tem o app.        */
const VERSAO_DB = 2;
let _db = null;

function abrir() {
  if (_db) return Promise.resolve(_db);
  return new Promise((ok, erro) => {
    const req = indexedDB.open(NOME_DB, VERSAO_DB);
    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;
      if (!db.objectStoreNames.contains('registros')) {
        const st = db.createObjectStore('registros', { keyPath: 'id' });
        st.createIndex('porData', 'data');
        st.createIndex('porEntrega', 'entregue');
      }
      if (!db.objectStoreNames.contains('checklists')) {
        const st = db.createObjectStore('checklists', { keyPath: 'id' });
        st.createIndex('porTurno', 'turno');
        st.createIndex('porEntrega', 'entregue');
      }
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv');
      }
    };
    req.onsuccess = () => { _db = req.result; ok(_db); };
    req.onerror = () => erro(req.error);
  });
}

function tx(store, modo, fn) {
  return abrir().then((db) => new Promise((ok, erro) => {
    const t = db.transaction(store, modo);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error);
  }));
}

const listar = (store) => tx(store, 'readonly', (s) => s.getAll())
  .then((rs) => (rs || []).sort((a, b) =>
    (a.data + a.criadoEm).localeCompare(b.data + b.criadoEm)));

/* ---- registros de horas ---- */
export const salvarRegistro = (r) => tx('registros', 'readwrite', (s) => s.put(r));
export const apagarRegistro = (id) => tx('registros', 'readwrite', (s) => s.delete(id));
export const listarRegistros = () => listar('registros').then((rs) => rs.filter((r) => !r.tipo));

/* ---- diários dos caminhões ----
   Ficam na mesma coleção, marcados com tipo: 'basculante'. Coleção
   nova obrigaria a subir VERSAO_DB, e isso trava a abertura se o
   app antigo estiver aberto em outra aba do mesmo celular.       */
export const listarDiarios = () => listar('registros').then((rs) => rs.filter((r) => r.tipo === 'basculante'));

/* ---- checklists de saída da oficina ---- */
export const salvarChecklist = (c) => tx('checklists', 'readwrite', (s) => s.put(c));
export const apagarChecklist = (id) => tx('checklists', 'readwrite', (s) => s.delete(id));
export const listarChecklists = () => listar('checklists');

/* Entrada em lote, do lado de quem recebe. O mesmo QR lido duas
   vezes não duplica: quem já está guardado é ignorado em
   silêncio, pelo id.                                           */
export async function salvarVarios(store, itens) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(store, 'readwrite');
    const alvo = t.objectStore(store);
    let novos = 0, repetidos = 0;
    if (!itens.length) { t.oncomplete = () => ok({ novos, repetidos }); return; }
    for (const item of itens) {
      const g = alvo.get(item.id);
      g.onsuccess = () => {
        if (g.result) repetidos++;
        else { alvo.put(item); novos++; }
      };
    }
    t.oncomplete = () => ok({ novos, repetidos });
    t.onerror = () => erro(t.error);
  });
}

/* ---- preferências / estado ---- */
export const guardar = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const ler = (k) => tx('kv', 'readonly', (s) => s.get(k));

/* Não existe aqui nenhum resumo de "última leitura por máquina".
   Guardar isso parecia econômico, mas embutia a suposição de que
   os lançamentos chegam em ordem cronológica — e ela quebra no
   primeiro registro retroativo. A posição na cadeia é sempre
   derivada dos registros, em acharVizinhos() (validacao.js).   */
