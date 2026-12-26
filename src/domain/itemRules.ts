import type { GameItem } from "./game";

export type ItemRuleStatus = "defined" | "pending";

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
    status: "pending",
    summary: "Permite reviver uma pessoa morta.",
    pending: "Definir limite de utilizações e restrições de ressurreição.",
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
    status: "pending",
    summary: "Permite descobrir a carta de alguém por meio de mímica.",
    pending: "Definir quem recebe a informação e como a mímica será realizada.",
  },
  spirit_board: {
    status: "pending",
    summary: "Permite que um jogador morto fale durante o dia.",
    pending: "Definir duração, alcance e limitações da comunicação.",
  },
  handcuff_release: {
    status: "pending",
    summary: "Item original associado à libertação da Algema, com custo histórico de 4 moedas.",
    pending: "Confirmar se continua existindo separadamente da libertação por 4 moedas e da Chave.",
  },
};

export function getItemRule(item: GameItem): ItemRule {
  return ITEM_RULES[item];
}
