import type { CharacterRole } from "./game";

export type AbilityRuleStatus = "defined" | "no_special_ability" | "in_development" | "pending";

export interface CharacterAbilityRule {
  status: AbilityRuleStatus;
  summary: string;
  pending?: string;
}

/**
 * Catálogo textual extraído do Livro de Regras 1.0.
 * Isto documenta regras, mas não executa habilidades dentro da partida.
 * Regras pendentes e personagens em desenvolvimento permanecem explicitamente bloqueados.
 */
export const CHARACTER_ABILITIES: Record<CharacterRole, CharacterAbilityRule> = {
  devil: {
    status: "defined",
    summary: "Escolhe um jogador para eliminar durante a noite. Deve atacar obrigatoriamente, mas pode deixar de matar uma única vez durante toda a partida. Se estiver algemado, fica obrigatoriamente uma rodada sem matar e seus itens ficam bloqueados.",
    pending: "Definir se pode voltar a atacar após essa rodada mesmo continuando algemado.",
  },
  worshipper: {
    status: "no_special_ability",
    summary: "Pertence ao lado dos vilões, acorda junto com o Diabo e o ajuda indiretamente durante as discussões. O documento não descreve habilidade especial.",
  },
  angel: {
    status: "pending",
    summary: "Pode reviver um jogador morto.",
    pending: "Definir quantidade de utilizações e limitações da ressurreição.",
  },
  fortune_teller: {
    status: "pending",
    summary: "Descobre a habilidade de outro jogador por meio de mímica direcionada ao Mestre. Não pode identificar o Diabo nem o Adorador.",
    pending: "Definir como a habilidade funciona e quais informações o Mestre poderá revelar.",
  },
  soldier: {
    status: "pending",
    summary: "Escolhe um jogador para proteger durante a noite. A proteção impede que o alvo seja eliminado pelo ataque do Diabo naquela noite.",
    pending: "Definir se protege contra outros efeitos de morte, como Foice ou habilidade do Caçador.",
  },
  hunter: {
    status: "pending",
    summary: "Escolhe alguém para eliminar durante a noite. Se acertar o Diabo, os heróis vencem. Se errar o Diabo, morre por julgamento, conforme a regra original.",
    pending: "Definir como será realizado o julgamento e se existe possibilidade de defesa.",
  },
  king: {
    status: "pending",
    summary: "Pode revelar sua identidade e, ao fazê-lo, força um julgamento.",
    pending: "Confirmar se o julgamento forçado segue todas as regras normais de votação.",
  },
  joker: {
    status: "pending",
    summary: "O documento descreve dois modos. Coringa Infinito: troca de personagem com outro jogador; quem recebe o Coringa passa a ser o novo Coringa e pode trocar novamente; a troca pode continuar indefinidamente. Coringa Infinito desativado: troca com outro jogador, assume o personagem recebido e o dono original vira Camponês; depois o Coringa sai da partida. O documento prevê exceções quando a troca envolve o Adorador.",
    pending: "Confirmar a versão definitiva dos dois modos: há decisões posteriores do projeto que divergem do texto desta versão do livro.",
  },
  hermit: {
    status: "pending",
    summary: "Durante a noite, compra duas cartas de item e escolhe uma. O documento também diz que precisa possuir um item para utilizar a habilidade.",
    pending: "Esclarecer como a exigência de possuir um item funciona junto da compra de duas cartas.",
  },
  necromancer: {
    status: "defined",
    summary: "Substitui o Adorador na configuração em que estiver ativo (não deve coexistir com ele), transforma um jogador morto em Esqueleto e acorda junto com o Diabo.",
  },
  skeleton: {
    status: "in_development",
    summary: "É criado pela habilidade do Necromante.",
    pending: "Identidade, habilidades, limitações e condições específicas ainda precisam ser definidas.",
  },
  mimic: {
    status: "in_development",
    summary: "O documento apresenta Metamorfo/Mímico como uma possibilidade de substituição do Coringa.",
    pending: "Confirmar mecânica, condições de troca, consequências para quem recebe a troca e se permanece ou sai da partida.",
  },
  peasant: {
    status: "no_special_ability",
    summary: "Pertence ao lado dos heróis e não possui habilidade especial descrita.",
  },
};

export function getCharacterAbility(role: CharacterRole): CharacterAbilityRule {
  return CHARACTER_ABILITIES[role];
}
