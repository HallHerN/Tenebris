import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { ITEM_LABELS, ROLE_LABELS, type GameItem, type GameMode, type GamePhase } from "../domain/game";
import { dealRoles, type PlayableRole, type RoleCounts } from "../domain/deck";
import Setup from "./Setup";
import MyCard from "./MyCard";
import ActionEffect from "./ActionEffect";
import ItemCard from "./ItemCard";
import History from "./History";
import { useGameFeedback } from "./useGameFeedback";
import { setSoundEnabled, soundEnabled } from "../services/feedback";
import Countdown, { DEFAULT_MINUTES } from "./Countdown";
import NightTurn from "./NightTurn";
import TargetPicker from "./TargetPicker";
import UseItem from "./UseItem";
import { pileFrom, type Pile } from "../domain/itemCards";
import { readSetup, saveSetup, type LastSetup } from "../services/lastSetup";
import { RELEASE_COST, USABLE_ITEMS, type UseKind } from "../domain/items";
import WinnerBanner from "./WinnerBanner";
import { DISCUSSION_SKIPPED } from "../domain/voting";
import { useScreenAwake } from "../services/wakeLock";
import { useKeepMasterAwake } from "../services/aiMaster";
import NightMaster from "./NightMaster";
import { isVillain, sitsOutNight } from "../domain/night";
import {
  applySwap, applyUse, callPlayers, submitUse, watchMyUse, watchPile, watchUses, resolveDawn, skipTurn, submitSkip, submitTurn, watchSkips, watchEvilTeam, watchInventory, watchTurns,
  type Inventory, type Skip, type TeamMember, type Turn,
} from "../services/night";
import {
  castRoomVote, removePlayer, resolveRoomVote, rollRoomDice,
  roomErrorMessage, setGuidedProgress, setPhase, startGame, watchAllRoles, watchMyRole, watchPlayers,
  watchRoom, watchRoomVotes, requestAiStart, resetRoom, type RoomInfo, type RoomPlayer, type RoomVote,
} from "../services/rooms";

const PHASE_LABELS: Record<GamePhase, string> = {
  lobby: "Sala de espera", day: "Dia", judgment: "Julgamento",
  night: "Noite", finished: "Partida encerrada",
};
type GuidedNext = { phase: GamePhase; guidedStage: RoomInfo["guidedStage"]; label: string };
function getGuidedNext(room: RoomInfo): GuidedNext | undefined {
  if (room.phase === "day" && room.guidedStage === "day_dice") return { phase: "day", guidedStage: "shopping_discussion", label: room.round === 1 ? "Abrir compras" : "Abrir compras e discussão" };
  // Na 1ª rodada não há discussão nem votação: depois das compras vem a noite.
  if (room.phase === "day" && room.guidedStage === "shopping_discussion" && room.round === 1) return { phase: "night", guidedStage: null, label: "Anoitecer" };
  if (room.phase === "day" && room.guidedStage === "shopping_discussion") return { phase: "judgment", guidedStage: null, label: "Encerrar discussão e abrir votação" };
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
  const [inventory, setInventory] = useState<Record<string, Inventory>>({});
  const [turns, setTurns] = useState<Record<string, Turn>>({});
  const [team, setTeam] = useState<TeamMember[]>([]);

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

  // Itens e chamadas: cada jogador lê só o próprio; o Mestre guia lê todos.
  useEffect(() => {
    if (!room || !started) return;
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    const own = isAdmin && room.mode !== "ai" ? null : user.uid;
    const stopInventory = watchInventory(code, own, setInventory, fail);
    const stopTurns = watchTurns(code, own, setTurns, fail);
    return () => { stopInventory(); stopTurns(); };
  }, [code, started, isAdmin, room?.mode]);

  const villain = (!isAdmin || mode === "ai") && isVillain(roles[user.uid]);
  useScreenAwake(Boolean(room && room.phase !== "finished"));
  useKeepMasterAwake(Boolean(room && room.phase !== "finished" && (room.phase === "lobby" || mode === "ai")));
  useEffect(() => {
    if (!villain) return;
    return watchEvilTeam(code, setTeam, (reason) => setError(roomErrorMessage(reason)));
  }, [code, villain]);

  // Tema do site conforme a fase: dia (inclui o julgamento) ou noite.
  const theme = room?.phase === "night" ? "night" : room?.phase === "day" || room?.phase === "judgment" ? "day" : null;
  useEffect(() => {
    if (!theme) return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    document.documentElement.dataset.theme = theme;
    meta?.setAttribute("content", theme === "day" ? "#a9d6f0" : "#0c1433");
    return () => {
      delete document.documentElement.dataset.theme;
      if (previous) meta?.setAttribute("content", previous);
    };
  }, [theme]);

  const [skips, setSkips] = useState<Record<string, Skip>>({});
  useEffect(() => {
    if (!started) return;
    return watchSkips(code, setSkips, (reason) => setError(roomErrorMessage(reason)));
  }, [code, started]);

  // Quem pode pular: vivos e sem algema. "Todos pularam" encerra a etapa.
  const ableIds = (players ?? []).filter((player) => player.status === "alive" && !player.handcuffed);
  const stage: Skip["stage"] | null = !room || room.phase === "finished" ? null
    : (mode === "ai" ? room.automaticStage === "voting" : room.phase === "judgment") ? "voting"
    : (mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion") ? "discussion" : null;
  const hasSkipped = (uid: string) => skips[uid]?.round === room?.round && skips[uid]?.stage === stage;
  const skipCount = ableIds.filter((player) => hasSkipped(player.id)).length;
  const everyoneDone = stage !== null && ableIds.length > 0 && ableIds.every((player) => hasSkipped(player.id)
    || (stage === "voting" && ((player.coins ?? 0) < 1 || votes.some((vote) => vote.voterId === player.id))));
  // No modo guia, o aparelho do Mestre avança sozinho quando ninguém mais falta.
  const autoDone = useRef("");
  useEffect(() => {
    if (!room || !isAdmin || mode !== "guided" || !everyoneDone || !stage) return;
    const key = `${room.round}-${stage}`;
    if (autoDone.current === key) return;
    autoDone.current = key;
    run(() => (stage === "voting" ? resolveRoomVote(code)
      : room.round === 1 ? setGuidedProgress(code, "night", room.round, null)
      : setGuidedProgress(code, "judgment", room.round, null, DISCUSSION_SKIPPED)));
  }, [everyoneDone, stage, room?.round, isAdmin, mode]);

  const pendingSwap = isAdmin && mode === "guided" && room?.phase === "night"
    ? Object.entries(turns).find(([, turn]) => turn.round === room.round && turn.state === "sent" && turn.action === "swap")?.[0]
    : undefined;
  useEffect(() => { if (pendingSwap) run(() => applySwap(code, pendingSwap)); }, [pendingSwap]);

  // Modo guia: o aparelho do Mestre aplica os itens usados pelos jogadores.
  const [uses, setUses] = useState<Record<string, unknown>>({});
  useEffect(() => {
    if (!started || !isAdmin || mode !== "guided") return;
    return watchUses(code, setUses, (reason) => setError(roomErrorMessage(reason)));
  }, [code, started, isAdmin, mode]);
  const pendingUse = Object.keys(uses)[0];
  useEffect(() => { if (pendingUse) run(() => applyUse(code, pendingUse)); }, [pendingUse]);

  const [myUsePending, setMyUsePending] = useState(false);
  useEffect(() => {
    if (!started || (isAdmin && mode === "guided")) return;
    return watchMyUse(code, user.uid, setMyUsePending, (reason) => setError(roomErrorMessage(reason)));
  }, [code, started, isAdmin, mode]);

  const [pile, setPile] = useState<Pile>({});
  useEffect(() => {
    if (!started || !isAdmin || mode !== "guided") return;
    return watchPile(code, setPile, (reason) => setError(roomErrorMessage(reason)));
  }, [code, started, isAdmin, mode]);

  const [tab, setTab] = useState<"now" | "cards" | "village">("now");
  // Ponto na aba Cartas quando a sua carta ou o seu item mudam.
  const cardsKey = `${roles[user.uid] ?? ""}|${inventory[user.uid]?.item ?? ""}|${inventory[user.uid]?.item2 ?? ""}|${inventory[user.uid]?.bag ?? ""}`;
  const [seenCards, setSeenCards] = useState("|");
  useEffect(() => { if (tab === "cards") setSeenCards(cardsKey); }, [tab, cardsKey]);
  const myTurnOpen = turns[user.uid]?.state === "open" && turns[user.uid]?.round === room?.round;
  useEffect(() => { setTab("now"); setNotice(""); }, [room?.phase, myTurnOpen]);

  const talkingSince = room && room.round > 1 && (room.mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion")
    ? (typeof room.discussionStartedAt === "number" ? room.discussionStartedAt : room.discussionStartedAt?.toMillis?.())
    : undefined;
  useGameFeedback({
    phase: room?.phase, winner: room?.winner, myTurnOpen,
    discussionEndsAt: talkingSince ? talkingSince + (room?.discussionMinutes ?? DEFAULT_MINUTES) * 60_000 : null,
  });
  const [sound, setSound] = useState(soundEnabled);

  // O admin voltou a sala ao início: nada da partida anterior pode sobrar na tela.
  useEffect(() => {
    if (room?.phase !== "lobby") return;
    setRoles({}); setInventory({}); setTurns({}); setTeam([]); setVotes([]); setSkips({}); setUses({});
    setSelectedTarget(""); setActiveEffect(null); setSeenCards("|"); setTab("now");
    lastSeenAction.current = null; autoDone.current = "";
  }, [room?.phase]);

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

  function begin({ counts, mode: selectedMode, enabledItems, minutes, itemCounts = pileFrom(enabledItems) }: LastSetup) {
    if (!room || !players) return Promise.resolve();
    saveSetup(code, { counts, mode: selectedMode, enabledItems, minutes, itemCounts });
    if (selectedMode === "ai") {
      return requestAiStart(code, { id: user.uid, name: room.masterName }, players.some((player) => player.id === user.uid), counts, enabledItems, minutes, itemCounts);
    }
    const ids = players.filter((player) => player.id !== room.masterId).map((player) => player.id);
    return startGame(code, dealRoles(ids, counts), { id: user.uid }, enabledItems, Object.fromEntries(players.map((player) => [player.id, player.name])), minutes, itemCounts);
  }

  const restart = (again: boolean) => run(async () => {
    if (!room || !players) return;
    const setup = again ? readSetup(code) : null;
    // Confere antes de apagar: se o número de jogadores mudou, só volta à sala.
    const seats = players.filter((player) => player.id !== room.masterId).length + (setup?.mode === "ai" ? 1 : 0);
    const fits = setup && Object.values(setup.counts).reduce((sum, value) => sum + (value ?? 0), 0) === seats;
    await resetRoom(code, room.masterId, players.map((player) => player.id));
    if (!again) return;
    if (!setup || !fits) { setNotice("Não deu para repetir a configuração. Confira as cartas e inicie."); return; }
    if (setup.mode === "ai") {
      await requestAiStart(code, { id: user.uid, name: room.masterName }, false, setup.counts, setup.enabledItems, setup.minutes, setup.itemCounts ?? pileFrom(setup.enabledItems));
    } else {
      const ids = players.filter((player) => player.id !== room.masterId).map((player) => player.id);
      await startGame(code, dealRoles(ids, setup.counts), { id: user.uid }, setup.enabledItems, Object.fromEntries(players.map((player) => [player.id, player.name])), setup.minutes, setup.itemCounts ?? pileFrom(setup.enabledItems));
    }
  });

  const next = mode === "guided" ? getGuidedNext(room) : undefined;
  const currentRole = roles[user.uid];
  const me = players.find((player) => player.id === user.uid);
  const shoppingOpen = started && (mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion");
  const myBag = inventory[user.uid]?.bag === true;
  const myItems = [inventory[user.uid]?.item, inventory[user.uid]?.item2].filter((item): item is GameItem => Boolean(item));
  // Com os dois espaços cheios, é preciso escolher qual trocar.
  const bagFull = myBag && myItems.length === 2;
  const myTurn = turns[user.uid]?.round === room.round ? turns[user.uid] : undefined;
  const night = started && room.phase === "night";
  const guidedMaster = isAdmin && mode === "guided";
  // Só amanhece quando todos os vivos já fizeram a sua escolha.
  const nightPending = players.some((player) => player.status === "alive" && !sitsOutNight(player, roles[player.id], room.round)
    && !(turns[player.id]?.round === room.round && (turns[player.id].state === "done"
      || (turns[player.id].state === "sent" && turns[player.id].action !== "swap"))));
  const discussionStart = typeof room.discussionStartedAt === "number" ? room.discussionStartedAt : room.discussionStartedAt?.toMillis?.();
  const diceEligiblePlayers = players.filter((player) => player.status === "alive" && !player.handcuffed);
  const diceRolledCount = diceEligiblePlayers.filter((player) => player.diceRound === room.round).length;
  const allDiceRolled = diceEligiblePlayers.length > 0 && diceRolledCount === diceEligiblePlayers.length;
  const votingOpen = started && (mode === "ai" ? room.automaticStage === "voting" : room.phase === "judgment");
  const canVote = Boolean(me && me.status === "alive" && !me.handcuffed && (me.coins ?? 0) >= 1 && !votes.some((vote) => vote.voterId === user.uid));
  const targets = players.filter((player) => player.id !== user.uid && player.status === "alive");

  const hasCards = started && Boolean(currentRole);
  const view = !started ? "lobby" : tab === "cards" && !hasCards ? "now" : tab;
  const usableAs = (item: GameItem) => USABLE_ITEMS.includes(item) && !(me?.handcuffed && currentRole === "devil") && currentRole !== "skeleton"
    && !(item === "spirit_board" && room.round < 2) ? item as Exclude<UseKind, "release" | "transfer" | "king" | "buy"> : null;
  const useStage = shoppingOpen && me && me.status === "alive";
  const use = (kind: UseKind, targetId: string, amount?: number) => run(async () => {
    await submitUse(code, user.uid, room.round, kind, targetId, amount);
    if (kind !== "transfer" && kind !== "buy") setNotice("Pedido enviado.");
  });
  const icon = room.phase === "night" ? "☾" : started ? "☀" : "✦";

  return (
    <div className="game">
      <ActionEffect action={activeEffect} onComplete={completeActiveEffect} />
      {room.winner && <WinnerBanner winner={room.winner} />}

      <header className="phase-bar">
        <span className="phase-icon" aria-hidden="true">{icon}</span>
        <div>
          <h2>{PHASE_LABELS[room.phase]}</h2>
          <p>{room.round > 0 ? `Rodada ${room.round}` : `Sala ${code}`}{mode === "ai" && started && room.phase !== "finished" && `, ${STAGE_LABELS[room.automaticStage ?? "night_actions"].toLowerCase()}`}</p>
        </div>
        <button type="button" className="link-button sound-toggle" aria-pressed={sound} onClick={() => { setSoundEnabled(!sound); setSound(!sound); }}>{sound ? "Som ligado" : "Som desligado"}</button>
        {me && started && <p className="purse"><b>{me.coins ?? 0}</b> moedas</p>}
      </header>

      <div className="game-body">
      {room.announcement?.round === room.round && <p className="announcement" role="status">{room.announcement.text}</p>}
      {me?.status === "dead" && <p className="announcement">{shoppingOpen && me.speakingRound === room.round ? "O Tabuleiro chamou você: até a votação, responda só com sim, não ou frases curtas." : "Você está morto. Acompanhe em silêncio."}</p>}
      {me?.handcuffed && <p className="announcement">Você está algemado.</p>}
      {notice && <p className="feedback" role="status">{notice}</p>}
      {error && <p className="feedback" role="alert">{error}</p>}

      <div hidden={view !== "now" && view !== "lobby"}>
      {room.phase === "finished" && (
        <section className="game-action-section">
          <h3>Partida encerrada</h3>
          {isAdmin ? (
            <>
              <button type="button" className="primary-button wide-button" disabled={busy} onClick={() => restart(true)}>Jogar de novo</button>
              <button type="button" className="secondary-button wide-button" disabled={busy} onClick={() => restart(false)}>Voltar à sala de espera</button>
            </>
          ) : (
            <p>Aguarde o admin começar outra ou voltar à sala de espera.</p>
          )}
          <History code={code} />
          <button type="button" className="secondary-button wide-button" disabled={busy} onClick={() => onLeave()}>Sair da sala</button>
        </section>
      )}
      {view === "lobby" && (
        <div className="lobby-code">
          <p>Código da sala</p>
          <p className="room-code">{code}</p>
          <p className="setup-hint">Admin: {room.masterName}{isAdmin && " (você)"}</p>
        </div>
      )}
      {room.phase === "lobby" && room.startRequest && <p className="feedback" role="status">Chamando o Mestre IA... na primeira vez pode levar cerca de 1 minuto.</p>}
      {mode === "ai" && night && room.phase !== "finished" && myTurn?.state !== "open" && <p className="waiting">A vila dorme. Aguarde a sua vez.</p>}
      {mode === "ai" && night && myTurn?.state === "open" && myTurn.deadline && <Countdown startedAt={myTurn.deadline - 120_000} minutes={2} label="Sua vez" />}
      {mode === "ai" && (room.automaticStage === "day_dice" || room.automaticStage === "voting") && room.stageEndsAt && (
        <Countdown startedAt={room.stageEndsAt - 120_000} minutes={2} label={room.automaticStage === "voting" ? "Tempo de votação" : "Tempo para rolar o dado"} />
      )}

      {mode === "ai" && room.round === 1 && room.automaticStage === "shopping" && room.stageEndsAt && <Countdown startedAt={room.stageEndsAt - 120_000} minutes={2} label="Tempo de compras" />}

      {(mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion") && room.round > 1 && discussionStart && <Countdown startedAt={discussionStart} minutes={room.discussionMinutes ?? DEFAULT_MINUTES} />}

      {night && me && currentRole && me.status === "alive" && !sitsOutNight(me, currentRole, room.round) && myTurn?.state === "open" && (
        <NightTurn role={currentRole} me={user.uid} players={players} busy={busy} skipUsed={inventory[user.uid]?.skipUsed === true} reviveUsed={inventory[user.uid]?.reviveUsed === true} raiseUsed={inventory[user.uid]?.raiseUsed === true} blockUsed={inventory[user.uid]?.blockUsed === true} options={myTurn.options}
          onSubmit={(action, targetId) => run(() => submitTurn(code, user.uid, action, targetId))} />
      )}
      {night && myTurn && myTurn.state !== "open" && (currentRole === "worshipper" || currentRole === "necromancer") && <p className="setup-hint">Você acordou com o Diabo.</p>}
      {night && myTurn?.state === "sent" && <p className="setup-hint">Escolha enviada. Aguarde o Mestre.</p>}

      {night && guidedMaster && (
        <NightMaster players={players} roles={roles} turns={turns} round={room.round} busy={busy}
          onCall={(acting, companions) => run(() => callPlayers(code, room.round, roles, acting, companions, Object.keys(pile).length ? pile : pileFrom(room.enabledItems)))}
          onSkip={(uid) => run(() => skipTurn(code, uid, room.round))} />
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
          <p className="setup-hint">{room.round === 1 ? "1ª rodada: só compras, sem discussão." : "Compras e discussão acontecem ao mesmo tempo."} Cada compra custa 3 moedas e sorteia um item; você só carrega um por vez. Para dar moedas, use a aba Vila.</p>
          {room.enabledItems?.length ? (
            <>
            <button className="primary-button wide-button" type="button"
              disabled={busy || myUsePending || me.status !== "alive" || me.handcuffed || (me.coins ?? 0) < 3 || me.skeleton}
              onClick={() => use("buy", user.uid, 1)}>{bagFull ? "Trocar o 1º item" : myItems.length && !myBag ? "Trocar de item" : "Comprar item sorteado"} (3 moedas)</button>
              {bagFull && <button className="secondary-button wide-button" type="button"
              disabled={busy || myUsePending || me.status !== "alive" || me.handcuffed || (me.coins ?? 0) < 3 || me.skeleton}
              onClick={() => use("buy", user.uid, 2)}>Trocar o 2º item (3 moedas)</button>}
            </>
          ) : (
            <p className="setup-hint">Nenhum item foi habilitado para esta partida.</p>
          )}
          {myItems.length > 0 && (!myBag || bagFull) && <p className="setup-hint">Ao trocar, o item atual volta para a pilha e as moedas não são devolvidas.</p>}
          {me && me.status === "alive" && !me.handcuffed && (
            <button className="secondary-button wide-button" type="button" disabled={busy || hasSkipped(user.uid)}
              onClick={() => run(() => submitSkip(code, user.uid, room.round, stage!))}>
              {hasSkipped(user.uid) ? "Aguardando os outros" : room.round === 1 ? "Terminei minhas compras" : "Pular discussão"} ({skipCount} de {ableIds.length})
            </button>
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
              <TargetPicker label="Quem você quer eliminar?" players={targets} value={selectedTarget} onChange={setSelectedTarget} />
              <button className="primary-button wide-button" type="button" disabled={busy || !canVote || !selectedTarget || hasSkipped(user.uid)}
                onClick={() => run(() => castRoomVote(code, user.uid, selectedTarget))}>
                {votes.some((vote) => vote.voterId === user.uid) ? "Voto registrado" : "Confirmar voto (1 moeda)"}
              </button>
            </div>
          )}
          {me && me.status === "alive" && !me.handcuffed && (
            <button className="secondary-button wide-button" type="button" disabled={busy || hasSkipped(user.uid) || votes.some((vote) => vote.voterId === user.uid)}
              onClick={() => run(() => submitSkip(code, user.uid, room.round, stage!))}>
              {hasSkipped(user.uid) ? "Aguardando os outros" : "Pular votação"} ({skipCount} de {ableIds.length})
            </button>
          )}
          {guidedMaster && (
            <button className="secondary-button wide-button" type="button" disabled={busy}
              onClick={() => { if (window.confirm("Encerrar a votação agora?")) run(() => resolveRoomVote(code)); }}>
              Encerrar votação e apurar resultado
            </button>
          )}
          {me?.status === "dead" && <p className="setup-hint">Personagens mortos não podem votar.</p>}
          {me?.handcuffed && <p className="setup-hint">Você está algemado e não pode votar.</p>}
        </section>
      )}

      {guidedMaster && night && room.phase !== "finished" && (
        <button className="primary-button wide-button" type="button" disabled={busy || nightPending} onClick={() => run(() => resolveDawn(code))}>
          {nightPending ? "Amanhecer (falta gente jogar)" : "Amanhecer"}
        </button>
      )}
      {guidedMaster && next && (
        <button className="primary-button wide-button" type="button" disabled={busy || players.length === 0 || (room.guidedStage === "day_dice" && !allDiceRolled)}
          onClick={() => run(() => setGuidedProgress(code, next.phase, room.round, next.guidedStage ?? null))}>
          {next.label}
        </button>
      )}
      {guidedMaster && room.phase !== "lobby" && room.phase !== "finished" && (
        <button className="secondary-button wide-button" type="button" disabled={busy}
          onClick={() => { if (window.confirm("Encerrar a partida?")) run(() => setPhase(code, "finished", room.round)); }}>
          Encerrar partida
        </button>
      )}
      </div>

      <div hidden={view !== "cards"}>
        {inventory[user.uid]?.note && <p className="announcement">{inventory[user.uid].note}</p>}
        <div className="my-cards">
          {currentRole && (
            <MyCard role={currentRole} isDead={me?.status === "dead"} team={villain ? team.filter((member) => member.id !== user.uid) : []}>
              {currentRole === "king" && useStage && !me!.handcuffed && room.round > 1 && !inventory[user.uid]?.kingUsed && (
                <section className="game-action-section">
                  <p>Ao se revelar, todos saberão que você é o Rei e a votação abre na hora. Só uma vez.</p>
                  <button type="button" className="primary-button wide-button" disabled={busy}
                    onClick={() => { if (window.confirm("Revelar que você é o Rei e abrir a votação?")) use("king", user.uid); }}>Revelar que sou o Rei</button>
                </section>
              )}
            </MyCard>
          )}
          {started && myBag && <ItemCard item="bag" />}
          {started && myItems.map((item, index) => {
            const usable = usableAs(item);
            return (
              <ItemCard key={`${item}-${index}`} item={item}>
                {usable && useStage && inventory[user.uid]?.usedRound !== room.round && (
                  <UseItem item={usable} me={me!} players={players} busy={busy} onUse={(targetId) => use(usable, targetId)} />
                )}
                {usable && !useStage && <p className="setup-hint">Os itens são usados durante o dia.</p>}
                {usable && inventory[user.uid]?.usedRound === room.round && <p className="setup-hint">Você já usou um item nesta rodada.</p>}
              </ItemCard>
            );
          })}
        </div>
      </div>

      <div hidden={view !== "village" && view !== "lobby"}>
        <h3 className="list-title">Jogadores ({players.length})</h3>
        <ul className="villagers" aria-label="Jogadores">
          {players.map((player) => (
            <li key={player.id} className={player.status === "dead" ? "is-dead" : ""}>
              <strong>{player.name}{player.id === user.uid && " (você)"}</strong>
              {started && <span className="coins">{player.coins ?? 0} moedas</span>}
              <span className="details">
                {[player.status === "dead" ? "Morto" : "", player.skeleton ? "Esqueleto" : "", player.handcuffed ? "Algemado" : "",
                  isAdmin && mode !== "ai" && roles[player.id] ? ROLE_LABELS[roles[player.id]] : "",
                  shoppingOpen && player.status === "dead" && player.speakingRound === room.round ? "Pode falar: sim, não ou frases curtas" : "",
                  ...(isAdmin && mode !== "ai" ? [inventory[player.id]?.bag ? "Bolsa" : "", ...[inventory[player.id]?.item, inventory[player.id]?.item2].map((item) => item ? ITEM_LABELS[item] : "")] : [])].filter(Boolean).join(", ")}
              </span>
              {useStage && !me!.handcuffed && player.id !== user.uid && player.status === "alive" && (
                <button type="button" className="call-button" disabled={busy || myUsePending || (me!.coins ?? 0) < 1 || (player.coins ?? 0) >= 5}
                  onClick={() => use("transfer", player.id, 1)}>Dar 1 moeda</button>
              )}
              {useStage && player.handcuffed && (
                <button type="button" className="call-button" disabled={busy || (me!.coins ?? 0) < RELEASE_COST}
                  onClick={() => use("release", player.id)}>Libertar ({RELEASE_COST} moedas)</button>
              )}
              {isAdmin && room.phase === "lobby" && player.id !== room.masterId && (
                <button type="button" className="link-button" disabled={busy} onClick={() => run(() => removePlayer(code, player.id))}>Remover</button>
              )}
            </li>
          ))}
          {players.length === 0 && <li>Aguardando jogadores...</li>}
        </ul>
        {room.enabledItems?.length && started ? (
          <p className="setup-hint">
            {guidedMaster && Object.keys(pile).length
              ? `Na pilha: ${room.enabledItems.map((item) => `${ITEM_LABELS[item]} ${pile[item] ?? 0}`).join(", ")}`
              : `Itens na partida: ${room.enabledItems.map((item) => ITEM_LABELS[item]).join(", ")}`}
          </p>
        ) : null}
        {guidedMaster && started && room.phase !== "finished" && <History code={code} />}
        {started && <p className="setup-hint">Sala {code}. Mestre: {mode === "ai" ? "IA" : room.masterName}.</p>}
      <button className="secondary-button wide-button" type="button" disabled={busy}
        onClick={() => (isAdmin || room.phase !== "lobby" ? onLeave() : run(async () => { await removePlayer(code, user.uid); onLeave(); }))}>
        Sair da sala
      </button>
      </div>
      {isAdmin && room.phase === "lobby" && (
        <Setup playerCount={players.filter((player) => player.id !== room.masterId).length} busy={busy}
          initial={readSetup(code)}
          onStart={(counts: RoleCounts, selectedMode: GameMode, enabledItems: GameItem[], minutes: number, itemCounts: Pile) => run(() => begin({ counts, mode: selectedMode, enabledItems, minutes, itemCounts }))} />
      )}

      </div>

      {started && (
        <nav className="tabs" aria-label="Telas da partida">
          <button type="button" aria-current={view === "now"} onClick={() => setTab("now")}>Agora</button>
          {hasCards && (
            <button type="button" aria-current={view === "cards"} onClick={() => setTab("cards")}>
              Cartas{view !== "cards" && cardsKey !== seenCards && <span className="dot" aria-label="novidade" />}
            </button>
          )}
          <button type="button" aria-current={view === "village"} onClick={() => setTab("village")}>Vila</button>
        </nav>
      )}
    </div>
  );
}
