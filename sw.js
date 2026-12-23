/* Service worker: é ele que faz o app abrir sem rede nenhuma.
   Estratégia: cache primeiro, rede só para atualizar em segundo
   plano. Quem está no campo nunca espera por rede.            */

/* troque o número quando mudar formulário ou formato de dados:
   força cada celular a descartar a versão antiga do cache.
   Troque junto o VERSAO_APP em js/config.js                    */
const CACHE = 'controle-operacao-v13';

const ARQUIVOS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './vendor/qrcode.js',
  './vendor/jsQR.js',
  './js/app.js',
  './js/checklist.js',
  './js/codigo.js',
  './js/config.js',
  './js/db.js',
  './js/texto.js',
  './js/pack.js',
  './js/planilha.js',
  './js/turno.js',
  './js/validacao.js',
  './js/operador.js',
  './js/entrega.js',
  './js/supervisora.js',
  './js/telaChecklist.js',
  './js/telaMaquinas.js',
  './js/xlsxgen.js',
  './js/pendencias.js',
  './js/envio.js',
  './js/caminhao.js',
  './js/numero.js',
  './js/envio-nucleo.js',
  './icons/icone-192.png',
  './icons/icone-512.png',
  './icons/logo-soma.png',
];

importScripts('./js/envio-nucleo.js');

/* Android: o navegador acorda este arquivo quando a internet volta,
   mesmo com o app fechado. Recusar a promessa = tentar de novo.  */
self.addEventListener('sync', (ev) => {
  if (ev.tag !== 'envio-soma') return;
  ev.waitUntil((async () => {
    const r = await self.EnvioSoma.enviar();
    const abas = await self.clients.matchAll();
    abas.forEach((c) => c.postMessage('envio-soma'));
    if (r.estado === 'rede' || r.estado === 'servidor') throw new Error('envio: ' + r.estado);
  })());
});

self.addEventListener('install', (ev) => {
  ev.waitUntil(
    caches.open(CACHE)
      /* cache: 'reload' pula o cache HTTP do navegador: sem isso,
         logo depois de publicar, o celular podia guardar a versão
         velha de algum arquivo dentro do cache novo              */
      .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (ev) => {
  if (ev.request.method !== 'GET') return;
  /* planilha Google: nunca passa pelo cache */
  if (new URL(ev.request.url).origin !== self.location.origin) return;
  /* a lista de pendências vai sempre direto à rede: o app guarda
     a cópia dele, e o cache não pode acumular uma por "?t="      */
  if (new URL(ev.request.url).pathname.endsWith('/pendencias.json')) return;

  ev.respondWith(
    caches.match(ev.request).then((guardado) => {
      const daRede = fetch(ev.request)
        .then((resposta) => {
          if (resposta && resposta.ok) {
            const copia = resposta.clone();
            caches.open(CACHE).then((c) => c.put(ev.request, copia));
          }
          return resposta;
        })
        .catch(() => guardado);

      /* offline responde na hora pelo cache; online devolve o
         cache também e aproveita a rede só para atualizar     */
      return guardado || daRede;
    })
  );
});
