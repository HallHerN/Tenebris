import type { GameSetup } from "./game";

export interface SetupValidation {
  valid: boolean;
  errors: string[];
}

/**
 * Valida somente regras já decididas.
 * Regras ainda em discussão (por exemplo, partida sem Diabo) não são presumidas.
 */
export function validateGameSetup(setup: GameSetup): SetupValidation {
  const errors: string[] = [];

  if (!Number.isInteger(setup.playerCount) || setup.playerCount < 1) {
    errors.push("O número de jogadores deve ser um inteiro maior que zero.");
  }

  const seenRoles = new Set<string>();
  let selectedCards = 0;

  for (const selection of setup.roles) {
    if (seenRoles.has(selection.role)) {
      errors.push("Cada personagem deve aparecer uma única vez na configuração.");
      break;
    }
    seenRoles.add(selection.role);

    if (!Number.isInteger(selection.quantity) || selection.quantity < 0) {
      errors.push("A quantidade de cada personagem deve ser um número inteiro igual ou maior que zero.");
      continue;
    }

    selectedCards += selection.quantity;
  }

  if (seenRoles.has("worshipper") && seenRoles.has("necromancer")) {
    const worshipperCount = setup.roles.find((entry) => entry.role === "worshipper")?.quantity ?? 0;
    const necromancerCount = setup.roles.find((entry) => entry.role === "necromancer")?.quantity ?? 0;
    if (worshipperCount > 0 && necromancerCount > 0) {
      errors.push("Adorador e Necromante não podem estar ativos juntos: o Necromante substitui o Adorador.");
    }
  }

  if (selectedCards !== setup.playerCount) {
    errors.push(`A soma dos personagens (${selectedCards}) deve ser igual ao número de jogadores (${setup.playerCount}).`);
  }

  if (new Set(setup.enabledItems).size !== setup.enabledItems.length) {
    errors.push("Um mesmo item não pode ser adicionado mais de uma vez à seleção.");
  }

  return { valid: errors.length === 0, errors };
}
