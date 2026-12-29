/** Escolha de jogador com botões grandes, no lugar da lista suspensa. */
export default function TargetPicker({ label, players, value, onChange }: {
  label: string; players: { id: string; name: string }[]; value: string; onChange: (id: string) => void;
}) {
  return (
    <fieldset className="targets">
      <legend>{label}</legend>
      {players.map((player) => (
        <button key={player.id} type="button" className="target" aria-pressed={value === player.id} onClick={() => onChange(player.id)}>
          {player.name}
        </button>
      ))}
    </fieldset>
  );
}
