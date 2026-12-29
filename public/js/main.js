/**
 * COUP: SOVEREIGN COURT — Application Orchestrator & State Store
 * Coordinates NetworkClient, LobbyView, TableView, Modals, Pass-and-Play Curtain, FX & Sound.
 * Pure ES Module (zero external dependencies)
 */

import { ACTION_CATALOG } from "./cardRenderer.js";
import {
  authClient,
  closeAccountModal,
  openAuthModal,
  openLeaderboardModal,
  openProfileModal,
} from "./accounts.js";
import { fxEngine } from "./animations.js";
import { LobbyView } from "./lobby.js";
import {
  clearModalRoot,
  clearPrivacyCurtain,
  renderJoinRoomModal,
  renderPrivacyCurtain,
  syncGameModals,
} from "./modals.js";
import { NetworkClient } from "./network.js";
import {
  closeRulesModal,
  openRulesModal,
  updateRulesModalCounts,
} from "./rulesGuide.js";
import { soundFX } from "./sound.js";
import { TableView } from "./table.js";

const NAME_STORAGE_KEY = "coup_player_name";

function loadSavedPlayerName() {
  try {
    return (localStorage.getItem(NAME_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

function savePlayerName(name) {
  const clean = String(name || "").trim();
  if (!clean) return;
  try {
    localStorage.setItem(NAME_STORAGE_KEY, clean);
  } catch {
    // Ignore restricted storage contexts
  }
}

function getActionLabel(actionType) {
  return ACTION_CATALOG[actionType]?.label || String(actionType || "Action");
}

function findPlayer(state, playerId) {
  if (!state || !playerId) return null;
  return state.players.find((p) => p.id === playerId) || null;
}

/**
 * Computes which human player (if any) must act or respond right now in Pass & Play mode,
 * mirroring server `getPendingResponderIds` exactly.
 *
 * @param {object} state - PublicGameState
 * @returns {{ playerId: string | null, reason: string }}
 */
function findNextPassAndPlayHuman(state) {
  if (!state || state.phase === "LOBBY" || state.phase === "GAME_OVER") {
    return { playerId: null, reason: "" };
  }

  const isAliveHuman = (id) => {
    const p = findPlayer(state, id);
    return Boolean(p && p.kind === "human" && !p.eliminated);
  };

  switch (state.phase) {
    case "DRAFT_2P": {
      const waiting = state.draft2p?.waitingForPlayerIds || [];
      const nextId = waiting.find((id) => isAliveHuman(id)) || null;
      return {
        playerId: nextId,
        reason: "Secretly draft 1 starting influence from the 5 Court roles.",
      };
    }

    case "AWAITING_ACTION": {
      if (isAliveHuman(state.currentTurnPlayerId)) {
        const actor = findPlayer(state, state.currentTurnPlayerId);
        const mustCoup = actor && actor.coins >= 10;
        return {
          playerId: state.currentTurnPlayerId,
          reason: mustCoup
            ? "Your Turn — You hold 10+ coins and must launch a Coup!"
            : "Your Turn to Declare an Action.",
        };
      }
      return { playerId: null, reason: "" };
    }

    case "CHOOSING_INFLUENCE_LOSS": {
      const victimId = state.pendingLoss?.playerId || null;
      if (victimId && isAliveHuman(victimId)) {
        return {
          playerId: victimId,
          reason: "Choose which Influence card to exile permanently.",
        };
      }
      return { playerId: null, reason: "" };
    }

    case "CHOOSING_EXCHANGE": {
      const exId = state.pendingExchange?.playerId || null;
      if (exId && isAliveHuman(exId)) {
        return {
          playerId: exId,
          reason: "Ambassador Exchange — Secretly select which cards to keep.",
        };
      }
      return { playerId: null, reason: "" };
    }

    case "AWAITING_ACTION_RESPONSE": {
      const pa = state.pendingAction;
      if (!pa) return { playerId: null, reason: "" };
      const next = state.players.find(
        (p) =>
          !p.eliminated &&
          p.kind === "human" &&
          p.id !== pa.actorId &&
          !pa.passedPlayerIds.includes(p.id),
      );
      if (!next) return { playerId: null, reason: "" };
      const actorName = findPlayer(state, pa.actorId)?.name || "A rival";
      const actLabel = getActionLabel(pa.type);
      const roleNote = pa.claimedRole ? ` (claiming ${pa.claimedRole})` : "";
      const targetNote =
        pa.targetId === next.id ? " targeting YOU" : "";
      return {
        playerId: next.id,
        reason: `Respond to ${actorName}'s ${actLabel}${roleNote}${targetNote}.`,
      };
    }

    case "AWAITING_BLOCK": {
      const pa = state.pendingAction;
      if (!pa) return { playerId: null, reason: "" };
      let eligible = [];
      if (pa.type === "foreign_aid") {
        eligible = state.players.filter(
          (p) =>
            !p.eliminated &&
            p.kind === "human" &&
            p.id !== pa.actorId &&
            !pa.passedPlayerIds.includes(p.id),
        );
      } else if (pa.targetId) {
        const target = findPlayer(state, pa.targetId);
        if (
          target &&
          !target.eliminated &&
          target.kind === "human" &&
          !pa.passedPlayerIds.includes(target.id)
        ) {
          eligible = [target];
        }
      }
      const next = eligible[0] || null;
      if (!next) return { playerId: null, reason: "" };
      const actorName = findPlayer(state, pa.actorId)?.name || "A rival";
      const actLabel = getActionLabel(pa.type);
      return {
        playerId: next.id,
        reason: `Block ${actorName}'s ${actLabel} or Allow it to proceed.`,
      };
    }

    case "AWAITING_BLOCK_CHALLENGE": {
      const pa = state.pendingAction;
      if (!pa || !pa.blockerId) return { playerId: null, reason: "" };
      const next = state.players.find(
        (p) =>
          !p.eliminated &&
          p.kind === "human" &&
          p.id !== pa.blockerId &&
          !pa.blockPassedPlayerIds.includes(p.id),
      );
      if (!next) return { playerId: null, reason: "" };
      const blockerName = findPlayer(state, pa.blockerId)?.name || "A rival";
      return {
        playerId: next.id,
        reason: `Challenge ${blockerName}'s ${pa.blockRole || "Counter-Action"} block or Allow it.`,
      };
    }

    default:
      return { playerId: null, reason: "" };
  }
}

/* ==========================================================================
   Toast Notification Manager
   ========================================================================== */

function createToastManager(toastStackEl) {
  /**
   * @param {string} message
   * @param {"info" | "success" | "error"} [variant="info"]
   * @param {number} [durationMs=3400]
   */
  return function showToast(message, variant = "info", durationMs = 3400) {
    if (!toastStackEl || !message) return;

    const toast = document.createElement("div");
    toast.className = "toast anim-toast-in";
    if (variant === "error") toast.classList.add("toast--error");
    if (variant === "success") toast.classList.add("toast--success");
    toast.textContent = message;

    toastStackEl.appendChild(toast);

    while (toastStackEl.childElementCount > 4) {
      toastStackEl.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      toast.classList.remove("anim-toast-in");
      toast.classList.add("anim-toast-out");
      window.setTimeout(() => toast.remove(), 240);
    }, durationMs);
  };
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea fallback
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ==========================================================================
   Main Application Bootstrap
   ========================================================================== */

function boot() {
  const appRoot = document.getElementById("app-root");
  const modalRoot = document.getElementById("modal-root");
  const curtainRoot = document.getElementById("curtain-root");
  const fxLayer = document.getElementById("fx-layer");
  const toastStack = document.getElementById("toast-stack");

  if (!appRoot || !modalRoot || !curtainRoot) {
    console.error("[Coup] Missing root mount containers in index.html.");
    return;
  }

  fxEngine.init(fxLayer);
  const showToast = createToastManager(toastStack);

  // Unlock Web Audio cleanly on first pointer interaction
  document.addEventListener("pointerdown", () => soundFX.unlock(), {
    passive: true,
    once: true,
  });

  // Parse optional ?room=XXXX invite query param
  const urlParams = new URLSearchParams(window.location.search);
  let pendingUrlRoomCode = (urlParams.get("room") || "").trim().toUpperCase() || null;
  const isGuestTab = urlParams.get("guest") === "1";

  let savedName = loadSavedPlayerName();
  const initialHelloName = isGuestTab ? "Challenger" : savedName || "Sovereign";

  // Reactive client state store
  let connectionStatus = "connecting";
  let currentRoom = null;
  let currentGameState = null;
  let activeScreen = null; // "lobby" | "table"
  let bootstrapTimer = null;
  let lastMatchId = null;
  let victoryMinimized = false;

  // Player account & career progression state
  let currentAccount = null;
  let registeredAccounts = [];
  let latestMatchProgress = null;

  // Pass-and-Play privacy state
  let pnpUnlockedPlayerId = null;
  let pnpFocusRequestInFlight = null;

  const network = new NetworkClient({
    playerName: initialHelloName,
    autoConnect: false,
  });

  /* --- Account & Career Dossier Handlers --- */

  async function refreshRegisteredAccounts() {
    try {
      const list = await authClient.fetchAccountsSummary();
      registeredAccounts = Array.isArray(list) ? list : [];
      if (activeScreen === "lobby") {
        lobbyView.render(currentRoom, connectionStatus, {
          currentAccount,
          registeredAccounts,
        });
      }
    } catch {
      // Silently ignore background account directory errors
    }
  }

  async function handleLogout() {
    await authClient.logout();
    currentAccount = null;
    network.authSession(null);
    showToast("Signed out of Court Account.", "info");
    void refreshRegisteredAccounts();
    renderAll();
  }

  function handleProfileUpdated(profile) {
    if (!profile) return;
    currentAccount = profile;
    if (profile.displayName) {
      savedName = profile.displayName;
      savePlayerName(savedName);
      network.setPlayerName(savedName);
    }
    void refreshRegisteredAccounts();
    renderAll();
  }

  function handleOpenLeaderboard() {
    openLeaderboardModal({
      currentAccountId: currentAccount?.id ?? null,
      onInspectProfile: (profile) => {
        openProfileModal({
          profile,
          isOwnProfile: Boolean(currentAccount?.id && currentAccount.id === profile.id),
          onLogout: handleLogout,
          onProfileUpdated: handleProfileUpdated,
          onBack: handleOpenLeaderboard,
        });
      },
    });
  }

  function handleOpenAuth(initialTab = "login") {
    openAuthModal({
      initialTab,
      onAuthSuccess: (profile, token) => {
        currentAccount = profile;
        if (profile?.displayName) {
          savedName = profile.displayName;
          savePlayerName(savedName);
          network.setPlayerName(savedName);
        }
        network.authSession(token ?? authClient.getToken());
        showToast(`Welcome to the Court, ${profile.displayName}!`, "success");
        void refreshRegisteredAccounts();
        renderAll();
      },
    });
  }

  async function handleOpenOwnProfile() {
    let profile = currentAccount;
    try {
      const fresh = await authClient.fetchMe();
      if (fresh) {
        currentAccount = fresh;
        profile = fresh;
        if (fresh.displayName) {
          savedName = fresh.displayName;
          savePlayerName(savedName);
          network.setPlayerName(savedName);
        }
        renderAll();
      }
    } catch {
      // Fall back to cached currentAccount if offline
    }

    if (!profile) {
      handleOpenAuth("login");
      return;
    }

    openProfileModal({
      profile,
      isOwnProfile: true,
      onLogout: handleLogout,
      onProfileUpdated: handleProfileUpdated,
      onOpenLeaderboard: handleOpenLeaderboard,
    });
  }

  async function handleInspectAccount(usernameOrId) {
    if (!usernameOrId) return;
    try {
      const profile = await authClient.fetchPlayerProfile(usernameOrId);
      openProfileModal({
        profile,
        isOwnProfile: Boolean(currentAccount?.id && currentAccount.id === profile.id),
        onLogout: handleLogout,
        onProfileUpdated: handleProfileUpdated,
        onOpenLeaderboard: handleOpenLeaderboard,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not load player dossier.",
        "error",
      );
    }
  }

  /* --- Helper Actions --- */

  const copyInviteLink = async (roomCode) => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;
    const ok = await copyTextToClipboard(url);
    if (ok) {
      showToast(`Invite link copied for Room ${roomCode}!`, "success");
    } else {
      showToast(`Share Room Code: ${roomCode}`, "info");
    }
  };

  const openJoinModal = () => {
    renderJoinRoomModal(
      modalRoot,
      { defaultName: isGuestTab ? "Challenger" : savedName || "Challenger" },
      (code, name) => {
        if (!isGuestTab) {
          savedName = name;
          savePlayerName(name);
        }
        network.joinRoom(code, name);
      },
      () => {},
    );
  };

  const sendCommandForViewer = (partialCommand) => {
    const playerId = currentGameState?.viewerPlayerId;
    if (!playerId) return;
    network.sendCommand({ ...partialCommand, playerId });
  };

  /* --- Instantiate Lobby & Table Views --- */

  const lobbyView = new LobbyView({
    getSavedName: () => (isGuestTab ? "Challenger" : savedName || "Sovereign"),
    onSavePlayerName: (name) => {
      if (!isGuestTab) {
        savedName = name;
        savePlayerName(name);
      }
      network.setPlayerName(name);
    },
    onUpdateConfig: (patch) => network.updateConfig(patch),
    onUpdateSeat: (seatIndex, patch) => network.updateSeat(seatIndex, patch),
    onClaimSeat: (seatIndex, name) => network.claimSeat(seatIndex, name),
    onStartGame: () => network.startGame(),
    onCopyInviteLink: copyInviteLink,
    onOpenJoinModal: openJoinModal,
    onJoinRoom: (code, name) => network.joinRoom(code, name),
    onCreateFreshRoom: () => {
      network.leaveRoom();
      currentRoom = null;
      currentGameState = null;
      network.createRoom(isGuestTab ? "Sovereign" : savedName || "Sovereign");
    },
    onOpenAuth: handleOpenAuth,
    onOpenProfile: handleOpenOwnProfile,
    onOpenLeaderboard: handleOpenLeaderboard,
    onInspectAccount: handleInspectAccount,
    onLinkSeatAccount: (seatIndex, accountId) =>
      network.linkSeatAccount(seatIndex, accountId),
  });

  const tableView = new TableView({
    onCopyInviteLink: copyInviteLink,
    onSpectatorControl: (patch) => network.spectatorControl(patch),
    onSendChat: (text, isEmote) => network.sendChat(text, isEmote),
    onOpenAuth: handleOpenAuth,
    onOpenProfile: handleOpenOwnProfile,
    onOpenLeaderboard: handleOpenLeaderboard,
    onDeclareAction: (action, targetId) => {
      const cmd = { type: "declare_action", action };
      if (targetId) cmd.targetId = targetId;
      sendCommandForViewer(cmd);
    },
    onChallenge: () => sendCommandForViewer({ type: "challenge" }),
    onBlock: (role) => sendCommandForViewer({ type: "block", role }),
    onPass: () => sendCommandForViewer({ type: "pass" }),
    onReopenVictoryModal: () => {
      victoryMinimized = false;
      renderAll();
    },
    onExitToLobby: () => {
      if (!currentRoom) return;
      const isHost = currentRoom.hostClientId === currentRoom.yourClientId;
      if (isHost) {
        if (
          currentGameState &&
          currentGameState.phase !== "GAME_OVER" &&
          !window.confirm("End the current match and return everyone to the Lobby?")
        ) {
          return;
        }
        network.returnToLobby();
      } else {
        if (
          currentGameState &&
          currentGameState.phase !== "GAME_OVER" &&
          !window.confirm("Leave this match and open a fresh lobby room?")
        ) {
          return;
        }
        network.leaveRoom();
        currentRoom = null;
        currentGameState = null;
        pnpUnlockedPlayerId = null;
        pnpFocusRequestInFlight = null;
        clearPrivacyCurtain(curtainRoot);
        clearModalRoot(modalRoot);
        network.createRoom(isGuestTab ? "Sovereign" : savedName || "Sovereign");
      }
    },
  });

  /* --- Pass-and-Play Privacy Curtain Synchronization --- */

  function syncPassAndPlayCurtain(state) {
    if (
      !state ||
      !currentRoom ||
      !currentRoom.inGame ||
      state.config.playMode !== "pass_and_play" ||
      state.phase === "LOBBY" ||
      state.phase === "GAME_OVER"
    ) {
      pnpUnlockedPlayerId = null;
      pnpFocusRequestInFlight = null;
      clearPrivacyCurtain(curtainRoot);
      return false;
    }

    // Clear in-flight tracking once server confirms our requested focus
    if (
      (pnpFocusRequestInFlight === "" && state.viewerPlayerId === null) ||
      (pnpFocusRequestInFlight && state.viewerPlayerId === pnpFocusRequestInFlight)
    ) {
      pnpFocusRequestInFlight = null;
    }

    const humanPlayers = state.players.filter((p) => p.kind === "human");

    // If only 1 human seat exists in Pass & Play, focus them directly without a curtain
    if (humanPlayers.length <= 1) {
      clearPrivacyCurtain(curtainRoot);
      const soleHuman = humanPlayers[0];
      if (
        soleHuman &&
        state.viewerPlayerId !== soleHuman.id &&
        pnpFocusRequestInFlight !== soleHuman.id
      ) {
        pnpFocusRequestInFlight = soleHuman.id;
        network.passAndPlayFocus(soleHuman.id);
      }
      return false;
    }

    const { playerId: neededId, reason } = findNextPassAndPlayHuman(state);

    // Bots are taking turns: hide curtain and scrub human hand focus so no one peeks
    if (!neededId) {
      clearPrivacyCurtain(curtainRoot);
      pnpUnlockedPlayerId = null;
      if (state.viewerPlayerId !== null && pnpFocusRequestInFlight !== "") {
        pnpFocusRequestInFlight = "";
        network.passAndPlayFocus("");
      }
      return false;
    }

    // Required human is already unlocked!
    if (pnpUnlockedPlayerId === neededId) {
      clearPrivacyCurtain(curtainRoot);
      if (
        state.viewerPlayerId !== neededId &&
        pnpFocusRequestInFlight !== neededId
      ) {
        pnpFocusRequestInFlight = neededId;
        network.passAndPlayFocus(neededId);
      }
      return false;
    }

    // A DIFFERENT human needs to act -> immediately drop the velvet Privacy Curtain!
    pnpUnlockedPlayerId = null;
    if (state.viewerPlayerId !== null && pnpFocusRequestInFlight !== "") {
      pnpFocusRequestInFlight = "";
      network.passAndPlayFocus("");
    }

    const nextPlayer = findPlayer(state, neededId);
    if (!nextPlayer) return false;

    renderPrivacyCurtain(curtainRoot, nextPlayer, reason, () => {
      pnpUnlockedPlayerId = neededId;
      pnpFocusRequestInFlight = neededId;
      network.passAndPlayFocus(neededId);
    });

    return true;
  }

  /* --- Master Render Dispatcher --- */

  function renderAll() {
    const shouldShowTable = Boolean(currentRoom?.inGame && currentGameState);

    if (shouldShowTable) {
      if (activeScreen !== "table") {
        lobbyView.unmount();
        tableView.mount(appRoot);
        activeScreen = "table";
      }

      const curtainActive = syncPassAndPlayCurtain(currentGameState);
      tableView.render(currentGameState, currentRoom, {
        victoryMinimized,
        currentAccount,
      });

      const matchProgressDeltas =
        latestMatchProgress && latestMatchProgress.matchId === currentGameState.matchId
          ? latestMatchProgress.deltas
          : [];

      if (curtainActive) {
        // Keep game modals tucked away until the next player lifts the privacy curtain
        clearModalRoot(modalRoot);
      } else {
        syncGameModals(modalRoot, currentGameState, currentRoom, {
          victoryMinimized,
          matchProgressDeltas,
          currentAccount,
          onOpenAuth: handleOpenAuth,
          onOpenProfile: handleOpenOwnProfile,
          onOpenLeaderboard: handleOpenLeaderboard,
          onInspectAccount: handleInspectAccount,
          onChooseInfluenceLoss: (cardId) =>
            sendCommandForViewer({ type: "choose_influence_loss", cardId }),
          onChooseExchange: (keepCardIds) =>
            sendCommandForViewer({ type: "choose_exchange", keepCardIds }),
          onDraftPick: (cardId) =>
            sendCommandForViewer({ type: "draft_pick", cardId }),
          onRematch: () => {
            victoryMinimized = false;
            latestMatchProgress = null;
            network.rematch();
          },
          onReturnToLobby: () => {
            victoryMinimized = false;
            latestMatchProgress = null;
            network.returnToLobby();
          },
          onInspectBoard: () => {
            victoryMinimized = true;
            clearModalRoot(modalRoot);
            if (currentGameState && currentRoom) {
              tableView.setActiveTab("minds");
              tableView.render(currentGameState, currentRoom, {
                victoryMinimized: true,
                currentAccount,
              });
            }
          },
          onLeaveRoom: () => {
            network.leaveRoom();
            currentRoom = null;
            currentGameState = null;
            victoryMinimized = false;
            latestMatchProgress = null;
            clearModalRoot(modalRoot);
            network.createRoom(isGuestTab ? "Sovereign" : savedName || "Sovereign");
          },
        });
      }
    } else {
      clearPrivacyCurtain(curtainRoot);
      pnpUnlockedPlayerId = null;
      pnpFocusRequestInFlight = null;

      if (activeScreen !== "lobby") {
        fxEngine.clearAll();
        tableView.unmount();
        clearModalRoot(modalRoot);
        lobbyView.mount(appRoot);
        activeScreen = "lobby";
      }

      lobbyView.render(currentRoom, connectionStatus, {
        currentAccount,
        registeredAccounts,
      });
    }
  }

  /* --- WebSocket Protocol Event Bindings --- */

  network.on("status", ({ status }) => {
    connectionStatus = status;
    if (activeScreen === "lobby") {
      lobbyView.setConnectionStatus(status);
    }
    if (status === "disconnected") {
      showToast("Connection interrupted — attempting to reconnect…", "error", 2800);
    }
  });

  network.on("welcome", (msg) => {
    if (msg?.account) {
      currentAccount = msg.account;
      if (msg.account.displayName) {
        savedName = msg.account.displayName;
        savePlayerName(savedName);
        network.setPlayerName(savedName);
      }
      renderAll();
    }

    if (bootstrapTimer !== null) {
      clearTimeout(bootstrapTimer);
      bootstrapTimer = null;
    }

    // Give the server a short window (~180ms) to send a restored `room_update`
    // if this tab refreshed mid-session; otherwise auto-join `?room=` or auto-create!
    if (!currentRoom) {
      bootstrapTimer = window.setTimeout(() => {
        bootstrapTimer = null;
        if (currentRoom) return;
        if (pendingUrlRoomCode) {
          const code = pendingUrlRoomCode;
          pendingUrlRoomCode = null;
          const joinName = isGuestTab
            ? "Challenger"
            : savedName || "Challenger";
          network.joinRoom(code, joinName);
        } else {
          network.createRoom(savedName || "Sovereign");
        }
      }, 180);
    }
  });

  network.on("auth_state", (msg) => {
    currentAccount = msg?.account ?? null;
    if (msg?.account?.displayName) {
      savedName = msg.account.displayName;
      savePlayerName(savedName);
      network.setPlayerName(savedName);
    }
    void refreshRegisteredAccounts();
    renderAll();
  });

  network.on("account_progress", (msg) => {
    const deltas = Array.isArray(msg?.deltas) ? msg.deltas : [];
    latestMatchProgress = {
      matchId: msg?.matchId || currentGameState?.matchId || "",
      deltas,
    };

    const myDelta = currentAccount?.id
      ? deltas.find((d) => d.accountId === currentAccount.id)
      : null;

    if (myDelta) {
      if (myDelta.profile) {
        currentAccount = myDelta.profile;
      }
      const newHonors = Array.isArray(myDelta.newlyUnlockedAchievements)
        ? myDelta.newlyUnlockedAchievements
        : [];
      if (myDelta.leveledUp || newHonors.length > 0) {
        soundFX.playProof();
      }
      if (myDelta.leveledUp) {
        showToast(
          `Level Up! Ascended to Level ${myDelta.newLevel} · ${myDelta.rankTitle}`,
          "success",
          4600,
        );
      }
      for (const ach of newHonors) {
        showToast(
          `Court Honor Unlocked: ${ach.title}!`,
          "success",
          4600,
        );
      }
    }

    void refreshRegisteredAccounts();
    renderAll();
  });

  network.on("room_update", ({ room }) => {
    if (bootstrapTimer !== null) {
      clearTimeout(bootstrapTimer);
      bootstrapTimer = null;
    }
    pendingUrlRoomCode = null;

    const wasInGame = Boolean(currentRoom?.inGame);
    currentRoom = room;

    // Persist own seat's name locally when not a temporary guest tab
    if (!isGuestTab && room?.config?.seats) {
      const mySeat = room.config.seats.find(
        (s) => s.occupiedByClientId === room.yourClientId,
      );
      if (mySeat?.name && mySeat.name !== savedName) {
        savedName = mySeat.name;
        savePlayerName(mySeat.name);
      }
    }

    if (!room.inGame) {
      currentGameState = null;
      lastMatchId = null;
      victoryMinimized = false;
      latestMatchProgress = null;
      if (wasInGame) {
        tableView.resetForMatch();
      }
    }

    renderAll();
  });

  network.on("game_state", ({ state, newEvents }) => {
    if (!state) return;

    const isFreshMatch = state.matchId !== lastMatchId;
    if (isFreshMatch) {
      lastMatchId = state.matchId;
      victoryMinimized = false;
      if (latestMatchProgress && latestMatchProgress.matchId !== state.matchId) {
        latestMatchProgress = null;
      }
      pnpUnlockedPlayerId = null;
      pnpFocusRequestInFlight = null;
      fxEngine.resetEventCursor(0);
      tableView.resetForMatch();
    }

    currentGameState = state;
    if (currentRoom) {
      currentRoom.inGame = true;
    }

    // Render DOM first so FX engine has exact seat / treasury / deck coordinates
    renderAll();
    updateRulesModalCounts(state.revealedRoleCounts);

    // Choreograph kinetic coins, flying cards, callouts, and audio for fresh events
    if (Array.isArray(newEvents) && newEvents.length > 0) {
      fxEngine.processGameEvents(newEvents, tableView.getFxContext());
    } else if (isFreshMatch && Array.isArray(state.events) && state.events.length > 0) {
      const maxSeq = state.events[state.events.length - 1]?.seq || 0;
      fxEngine.resetEventCursor(maxSeq);
    }
  });

  network.on("chat_message", ({ message }) => {
    if (!message) return;
    if (currentRoom) {
      currentRoom.chat = currentRoom.chat || [];
      if (!currentRoom.chat.some((m) => m.id === message.id)) {
        currentRoom.chat.push(message);
      }
    }
    if (activeScreen === "table") {
      tableView.appendChatMessage(message);
    }
  });

  network.on("bot_telemetry", ({ telemetry }) => {
    if (!telemetry) return;
    if (currentRoom) {
      currentRoom.botTelemetry = currentRoom.botTelemetry || [];
      currentRoom.botTelemetry.push(telemetry);
    }
    if (activeScreen === "table") {
      tableView.appendBotTelemetry(telemetry);
    }
  });

  network.on("error", ({ message, code }) => {
    showToast(message || "An error occurred.", "error", 4000);

    // If an invite URL pointed to an expired room, strip ?room= and open a fresh room
    if (code === "ROOM_NOT_FOUND" && !currentRoom) {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("room");
        cleanUrl.searchParams.delete("guest");
        window.history.replaceState({}, "", cleanUrl.toString());
      } catch {
        // Ignore history restrictions
      }
      network.createRoom(isGuestTab ? "Sovereign" : savedName || "Sovereign");
    }
  });

  /* --- Global Keyboard Shortcuts --- */

  document.addEventListener("keydown", (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    if (e.key === "Escape") {
      // Account modal (Auth / Career Dossier / Leaderboard) takes top priority
      const accRoot = document.getElementById("account-modal-root");
      if (accRoot && accRoot.childElementCount > 0) {
        e.preventDefault();
        soundFX.playClick();
        closeAccountModal();
        return;
      }
      // Rules modal handles its own Escape; handle targeting & Join Room modal here
      if (activeScreen === "table" && tableView.cancelTargeting()) {
        e.preventDefault();
        return;
      }
      if (modalRoot.querySelector("#join-modal-title")) {
        e.preventDefault();
        soundFX.playClick();
        clearModalRoot(modalRoot);
      }
      return;
    }

    if (e.key === "?" && !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (document.getElementById("coup-rules-modal")) {
        soundFX.playClick();
        closeRulesModal();
      } else {
        openRulesModal(currentGameState?.revealedRoleCounts ?? null, "gallery");
      }
    }
  });

  // Mount initial Lobby screen immediately while socket connects
  lobbyView.mount(appRoot);
  activeScreen = "lobby";
  lobbyView.render(null, "connecting", {
    currentAccount,
    registeredAccounts,
  });

  const initialToken = authClient.getToken();
  network.connect(initialHelloName, initialToken);

  if (initialToken) {
    authClient
      .fetchMe()
      .then((acc) => {
        if (acc) {
          currentAccount = acc;
          if (acc.displayName) {
            savedName = acc.displayName;
            savePlayerName(savedName);
            network.setPlayerName(savedName);
          }
          renderAll();
        }
      })
      .catch(() => {
        // Ignore transient network errors during boot hydration
      });
  }

  void refreshRegisteredAccounts();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
