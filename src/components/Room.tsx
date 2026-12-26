import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { ITEM_LABELS, ROLE_LABELS, type GameItem, type GameMode, type GamePhase } from "../domain/game";
import { dealRoles, type PlayableRole, type RoleCounts } from "../domain/deck";
import Setup from "./Setup";
import MyCard from "./MyCard";
import ActionEffect from "./ActionEffect";
import ItemRuleDetails from "./ItemRuleDetails";
import {
  castRoomVote, purchaseRoomItem, removePlayer, resolveRoomVote, returnRoomItem, rollRoomDice,
  roomErrorMessage, setGuidedProgress, setPhase, startGame, watchAllRoles, watchMyRole, watchPlayers,
  watchRoom, watchRoomVotes, type RoomInfo, type RoomPlayer, type RoomVote,
} from "../services/rooms";

const PHASE_LABELS: Record<GamePhase, string> = {
  lobby: "Sala de espera", day: "Dia", judgment: "Julgamento",
  night: "Noite", finished: "Partida encerrada",
};
type GuidedNext = { phase: GamePhase; guidedStage: RoomInfo["guidedStage"]; label: string; newRound?: boolean };
function getGuidedNext(room: RoomInfo): GuidedNext | undefined {
  if (room.phase === "day" && room.guidedStage === "day_dice") return { phase: "day", guidedStage: "shopping_discussion", label: "Abrir compras e discussão" };
  if (room.phase === "day" && room.guidedStage === "shopping_discussion") return { phase: "judgment", guidedStage: null, label: "Encerrar discussão e abrir votação" };
  if (room.phase === "judgment") return { phase: "night", guidedStage: null, label: "Anoitecer" };
  if (room.phase === "night") return { phase: "day", guidedStage: "day_dice", label: "Amanhecer (nova rodada)", newRound: true };
  return undefined;
}
const STAGE_LABELS: Record<string, string> = {
  night_actions: "Ações noturnas por jogador", day_dice: "Rolagem dos dados e moedas",
  shopping: "Período de compras", discussion: "Discussão", voting: "Votação", finished: "Partida encerrada",
};

export default function Room({ code, user, onLeave }: { code: string; user: User; onLeave: (message?: string) => void }) {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState<Record<string, PlayableRole>>({});
  const [votes, setVotes] = useState<RoomVote[]>([]);
  const [selectedTarget, setSelectedTarget] = useState("");
  const [activeEffect, setActiveEffect] = useState<NonNullable<RoomInfo["lastAction"]> | null>(null);
  const lastSeenAction = useRef<string | null>(null);

  useEffect(() => {
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    const stopRoom = watchRoom(code, (data) => (data ? setRoom(data) : onLeave("Esta sala não existe mais.")), fail);
    const stopPlayers = watchPlayers(code, setPlayers, fail);
    return () => { stopRoom(); stopPlayers(); };
  }, [code]);

  useEffect(() => {
    const action = room?.lastAction;
    if (!action) return;
    if (lastSeenAction.current === null) { lastSeenAction.current = action.actionId; return; }
    if (lastSeenAction.current !== action.actionId) {
      lastSeenAction.current = action.actionId;
      setActiveEffect(action);
    }
  }, [room?.lastAction?.actionId]);

  const isAdmin = room?.masterId === user.uid;
  const mode: GameMode = room?.mode ?? "guided";
  const removed = Boolean(room && players && !isAdmin && !players.some((player) => player.id === user.uid));

  useEffect(() => { if (removed) onLeave("Você não está mais nesta sala."); }, [removed]);

  const started = Boolean(room && room.phase !== "lobby");
  useEffect(() => {
    if (!room || !started) return;
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    if (isAdmin && room.mode !== "ai") return watchAllRoles(code, setRoles, fail);
    return watchMyRole(code, user.uid, (role) => setRoles(role ? { [user.uid]: role } : {}), fail);
  }, [code, started, isAdmin, room?.mode]);

  useEffect(() => {
    if (!room || !started) return;
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    return watchRoomVotes(code, setVotes, fail);
  }, [code, started]);

  const completeActiveEffect = useCallback(() => setActiveEffect(null), []);

  async function run(action: () => Promise<void>) {
    setError(""); setNotice(""); setBusy(true);
    try { await action(); }
    catch (reason) { setError(roomErrorMessage(reason)); }
    finally { setBusy(false); }
  }

  if (!room || !players) return (
    <div className="access-panel">
      <p role="status">{error || "Carregando a sala..."}</p>
      <button className="secondary-button wide-button" type="button" onClick={() => onLeave()}>Voltar</button>
    </div>
  );

  const next = mode === "guided" ? getGuidedNext(room) : undefined;
  const currentRole = roles[user.uid];
  const me = players.find((player) => player.id === user.uid);
  const shoppingOpen = started && (mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion");
  const diceEligiblePlayers = players.filter((player) => player.status === "alive" && !player.handcuffed);
  const diceRolledCount = diceEligiblePlayers.filter((player) => player.diceRound === room.round).length;
  const allDiceRolled = diceEligiblePlayers.length > 0 && diceRolledCount === diceEligiblePlayers.length;
  const votingOpen = started && (mode === "ai" ? room.automaticStage === "voting" : room.phase === "judgment");
  const canVote = Boolean(me && me.status === "alive" && !me.handcuffed && (me.coins ?? 0) >= 1 && !votes.some((vote) => vote.voterId === user.uid));
  const targets = players.filter((player) => player.id !== user.uid && player.status === "alive");

  return (
    <div className="access-panel">
      <ActionEffect action={activeEffect} onComplete={completeActiveEffect} />
      <h2>SALA</h2>
      <p className="room-code">{code}</p>
      <p>{PHASE_LABELS[room.phase]}{room.round > 0 && ` · Rodada ${room.round}`}</p>
      <p>Modo: {mode === "ai" ? "Mestre IA" : "Mestre Guia"}</p>
      {room.enabledItems?.length ? <p className="setup-hint">Itens ativos: {room.enabledItems.map((item) => ITEM_LABELS[item]).join(", ")}</p> : null}
      {mode === "guided" && started && room.phase === "day" && room.guidedStage && (
        <p className="setup-hint">Etapa da rodada: {room.guidedStage === "day_dice" ? "Rolagem do D4" : "Compras e discussão"}.</p>
      )}
      {mode === "ai" && started && room.phase !== "finished" && (
        <p className="setup-hint">Etapa automática: {STAGE_LABELS[room.automaticStage ?? "night_actions"]}</p>
      )}
      <p>Admin: {room.masterName}{isAdmin && " (você)"}</p>

      {currentRole && <MyCard role={currentRole} isDead={me?.status === "dead"} />}

      <ul className="player-list" aria-label="Jogadores">
        {players.map((player) => (
          <li key={player.id}>
            <span>{player.name}{player.id === user.uid && " (você)"}{player.status === "dead" ? " · Morto" : ""}{player.handcuffed ? " · Algemado" : ""}</span>
            <span className="role-tag">{player.coins ?? 0} moedas</span>
            {player.item && <span className="role-tag">{ITEM_LABELS[player.item as GameItem] ?? "Item"}</span>}
            {isAdmin && mode !== "ai" && roles[player.id] && <span className="role-tag">{ROLE_LABELS[roles[player.id]]}</span>}
            {isAdmin && room.phase === "lobby" && player.id !== room.masterId && (
              <button type="button" className="link-button" disabled={busy} onClick={() => run(() => removePlayer(code, player.id))}>Remover</button>
            )}
          </li>
        ))}
        {players.length === 0 && <li>Aguardando jogadores...</li>}
      </ul>

      {isAdmin && room.phase === "lobby" && (
        <Setup playerCount={players.filter((player) => player.id !== room.masterId).length} busy={busy}
          onStart={(counts: RoleCounts, selectedMode: GameMode, enabledItems: GameItem[]) => run(() => {
            const ids = players.filter((player) => player.id !== room.masterId).map((player) => player.id);
            if (selectedMode === "ai") ids.push(user.uid);
            return startGame(code, dealRoles(ids, counts), selectedMode, {
              id: user.uid, name: room.masterName,
            }, enabledItems);
          })} />
      )}

      {started && me && (mode === "ai" ? room.automaticStage === "day_dice" : room.phase === "day" && room.guidedStage === "day_dice") && (
        <section className="game-action-section">
          <h3>Rolagem do D4</h3>
          <p className="setup-hint">Role uma vez por rodada. O resultado é convertido em moedas, com limite de 5 moedas no total.</p>
          <p className="vote-count">{diceRolledCount} de {diceEligiblePlayers.length} jogadores aptos já rolaram.</p>
          {me.diceRound === room.round ? (
            <p className="vote-count">Você tirou {me.diceRoll} e recebeu as moedas correspondentes.</p>
          ) : (
            <button className="primary-button wide-button" type="button"
              disabled={busy || me.status !== "alive" || me.handcuffed}
              onClick={() => run(async () => {
                const result = await rollRoomDice(code, user.uid);
                setNotice(`Você tirou ${result} no D4.`);
              })}>
              Rolar D4
            </button>
          )}
          {me.handcuffed && <p className="setup-hint">Você está algemado e não pode rolar o dado.</p>}
        </section>
      )}

      {shoppingOpen && me && (
        <section className="game-action-section">
          <h3>Loja da partida</h3>
          <p className="setup-hint">Compras e discussão acontecem ao mesmo tempo. Cada item custa 3 moedas; você pode comprar durante a conversa, mas carregar apenas um item.</p>
          {me.item ? (
            <div className="current-item">
              <span>Seu item: <strong>{ITEM_LABELS[me.item as GameItem] ?? me.item}</strong></span>
              <ItemRuleDetails item={me.item as GameItem} />
              <button className="secondary-button wide-button" type="button" disabled={busy || me.status !== "alive" || me.handcuffed}
                onClick={() => run(() => returnRoomItem(code, user.uid))}>Devolver item (+3 moedas)</button>
            </div>
          ) : (
            <div className="shop-grid">
              {(room.enabledItems ?? []).map((item) => (
                <button className="shop-item" type="button" key={item}
                  disabled={busy || me.status !== "alive" || me.handcuffed || (me.coins ?? 0) < 3}
                  onClick={() => run(() => purchaseRoomItem(code, user.uid, item))}>
                  <strong>{ITEM_LABELS[item]}</strong><span>3 moedas</span>
                </button>
              ))}
              {!room.enabledItems?.length && <p className="setup-hint">Nenhum item foi habilitado para esta partida.</p>}
            </div>
          )}
        </section>
      )}

      {votingOpen && (
        <section className="game-action-section">
          <h3>Votação</h3>
          <p className="setup-hint">Cada voto custa 1 moeda. São necessários pelo menos 3 votos válidos; empate não elimina ninguém.</p>
          <p className="vote-count">{votes.length} voto(s) registrado(s)</p>
          {me?.status === "alive" && !me.handcuffed && (
            <div className="vote-controls">
              <label htmlFor="vote-target">Escolha quem deseja eliminar</label>
              <select id="vote-target" value={selectedTarget} onChange={(event) => setSelectedTarget(event.target.value)}>
                <option value="">Selecione um jogador</option>
                {targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
              </select>
              <button className="primary-button wide-button" type="button" disabled={busy || !canVote || !selectedTarget}
                onClick={() => run(() => castRoomVote(code, user.uid, selectedTarget))}>
                {votes.some((vote) => vote.voterId === user.uid) ? "Voto registrado" : "Confirmar voto (1 moeda)"}
              </button>
            </div>
          )}
          {isAdmin && (
            <button className="secondary-button wide-button" type="button" disabled={busy || votes.length < 3}
              onClick={() => run(async () => {
                const result = await resolveRoomVote(code);
                setNotice(result.heroesWin ? "O Diabo foi eliminado. Vitória dos heróis!" :
                  result.tied ? "A votação terminou empatada. Ninguém foi eliminado." :
                  `${result.eliminatedName} foi eliminado.`);
              })}>
              Encerrar votação e apurar resultado
            </button>
          )}
          {me?.status === "dead" && <p className="setup-hint">Personagens mortos não podem votar.</p>}
          {me?.handcuffed && <p className="setup-hint">Você está algemado e não pode votar.</p>}
        </section>
      )}

      {isAdmin && next && (
        <button className="primary-button wide-button" type="button" disabled={busy || players.length === 0 || (mode === "guided" && room.phase === "day" && room.guidedStage === "day_dice" && !allDiceRolled)}
          onClick={() => run(() => setGuidedProgress(code, next.phase, room.round + (next.newRound ? 1 : 0), next.guidedStage ?? null))}>
          {next.label}
        </button>
      )}
      {isAdmin && mode === "ai" && started && room.phase !== "finished" && (
        <p className="setup-hint">A sequência do Mestre IA está configurada, mas o controlador automático e as ações noturnas ainda precisam de backend.</p>
      )}
      {isAdmin && room.phase !== "lobby" && room.phase !== "finished" && (
        <button className="secondary-button wide-button" type="button" disabled={busy}
          onClick={() => { if (window.confirm("Encerrar a partida?")) run(() => setPhase(code, "finished", room.round)); }}>
          Encerrar partida
        </button>
      )}
      <button className="secondary-button wide-button" type="button" disabled={busy}
        onClick={() => (isAdmin || room.phase !== "lobby" ? onLeave() : run(async () => { await removePlayer(code, user.uid); onLeave(); }))}>
        Sair da sala
      </button>
      {notice && <p className="feedback" role="status">{notice}</p>}
      {error && <p className="feedback" role="alert">{error}</p>}
    </div>
  );
}
