import type { GameItem } from "./game";

export type ItemRuleStatus = "defined" | "passive" | "pending";

export interface ItemRule {
  status: ItemRuleStatus;
  summary: string;
  pending?: string;
}

/**
 * Catálogo de regras extraído do Livro de Regras 1.0 e das decisões posteriores.
 * O catálogo informa o que já está definido; não executa efeitos no Firestore.
 * Itens pendentes ficam identificados para não serem usados como se tivessem regra completa.
 */
export const ITEM_RULES: Record<GameItem, ItemRule> = {
  harp: {
    status: "defined",
    summary: "Permite reviver uma pessoa morta. Ela volta sem moedas e sem itens.",
  },
  scythe: {
    status: "defined",
    summary: "Permite matar uma pessoa. A morte deve aplicar a perda de moedas e itens; eliminar o Diabo concede vitória aos heróis.",
  },
  handcuffs: {
    status: "defined",
    summary: "Prende um jogador. Enquanto algemado, não pode realizar ações, votar ou usar itens e habilidades. A libertação pode ocorrer por pagamento de 4 moedas ou pelo uso de uma Chave.",
  },
  key: {
    status: "defined",
    summary: "Uso único. Em alvo algemado, liberta e transfere a Algema para quem usou a Chave. Em alvo não algemado, rouba o item que ele possui. A Chave é descartada.",
  },
  censer: {
    status: "defined",
    summary: "Escolha um personagem e descubra quem o tem. Não revela o Diabo nem o Adorador.",
  },
  spirit_board: {
    status: "defined",
    summary: "A partir do 2º dia, use em um morto: ele volta a falar até a votação, só com sim, não ou frases curtas.",
  },
  bag: { status: "passive", summary: "Abre um segundo espaço de item até você morrer. Cada item continua custando 3 moedas." },
  shield: { status: "defined", summary: "Use em outra pessoa: ela fica protegida da morte durante a próxima noite." },
  rosary: { status: "passive", summary: "Salva você de uma morte, uma vez. É usado sozinho. Não salva do julgamento." },
  coin_bag: { status: "defined", summary: "Dá 3 ou 4 moedas, por sorte, até o limite de 5." },
  scales: { status: "defined", summary: "Obriga alguém a trocar o item que tem por outro sorteado." },
  cross: { status: "passive", summary: "Livra você do julgamento, uma vez. É usada sozinha." },
  handcuff_release: {
    status: "pending",
    summary: "Item original associado à libertação da Algema, com custo histórico de 4 moedas.",
    pending: "Confirmar se continua existindo separadamente da libertação por 4 moedas e da Chave.",
  },
};

export function getItemRule(item: GameItem): ItemRule {
  return ITEM_RULES[item];
}
