import type { GameItem } from "./game";
import type { RuntimePlayer } from "./gameplay";

export type ItemActionEffect =
  | { type: "death"; targetId: string; targetName: string; heroesWin: boolean }
  | { type: "handcuff"; targetId: string; targetName: string }
  | { type: "release"; targetId: string; targetName: string }
  | { type: "steal"; targetId: string; targetName: string; item: GameItem };

export interface ItemActionResult {
  players: RuntimePlayer[];
  effect: ItemActionEffect;
}

/**
 * Resolve the three items whose core effects are already defined.
 * This is a pure domain resolver: callers must persist the returned player
 * changes atomically and authorize the actor on the trusted write path.
 */
export function resolveItemAction(
  players: RuntimePlayer[],
  actorId: string,
  targetId: string,
): ItemActionResult {
  if (actorId === targetId) throw new Error("Você não pode usar um item em si mesmo.");
  const actor = players.find((player) => player.id === actorId);
  const target = players.find((player) => player.id === targetId);
  if (!actor || !target) throw new Error("Jogador não encontrado.");
  if (actor.status !== "alive" || actor.handcuffed) throw new Error("Seu personagem não pode usar itens.");
  if (actor.usedItemThisTurn) throw new Error("Você já utilizou um item neste turno.");
  if (!actor.item || !["scythe", "handcuffs", "key"].includes(actor.item)) {
    throw new Error("Você não possui um item com efeito automático disponível.");
  }
  if (target.status !== "alive") throw new Error("O alvo precisa estar vivo.");

  const item = actor.item;
  let effect: ItemActionEffect;
  const updated = players.map((player) => ({ ...player }));

  if (item === "scythe") {
    const victim = updated.find((player) => player.id === targetId)!;
    victim.status = "dead";
    victim.coins = 0;
    victim.item = null;
    victim.handcuffed = false;
    effect = { type: "death", targetId, targetName: target.name, heroesWin: target.role === "devil" };
  } else if (item === "handcuffs") {
    if (target.handcuffed) throw new Error("Esse personagem já está algemado.");
    updated.find((player) => player.id === targetId)!.handcuffed = true;
    effect = { type: "handcuff", targetId, targetName: target.name };
  } else {
    if (target.handcuffed) {
      if (actor.item !== "key") throw new Error("Chave inválida.");
      if (actor.item && actor.item !== "key") throw new Error("A Chave não está disponível.");
      const recipient = updated.find((player) => player.id === actorId)!;
      const prisoner = updated.find((player) => player.id === targetId)!;
      if (recipient.item !== "key") throw new Error("A Chave não está mais disponível.");
      recipient.item = "handcuffs";
      recipient.usedItemThisTurn = true;
      prisoner.item = null;
      prisoner.handcuffed = false;
      effect = { type: "release", targetId, targetName: target.name };
    } else {
      if (!target.item) throw new Error("O alvo não possui item para roubar.");
      if (actor.item !== "key") throw new Error("Chave inválida.");
      const recipient = updated.find((player) => player.id === actorId)!;
      const victim = updated.find((player) => player.id === targetId)!;
      const stolenItem = victim.item!;
      recipient.item = stolenItem;
      recipient.usedItemThisTurn = true;
      victim.item = null;
      effect = { type: "steal", targetId, targetName: target.name, item: stolenItem };
    }
  }

  const updatedActor = updated.find((player) => player.id === actorId)!;
  if (item !== "key") {
    updatedActor.item = null;
    updatedActor.usedItemThisTurn = true;
  } else if (item === "key") {
    // A chave é consumida em qualquer uso bem-sucedido.
    if (effect.type !== "release" && effect.type !== "steal") throw new Error("Ação de Chave inválida.");
  }

  return { players: updated, effect };
}
