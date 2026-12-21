/* ============================================================
   Painel de máquinas — a primeira tela do operador.

   Além de escolher, o painel mostra o estado de cada máquina
   neste turno e neste aparelho: já liberada pelo checklist, ou
   com um turno em aberto esperando o horímetro final. É o
   lugar certo para isso, porque é onde ele olha antes de
   começar qualquer coisa.
   ============================================================ */
import { MAQUINAS } from './config.js';
import * as db from './db.js';
import { turnoAtual } from './turno.js';
import { checklistDoTurno } from './checklist.js';
import { esc } from './texto.js';

let aoEscolher = null;

export function ligarTelaMaquinas(escolheu) {
  aoEscolher = escolheu;
}

export async function pintarMaquinas() {
  const [registros, checklists] = await Promise.all([
    db.listarRegistros(), db.listarChecklists(),
  ]);
  const turno = turnoAtual();
  const grade = document.querySelector('#grade-maquinas');
  grade.innerHTML = '';

  for (const m of MAQUINAS) {
    const liberada = !!checklistDoTurno(checklists, m.id, turno);
    const aberto = registros.some((r) => r.aberto && r.maquina === m.id);

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'maquina' + (aberto ? ' com-aberto' : liberada ? ' liberada' : '');
    botao.innerHTML = `<strong>${esc(m.nome)}</strong><span>${
      aberto ? 'Turno em aberto' : liberada ? 'Checklist feito' : 'Precisa de checklist'
    }</span>`;
    botao.addEventListener('click', () => aoEscolher(m.id, liberada));
    grade.append(botao);
  }
}
