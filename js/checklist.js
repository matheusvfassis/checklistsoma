/* ============================================================
   Checklist de saída da oficina.

   Regras, confirmadas com ela:
   - todo item é marcado OK ou N/C, sem deixar em branco;
   - N/C exige observação — é ela que vira ordem de serviço;
   - N/C NÃO impede operar. No papel que serviu de modelo, a
     máquina saiu com buzina e alarme de ré sem funcionar, sem
     extintor e sem cinto, e foi operada assim mesmo. O app
     registra; travar máquina é decisão de gente, não de
     formulário.

   Vale por (máquina + turno + aparelho): quem já fez o da pá
   neste turno não refaz ao voltar nela. Um celular não enxerga
   o checklist feito no outro, porque não há rede no local.
   ============================================================ */
import { itensDa, ehBasculante } from './config.js';

export const OK = 'ok';
export const NC = 'nc';

const marcado = (c, item) => c && c.itens && c.itens[item];
const obsDe = (c, item) => String((c && c.obsItens && c.obsItens[item]) ?? '').trim();

export function validarChecklist(c) {
  const erros = [];
  if (!c || !c.operador) erros.push('Falta o nome do operador.');
  if (!c || !c.maquina) erros.push('Falta a máquina.');
  if (c && ehBasculante(c.maquina) && !Number.isFinite(c.km)) erros.push('Falta o km.');
  /* caminhão: horímetro só se tiver (nem todo painel mostra) */
  if (c && ehBasculante(c.maquina)) {
    if (c.hIni !== null && !Number.isFinite(c.hIni)) erros.push('Horímetro: escreva só números, ou deixe em branco.');
  } else if (!c || !Number.isFinite(c.hIni)) erros.push('Falta o horímetro.');

  const lista = itensDa(c && c.maquina);
  const semMarcar = lista.filter((i) => marcado(c, i) !== OK && marcado(c, i) !== NC);
  if (semMarcar.length === 1) erros.push(`Falta marcar: ${semMarcar[0]}.`);
  else if (semMarcar.length > 1) erros.push(`Faltam ${semMarcar.length} itens sem marcar.`);

  const semObs = lista.filter((i) => marcado(c, i) === NC && !obsDe(c, i));
  if (semObs.length === 1) erros.push(`Escreva o que houve em: ${semObs[0]}.`);
  else if (semObs.length > 1) erros.push(`${semObs.length} itens não conformes sem observação.`);

  return { erros, ok: erros.length === 0 };
}

export const naoConformidades = (c) => itensDa(c && c.maquina)
  .filter((i) => marcado(c, i) === NC)
  .map((i) => ({ item: i, obs: obsDe(c, i) }));

export function resumoChecklist(c) {
  const quantas = naoConformidades(c).length;
  return quantas === 0 ? 'Tudo conforme'
    : `${quantas} não conformidade${quantas === 1 ? '' : 's'}`;
}

/* o que a tela do operador pergunta: esta máquina já foi
   liberada neste turno, por este aparelho?                     */
export const checklistDoTurno = (checklists, maquina, turno) =>
  checklists.find((c) => c.maquina === maquina && c.turno === turno) || null;
