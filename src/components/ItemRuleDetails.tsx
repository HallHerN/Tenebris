import type { GameItem } from "../domain/game";
import { ITEM_RULES } from "../domain/itemRules";

export default function ItemRuleDetails({ item }: { item: GameItem }) {
  const rule = ITEM_RULES[item];
  return (
    <div className="item-rule-details">
      <p>{rule.summary}</p>
      {rule.status === "pending" && (
        <p className="setup-hint">Regra pendente: {rule.pending} A utilização automática permanece bloqueada.</p>
      )}
      {rule.status === "defined" && (
        <p className="setup-hint">Regra descrita. A execução automática desta ação ainda está em desenvolvimento.</p>
      )}
    </div>
  );
}
