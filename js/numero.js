/* Leitura de km e horímetro digitados como no papel.

   O motorista escreve "136.830" para cento e trinta e seis mil, e
   "10.612,4" (ou "10.612.4") para o horímetro. A regra: ponto ou
   vírgula seguido de 3 algarismos no fim é milhar; de 1 ou 2, é
   casa decimal.                                                  */
export function lerNumero(v) {
  const s = String(v ?? '').replace(/\s+/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return NaN;
  const m = /^(.*)[.,](\d{1,2})$/.exec(s);
  const inteiro = (m ? m[1] : s).replace(/[.,]/g, '');
  return Number(m ? `${inteiro}.${m[2]}` : inteiro);
}

/* campo que pode ficar em branco: vazio = null, texto errado = NaN */
export const lerOpcional = (v) => (String(v ?? '').trim() === '' ? null : lerNumero(v));

export const brKm = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
