/** Mensagem exibida ao fim de uma votação. */
export const crossSaved = (name: string) => `${name} foi julgado, mas a Cruz o livrou.`;

export function voteMessage(input: { valid: boolean; votes: number; skips: number; eliminated?: string }): string {
  const { valid, votes, skips, eliminated } = input;
  if (valid) return eliminated ? `${eliminated} foi executado pela vila.` : "A votação empatou: ninguém foi executado.";
  if (votes === 0 && skips > 0) return "Votação pulada: os jogadores escolheram não votar.";
  if (skips > 0) return "Votação anulada por escolha dos jogadores: não houve 3 votos.";
  return "Votação anulada por falta de votos.";
}

export const DISCUSSION_SKIPPED = "Discussão pulada: todos os jogadores pediram.";
