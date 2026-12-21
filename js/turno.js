/* ============================================================
   Turnos.

   O turno da noite atravessa a meia-noite de propósito: se o
   checklist vencesse às 23:59, o operador que pegou a máquina às
   20:00 teria de refazer tudo no meio do expediente.

   Um turno é identificado pelo par (dia em que começou, dia ou
   noite). A noite que começa em 17/09 continua sendo "a noite de
   17/09" à 1 da manhã do dia 18.
   ============================================================ */
import { TURNOS } from './config.js';

const emMinutos = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

/* Data do calendário no fuso DO APARELHO.
   new Date().toISOString() devolve UTC: no Brasil, das 21:00 em
   diante já virou o dia seguinte lá, e o app datava o registro
   da noite com a data de amanhã.                               */
export function dataLocal(quando = new Date()) {
  const d = quando instanceof Date ? quando : new Date(quando);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const diaAnterior = (d) => dataLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

export function turnoDe(quando = new Date()) {
  const d = quando instanceof Date ? quando : new Date(quando);
  const agora = d.getHours() * 60 + d.getMinutes();

  if (agora >= emMinutos(TURNOS.noiteComeca)) return { dia: dataLocal(d), turno: 'noite' };
  if (agora >= emMinutos(TURNOS.diaComeca)) return { dia: dataLocal(d), turno: 'dia' };
  /* antes do início do turno do dia: ainda é a noite de ontem */
  return { dia: diaAnterior(d), turno: 'noite' };
}

export const idDoTurno = (t) => `${t.dia}-${t.turno}`;

/* "2026-10-01-noite" -> { dia: '2026-10-01', turno: 'noite' } */
export function partesDoId(id) {
  const corte = String(id).lastIndexOf('-');
  return corte < 0
    ? { dia: '', turno: String(id) }
    : { dia: String(id).slice(0, corte), turno: String(id).slice(corte + 1) };
}
export const turnoAtual = () => idDoTurno(turnoDe());
export const rotuloTurno = (t) => {
  const quando = t.turno === 'noite' ? 'Noite' : 'Dia';
  return `${quando} de ${t.dia.split('-').reverse().join('/').slice(0, 5)}`;
};
