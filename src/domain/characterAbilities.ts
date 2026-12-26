import type { CharacterRole } from "./game";

/**
 * Catálogo de habilidades baseado no Livro de Regras TENEBIS 1.0.
 * Documenta regras e pendências; não executa habilidades automaticamente.
 */
export type AbilityDefinitionStatus = "defined" | "partial" | "pending" | "in_development" | "conflict";
export type AbilityTiming = "night" | "day" | "discussion" | "judgment" | "passive" | "unknown";

export interface CharacterAbilityDefinition {
  role: CharacterRole;
  status: AbilityDefinitionStatus;
  timing: AbilityTiming;
  title: string;
  description: string;
  restrictions: string[];
  pendingDecisions: string[];
}

export const CHARACTER_ABILITY_RULES: Record<CharacterRole, CharacterAbilityDefinition> = {
  devil: {
    role: "devil", status: "partial", timing: "night", title: "Ataque noturno",
    description: "Escolhe um jogador para eliminar durante a noite. Deve atacar obrigatoriamente, mas pode deixar de matar uma única vez durante toda a partida.",
    restrictions: ["Quando algemado, fica obrigatoriamente uma rodada sem matar.", "Os itens do Diabo ficam bloqueados enquanto estiver algemado."],
    pendingDecisions: ["Depois da rodada obrigatória sem atacar, pode voltar a matar ainda algemado ou precisa ser libertado?"],
  },
  worshipper: {
    role: "worshipper", status: "defined", timing: "night", title: "Aliado do Diabo",
    description: "Acorda junto com o Diabo durante a noite e ajuda indiretamente o Diabo durante as discussões.",
    restrictions: ["Não possui habilidade especial descrita no documento original."], pendingDecisions: [],
  },
  angel: {
    role: "angel", status: "partial", timing: "unknown", title: "Ressurreição",
    description: "Possui a habilidade de reviver um jogador morto.", restrictions: [],
    pendingDecisions: ["Quantidade de utilizações e limitações da ressurreição."],
  },
  fortune_teller: {
    role: "fortune_teller", status: "partial", timing: "night", title: "Leitura por mímica",
    description: "Descobre a habilidade de outro jogador por meio de mímica direcionada ao Mestre.",
    restrictions: ["Não pode identificar o Diabo nem o Adorador."],
    pendingDecisions: ["Como a habilidade funciona exatamente?", "Quais informações o Mestre pode revelar?"],
  },
  soldier: {
    role: "soldier", status: "partial", timing: "night", title: "Proteção",
    description: "Escolhe um jogador para proteger durante a noite. A proteção impede que o alvo seja eliminado pelo ataque do Diabo naquela noite.",
    restrictions: ["A proteção contra o ataque do Diabo está confirmada."],
    pendingDecisions: ["A proteção também funciona contra outros efeitos de morte, como Foice ou habilidade do Caçador?"],
  },
  hunter: {
    role: "hunter", status: "partial", timing: "night", title: "Caçada",
    description: "Escolhe alguém para eliminar durante a noite. Se acertar o Diabo, os heróis vencem. Se errar o Diabo, morre por julgamento, conforme a regra original.",
    restrictions: [],
    pendingDecisions: ["Como será realizado o julgamento do Caçador?", "Existe possibilidade de defesa?"],
  },
  king: {
    role: "king", status: "partial", timing: "day", title: "Julgamento forçado",
    description: "Pode revelar sua identidade e, ao fazê-lo, força um julgamento.",
    restrictions: [], pendingDecisions: ["O julgamento forçado segue todas as regras normais de votação?"],
  },
  joker: {
    role: "joker", status: "conflict", timing: "unknown", title: "Troca de personagem",
    description: "O livro descreve duas variantes de troca, mas a regra do Coringa foi modificada em decisões posteriores. Não ativar até consolidar a versão definitiva.",
    restrictions: [],
    pendingDecisions: ["Confirmar a regra vigente do Coringa Infinito e sua interação com o Adorador.", "Confirmar a regra vigente do Coringa com modo infinito desativado."],
  },
  hermit: {
    role: "hermit", status: "partial", timing: "night", title: "Escolha de item",
    description: "Durante a noite, compra duas cartas de item e escolhe uma.",
    restrictions: [],
    pendingDecisions: ["O documento também diz que o Eremita precisa possuir um item para usar a habilidade. Esclarecer como essa exigência funciona junto da compra de duas cartas."],
  },
  necromancer: {
    role: "necromancer", status: "defined", timing: "night", title: "Necromancia",
    description: "Transforma um jogador morto em Esqueleto e acorda junto com o Diabo.",
    restrictions: ["Substitui o Adorador na configuração em que estiver ativo; não é simultâneo ao Adorador."], pendingDecisions: [],
  },
  skeleton: {
    role: "skeleton", status: "in_development", timing: "unknown", title: "Personagem criado pelo Necromante",
    description: "É criado por meio da habilidade do Necromante.", restrictions: [],
    pendingDecisions: ["Identidade, habilidades, limitações e condições específicas ainda precisam ser definidas."],
  },
  mimic: {
    role: "mimic", status: "in_development", timing: "unknown", title: "Metamorfo / Mímico",
    description: "O documento original apresenta o personagem como uma possibilidade de substituição do Coringa.",
    restrictions: [],
    pendingDecisions: ["Confirmar mecânica, condições de troca, consequências para o jogador que recebe a troca e se o personagem permanece ou sai da partida."],
  },
  peasant: {
    role: "peasant", status: "defined", timing: "passive", title: "Sem habilidade especial",
    description: "Pertence ao lado dos heróis e não possui habilidade especial descrita.", restrictions: [], pendingDecisions: [],
  },
};

export function getCharacterAbility(role: CharacterRole): CharacterAbilityDefinition {
  return CHARACTER_ABILITY_RULES[role];
}

/** Só personagens com regra integralmente definida podem ser habilitados por execução automática. */
export function canExecuteCharacterAbility(role: CharacterRole): boolean {
  return CHARACTER_ABILITY_RULES[role].status === "defined";
}
