/* ============================================================
   CONFIGURAÇÃO — Controle de Operação
   ------------------------------------------------------------
   TUDO que sua irmã precisa revisar está NESTE arquivo.
   Alterou aqui? Basta publicar de novo: os celulares se
   atualizam sozinhos na próxima vez que virem internet.
   ============================================================ */

export const VERSAO_CONFIG = 1;

/* número mostrado na tela, para saber se o aparelho já atualizou.
   Tem de ser o mesmo do CACHE em sw.js                          */
export const VERSAO_APP = 12;

/* Máquinas (11).
   `planilha` é o texto que sai NA COLUNA "Máquina" do Excel.
   Só a TEA 279 aparecia como "(Locado)" na planilha; as outras
   estão sem sufixo até ela confirmar quais são locadas.        */
export const MAQUINAS = [
  { id: 'EH05',  nome: 'EH 05',   planilha: 'EH 05' },
  { id: 'EH09',  nome: 'EH 09',   planilha: 'EH 09' },
  { id: 'EP02',  nome: 'EP 02',   planilha: 'EP 02' },
  { id: 'PP01',  nome: 'PP 01',   planilha: 'PP 01' },
  { id: 'RE01',  nome: 'RE 01',   planilha: 'RE 01' },
  { id: 'TE03',  nome: 'TE 03',   planilha: 'TE 03' },
  { id: 'TEA279',nome: 'TEA 279', planilha: 'TEA 279 (Locado)' },
  { id: 'TEA340',nome: 'TEA 340', planilha: 'TEA 340' },
  { id: 'TP44',  nome: 'TP 44',   planilha: 'TP 44' },
  { id: 'TP45',  nome: 'TP 45',   planilha: 'TP 45' },
  { id: 'TP52',  nome: 'TP 52',   planilha: 'TP 52' },
  /* caminhões basculantes: checklist próprio e tela de viagens.
     A placa sai igual à da Movimentação interna da Base SOMA.  */
  { id: 'CP06',  nome: 'CP 06',   planilha: 'CP 06', tipo: 'basculante', placa: 'FDM-3091' },
  { id: 'CP07',  nome: 'CP 07',   planilha: 'CP 07', tipo: 'basculante', placa: 'IUD-3228' },
  { id: 'CP17',  nome: 'CP 17',   planilha: 'CP 17', tipo: 'basculante', placa: 'URU6C67' },
  { id: 'CP18',  nome: 'CP 18',   planilha: 'CP 18', tipo: 'basculante', placa: 'UQW7A70' },
];
export const ehBasculante = (id) => MAQUINAS.some((m) => m.id === id && m.tipo === 'basculante');

/* Operador e vala são texto livre — o operador digita.
   Local e tipo de serviço são lista fechada, abaixo.

   Pode mexer nestas listas à vontade: o QR leva o texto, não a
   posição na lista, então celular desatualizado não embaralha
   nada do lado dela. Ver app/js/pack.js.                       */

/* Local — na ordem em que ela mandou.                          */
export const LOCAIS = [
  'Classe II',
  'Classe I',
  'RCD',
  'ETE',
  'Compostagem',
  'Oficina',
  'Bota fora',
  'Almoxarifado Aberto',
  'Balança',
  'Quarentena',
  'APP',
  'Municipal',
  'Administrativo',
];

/* Tipo de serviço — cada máquina só mostra o que ela faz.
   Texto exatamente como veio da planilha dela, porque é o que
   vai para a coluna "Tipo de serviço" do Excel.                */
const SERVICOS_TEA = [
  'Compactação de Resíduos',
  'Cobertura de resíduo',
  'Empurrando entulho',
  'Ampliação',
  'Acesso',
  'Pátio',
  'Terraplanagem',
];

const SERVICOS_EH = [
  'Remonte de resíduos',
  'Carregamento de resíduos',
  'Solidificação',
  'Dreno',
  'Carregamento de terra',
  'Biogás',
  'Cobertura de resíduo',
  'Carregamento de entulho',
  'Escavação',
  'Auxilio descarregamento',
];

export const ATIVIDADES_POR_MAQUINA = {
  TEA279: SERVICOS_TEA,
  TEA340: SERVICOS_TEA,
  EH05: SERVICOS_EH,
  EH09: SERVICOS_EH,
  TP52: [
    'Sucção de lodo',
    'Sucção de óleo',
    'Abafamento',
    'Roçada',
    'Sucção de chorume',
    'Aspersão de água',
    'Sucção de fossa',
    'Sucção de resíduo',
    'Transferência',
  ],
  TE03: [
    'Cobertura de resíduo',
    'Empurrando entulho',
    'Compactação de Resíduos',
    'Cobertura da Manta PEAD',
    'Arrumando acesso',
    'Empurrando terra',
    'Pátio',
    'Conformização de talude',
    'Movimentação de terra',
    'Aceiro',
    'Terraplanagem',
  ],
  EP02: [
    'Descarga e movimentação de tambores',
    'Descarga e movimentação de IBCs',
    'Descarga',
  ],
  PP01: [
    'Carregamento de Pó de Celulose e Terra',
    'Carregamento de Pedra',
    'Remonte de resíduos',
    'Movimentação de tambores',
    'Dreno na frente de resíduos',
    'Aceiro',
    'Limpeza',
    'Carregamento de manta',
    'Carregamento de entulho',
    'Acesso',
  ],
  RE01: [
    'Solidificação',
  ],
  /* TP 44 e TP 45 não vieram na lista dela. Até virem, mostram
     todas as atividades — ver atividadesDa(), logo abaixo.     */
};

/* Serviços de uma máquina. Máquina sem lista própria recebe
   todos, em ordem alfabética: o operador nunca fica sem opção. */
export function atividadesDa(maquinaId) {
  const propria = ATIVIDADES_POR_MAQUINA[maquinaId];
  if (propria) return propria;
  const todas = new Set(Object.values(ATIVIDADES_POR_MAQUINA).flat());
  return [...todas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/* Checklist de saída da oficina — mesma lista para todas as
   máquinas. Copiado do papel, menos as seções 6 (Abastecimento)
   e 7 (Lubrificação/troca de óleo e filtros), que são da oficina
   e não do operador. Os números das seções saíram junto, porque
   pular do 5 para o 8 na tela só confunde.                     */
export const CHECKLIST = [
  { secao: 'Verificar níveis', itens: ['Óleo Motor', 'Óleo Hidráulico', 'Água Radiador'] },
  { secao: 'Limpeza', itens: ['Filtro de Ar do Motor', 'Limpeza Interna da Cabine'] },
  { secao: 'Lubrificação', itens: ['Geral'] },
  { secao: 'Sistema Elétrico', itens: ['Buzina / Alarme de Ré', 'Painel de Instrumentos', 'Faróis e Lanternas'] },
  { secao: 'Verificação', itens: ['Escadas, Acessos, Latarias', 'Material Rodante'] },
  { secao: 'Segurança', itens: ['Extintor de incêndio', 'Banco/cinto de segurança', 'Retrovisores e para-brisa'] },
];

/* O nome do item é a própria chave: é ele que vai no QR e na
   planilha. Renomear um item aqui não mexe no que já foi salvo. */
export const ITENS_CHECKLIST = CHECKLIST.flatMap((s) => s.itens);

/* Caminhão: a mesma página, com Pneus no lugar de Material
   Rodante, mais Freios e Báscula/caçamba.                      */
export const CHECKLIST_BASCULANTE = CHECKLIST.map((s) => ({
  secao: s.secao,
  itens: s.itens.flatMap((i) => (i === 'Material Rodante' ? ['Pneus', 'Freios', 'Báscula/caçamba'] : [i])),
}));
export const checklistDa = (id) => (ehBasculante(id) ? CHECKLIST_BASCULANTE : CHECKLIST);
export const itensDa = (id) => checklistDa(id).flatMap((s) => s.itens);

/* ---------- viagens dos basculantes ----------
   Nomes iguais aos da Movimentação interna da Base SOMA, do mais
   usado para o menos usado em 2026. O par [valor, texto] mostra ao
   motorista o nome que ele fala e grava o nome da Base.          */
export const MATERIAIS = [
  'Terra',
  'Material Solidificado',
  ['Pó de Fralda', 'Pó de Fralda (celulose)'],
  'Entulho',
  'Pedra',
  'Resíduos',
  'Tambores',
  'Cascalho',
  'Gesso',
  'Lodo',
  'Bags',
];
export const LOCAIS_VIAGEM = [
  'Classe II',
  'Classe I',
  ['Caixa de solidificação', 'Caixa de solidificação (quarentena)'],
  'Escavação',
  'RCD',
  'Depósito',
  'Retalude',
  'Silo',
  'Bota fora',
  'Topo de gesso',
  'Portaria',
  'ETE',
  'Pátio',
  'Oficina',
  'Municipal',
];
/* locais que têm vala: só neles o campo aparece */
export const LOCAIS_COM_VALA = ['Classe I', 'Classe II'];
export const OBJETIVOS = [
  'Solidificação',
  'Cobertura',
  'Descarte',
  'Dreno',
  'Acesso',
  'Armazenar',
  'Rampa',
  'Movimentação',
  'Biogás',
  'Limpeza',
  'Contenção',
  'Lagoa',
  'Transferência',
  'Pátio',
];
/* atalhos do 'Novo trajeto': material, origem, destino, objetivo */
export const TRAJETOS_COMUNS = [
  ['Pó de Fralda', 'Classe I', 'Caixa de solidificação', 'Solidificação'],
  ['Material Solidificado', 'Caixa de solidificação', 'Classe I', 'Descarte'],
  ['Terra', 'Classe II', 'Classe I', 'Solidificação'],
  ['Entulho', 'RCD', 'Classe II', 'Cobertura'],
  ['Pedra', 'Depósito', 'Classe II', 'Dreno'],
  ['Terra', 'Escavação', 'Classe II', 'Cobertura'],
];

/* Turnos. O da noite atravessa a meia-noite: se o checklist
   vencesse às 23:59, quem pegou a máquina às 20:00 teria de
   refazer no meio do expediente.                               */
export const TURNOS = {
  diaComeca: '07:30',
  noiteComeca: '18:00',
};

/* Regras de validação (limites de sanidade, não de bloqueio,
   exceto onde marcado como bloqueante no formulário).          */
export const REGRAS = {
  horasMaximasTurno: 14,     // acima disso: avisa
  saltoHorimetroAviso: 0.2,  // divergência da última leitura que gera aviso
  horimetroMin: 0,
  horimetroMax: 100000,
  kmMaximoDia: 300,          // caminhão: acima disso, avisa
  horasDiarioAntigo: 16,     // diário aberto há mais que isso é de outro dia
};

/* Envio automático: endereço do Apps Script da planilha Google
   (termina em /exec). Vazio = desligado, o app funciona como antes.
   Quem tem o endereço só consegue acrescentar linha: não lê nem
   apaga nada.                                                  */
export const ENVIO_URL = 'https://script.google.com/macros/s/AKfycbwidGSyR9TixUaXBHkx8CdapQ8wlQa1XVX9Sl6qveITIM9EXFjicy-pTqvErPjmtVyQ/exec';

/* Palavra que o app manda junto; tem de ser igual à célula B1 da
   aba Config. Não é segredo (este arquivo é público): decisão de
   22/12/2026, para o operador não digitar nada. Se aparecer linha
   falsa, troque a B1: o app passa a pedir a palavra nova.      */
export const ENVIO_CODIGO = 'SOMACAMPO';

/* Código do modo "Faço a planilha".

   O repositório é público, então aqui fica só o HASH — o código
   em si não existe em lugar nenhum do projeto.

   Para trocar:  npm run codigo -- "seu-codigo-aqui"
   e cole o resultado em CODIGO_HASH.

   Use 10+ caracteres com letras. Ver app/js/codigo.js para o
   que essa proteção alcança e o que ela não alcança.          */
export const CODIGO_SAL = '1bfefdf181039540a901d50247232740';
export const CODIGO_HASH = 'de8d02e2af73f091d3e00859ae13be908110d5cd44342a81d34ce9dff6e22140';
