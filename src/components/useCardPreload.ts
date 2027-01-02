import { useEffect } from "react";
import { CARD_BACK, PLAYABLE_ROLES, cardImage } from "../domain/deck";

/** Baixa as artes dos personagens antes de a carta ser virada, para ela abrir na hora. */
export function useCardPreload() {
  useEffect(() => {
    for (const source of [CARD_BACK, ...PLAYABLE_ROLES.map((role) => cardImage(role))]) {
      if (source) new Image().src = source;
    }
    // O dado 3D também chega antes da primeira rolagem.
    import("./dice3d").catch(() => {});
  }, []);
}
