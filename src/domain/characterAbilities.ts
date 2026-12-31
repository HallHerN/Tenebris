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
    summary: "Escolhe um jogador para eliminar durante a noite. Deve atacar obrigatoriamente, mas pode deixar de matar uma única vez durante toda a partida. Se for algemado, fica uma rodada sem matar e depois volta a matar, mesmo ainda algemado. Enquanto estiver algemado, não usa itens.",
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
    status: "defined",
    summary: "Toda noite, escolha um personagem e descubra quem o tem. Não revela o Diabo nem o Adorador. A resposta aparece na aba Cartas ao amanhecer.",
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
    status: "defined",
    summary: "Uma vez, a partir do 2º dia, pode se revelar durante a discussão: a votação abre na hora e a vila vota livremente.",
  },
  joker: {
    status: "defined",
    summary: "Durante a noite, troca de carta com outro jogador, e a troca vale na hora: você assume o personagem dele (até o Diabo) e ele vira Camponês. Se escolher o Adorador, ele continua Adorador e você vira Camponês.",
  },
  hermit: {
    status: "defined",
    summary: "Toda noite, compra duas cartas de item e pode ficar com uma, mesmo sem ter item.",
  },
  necromancer: {
    status: "defined",
    summary: "Um tipo de Adorador: joga do lado do Diabo e substitui o Adorador na partida. Uma única vez, à noite, escolha alguém já morto para se levantar como Esqueleto ao amanhecer.",
  },
  skeleton: {
    status: "defined",
    summary: "Todos sabem que você é um Esqueleto. Você joga do lado do Necromante: vota, incomoda e pode mentir nas discussões. Uma vez, à noite, pode bloquear a ação de alguém, sem saber se a pessoa usou alguma. Não usa itens e não pode ser revivido.",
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
