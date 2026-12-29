import { useState, type ReactNode } from "react";
import { ITEM_BACK, itemImage } from "../domain/itemCards";
import { ITEM_LABELS, type GameItem } from "../domain/game";
import ItemRuleDetails from "./ItemRuleDetails";

export default function ItemCard({ item, children }: { item: GameItem; children?: ReactNode }) {
  // Começa virada para ninguém ao lado ver sem querer.
  const [visible, setVisible] = useState(false);
  const image = itemImage(item);
  return (
    <div className="my-card my-item-card">
      <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Esconder meu item" : "Ver meu item"}>
        <img src={visible && image ? image : ITEM_BACK} alt={visible ? ITEM_LABELS[item] : "Item virado"} />
      </button>
      <p>{visible ? ITEM_LABELS[item] : "Toque na carta para ver seu item"}</p>
      {visible && children}
      {visible && <ItemRuleDetails item={item} />}
    </div>
  );
}
