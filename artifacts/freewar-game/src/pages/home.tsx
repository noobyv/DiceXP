import { useQueryClient } from "@tanstack/react-query";
import {
  useGetPlayer,
  useGetPlayers,
  useGetEncounter,
  useGetTiles,
  useGetSpawnedEnemies,
  useCreatePlayer,
  useMovePlayer,
  useUsePotion,
  useAttackEnemy,
  useAttackPlayer,
  useEnterDungeon,
  useExitDungeon,
  getGetPlayerQueryKey,
  getGetEncounterQueryKey,
  getGetPlayersQueryKey,
  getGetTilesQueryKey,
  getGetSpawnedEnemiesQueryKey,
} from "@workspace/api-client-react";
import { useState, useCallback, useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  Shield,
  Coins,
  Heart,
  Sword,
  Skull,
  Crosshair,
  Sparkles,
  Dices,
  User,
  Users,
  Swords,
  DoorOpen,
  DoorClosed,
  Settings,
  X,
  Bell,
  BellOff,
  Trophy,
  Home,
  Package,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import AdminPanel from "./admin-panel";
import BagMenu from "@/components/bag-menu";

const PLAYER_ID_KEY = "freewar_player_id";
const NOTIF_KEY = "freewar_notifications_disabled";

function rollDice(): number {
  return Math.floor(Math.random() * 6) + 1;
}

type Dir = "up" | "down" | "left" | "right";
const DIR_MOVES: { dx: number; dy: number; dir: Dir }[] = [
  { dx: 0, dy: -1, dir: "up" },
  { dx: 0, dy: 1, dir: "down" },
  { dx: -1, dy: 0, dir: "left" },
  { dx: 1, dy: 0, dir: "right" },
];

function bfsDirections(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  maxSteps: number,
  bounds?: { min: number; max: number },
): Dir[] | null {
  const manhattan = Math.abs(endX - startX) + Math.abs(endY - startY);
  if (manhattan === 0) return null;
  // Reject if target is outside the bounded map
  if (
    bounds &&
    (endX < bounds.min ||
      endX > bounds.max ||
      endY < bounds.min ||
      endY > bounds.max)
  )
    return null;
  type Node = { x: number; y: number; dirs: Dir[] };
  const queue: Node[] = [{ x: startX, y: startY, dirs: [] }];
  const visited = new Set<string>([`${startX},${startY}`]);
  while (queue.length > 0) {
    const { x, y, dirs } = queue.shift()!;
    if (x === endX && y === endY) return dirs;
    if (dirs.length >= maxSteps) continue;
    for (const { dx, dy, dir } of DIR_MOVES) {
      const nx = x + dx;
      const ny = y + dy;
      // Skip cells outside map bounds
      if (
        bounds &&
        (nx < bounds.min ||
          nx > bounds.max ||
          ny < bounds.min ||
          ny > bounds.max)
      )
        continue;
      const key = `${nx},${ny}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ x: nx, y: ny, dirs: [...dirs, dir] });
      }
    }
  }
  return null;
}

const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

const TILE_COLORS: Record<string, string> = {
  city: "bg-amber-900/60",
  wilderness: "bg-[#1f291e]",
  dungeon: "bg-red-950/80",
};

const DUNGEON_TILE_BG = "bg-red-950/40";
const HOUSING_TILE_BG = "bg-blue-950/40";
const DUNGEON_OFFSET = 500;

type SideTab = "players" | "monsters" | "leaderboard";

interface InventoryItem {
  itemName: string;
  type: "consumable" | "weapon" | "armor" | "resource";
  quantity: number;
  rarity: "common" | "uncommon" | "rare" | "epic";
  stats: { healAmount?: number; attackBonus?: number; defenseBonus?: number };
  equipped?: boolean;
}
type QuickSlot = { itemName: string } | null;

type AuctionListing = {
  id: number;
  sellerId: number;
  sellerName: string;
  itemName: string;
  itemData: InventoryItem;
  quantity: number;
  price: number;
  listedAt: string;
};

const RARITY_COLORS: Record<string, string> = {
  common: "text-zinc-400",
  uncommon: "text-green-400",
  rare: "text-blue-400",
  epic: "text-purple-400",
};

interface WorldState {
  wildernessExpiresAt: number;
  wildernessVersion: number;
  wildernessSize: number;
  wildernessPlayers: number;
  wildernessMin: number;
  wildernessMax: number;
}

const POTION_MAX_CHARGES = 3;
const POTION_RECHARGE_MS = 120_000;
const BANK_TILE = { x: 31, y: 31 };
const AUCTION_TILE = { x: 37, y: 31 };

export default function Game() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [myPlayerId, setMyPlayerId] = useState<number | null>(() => {
    const stored = localStorage.getItem(PLAYER_ID_KEY);
    return stored ? parseInt(stored, 10) : null;
  });
  const [playerName, setPlayerName] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [showAdminCode, setShowAdminCode] = useState(false);
  const [combatLog, setCombatLog] = useState<string[]>([]);
  const [diceValue, setDiceValue] = useState<number | null>(null);
  const [stepsLeft, setStepsLeft] = useState(0);
  const [isRolling, setIsRolling] = useState(false);
  const [isCooldown, setIsCooldown] = useState(false);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const playerRoleRef = useRef<string>("player");
  const [worldOverride, setWorldOverride] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>("players");
  const [selectedPvpTarget, setSelectedPvpTarget] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsDisabled, setNotificationsDisabled] = useState(
    () => localStorage.getItem(NOTIF_KEY) === "true",
  );
  const [worldState, setWorldState] = useState<WorldState | null>(null);
  const [wildernessSecsLeft, setWildernessSecsLeft] = useState(60);
  const [returnHomeCountdown, setReturnHomeCountdown] = useState<number | null>(
    null,
  );
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [quickSlots, setQuickSlots] = useState<QuickSlot[]>([
    null,
    null,
    null,
    null,
  ]);
  const [bagOpen, setBagOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankItems, setBankItems] = useState<InventoryItem[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankUsed, setBankUsed] = useState(0);
  const [bankCapacity, setBankCapacity] = useState(100);
  const [bankUpgradeCount, setBankUpgradeCount] = useState(0);
  const [bankNextCost, setBankNextCost] = useState<number | null>(200);
  const [bankSearch, setBankSearch] = useState("");
  const [bankFilter, setBankFilter] = useState<
    "all" | "equipment" | "consumable" | "resource"
  >("all");
  const [auctionOpen, setAuctionOpen] = useState(false);
  const [auctionListings, setAuctionListings] = useState<AuctionListing[]>([]);
  const [auctionLoading, setAuctionLoading] = useState(false);
  const [auctionSellItem, setAuctionSellItem] = useState("");
  const [auctionSellQty, setAuctionSellQty] = useState("1");
  const [auctionSellPrice, setAuctionSellPrice] = useState("");
  const [auctionSearch, setAuctionSearch] = useState("");
  const [auctionFilter, setAuctionFilter] = useState<
    "all" | "equipment" | "consumable" | "resource"
  >("all");
  const [isAutoWalking, setIsAutoWalking] = useState(false);
  const autoWalkPathRef = useRef<Dir[]>([]);
  const autoWalkActiveRef = useRef(false);
  const scheduleNextAutoStep = useRef<(() => void) | null>(null);
  const prevWildernessVersion = useRef(0);
  const [stormPhase, setStormPhase] = useState<
    "idle" | "fading-out" | "fading-in"
  >("idle");
  // Keeps current serverWorld accessible inside async callbacks without needing it in deps
  const serverWorldRef = useRef<string>("wilderness");
  // Tracks previous serverWorld to detect player-query-first race condition
  const prevServerWorldRef = useRef<string>("wilderness");

  // Cooldown circle progress (0–1), recomputed from server's nextPotionChargeAt every 250ms
  const [chargeProgress, setChargeProgress] = useState(0);

  const playerId = myPlayerId ?? 0;
  const enabled = myPlayerId !== null;

  const notify = useCallback(
    (args: Parameters<typeof toast>[0]) => {
      if (!notificationsDisabled) {
        const t = toast(args);
        setTimeout(() => t.dismiss(), 800);
      }
    },
    [notificationsDisabled, toast],
  );

  const toggleNotifications = () => {
    const next = !notificationsDisabled;
    setNotificationsDisabled(next);
    localStorage.setItem(NOTIF_KEY, String(next));
  };

  const {
    data: player,
    isLoading: isPlayerLoading,
    error: playerError,
  } = useGetPlayer(playerId, {
    query: {
      enabled,
      queryKey: getGetPlayerQueryKey(playerId),
      refetchInterval: 5000,
    },
  });
  const { data: encounter } = useGetEncounter(playerId, {
    query: {
      enabled,
      queryKey: getGetEncounterQueryKey(playerId),
      refetchInterval: 3000,
    },
  });
  const { data: allPlayers } = useGetPlayers({
    query: {
      enabled,
      queryKey: getGetPlayersQueryKey(),
      refetchInterval: 4000,
    },
  });
  const { data: tiles } = useGetTiles({
    query: { enabled, queryKey: getGetTilesQueryKey(), refetchInterval: 10000 },
  });
  const { data: spawnedEnemies } = useGetSpawnedEnemies({
    query: {
      enabled,
      queryKey: getGetSpawnedEnemiesQueryKey(),
      refetchInterval: 6000,
    },
  });

  const createPlayerMutation = useCreatePlayer();
  const moveMutation = useMovePlayer();
  const attackMutation = useAttackEnemy();
  const potionMutation = useUsePotion();
  const attackPlayerMutation = useAttackPlayer();
  const enterDungeonMutation = useEnterDungeon();
  const exitDungeonMutation = useExitDungeon();

  const refreshGameState = useCallback(() => {
    if (!myPlayerId) return;
    queryClient.invalidateQueries({
      queryKey: getGetPlayerQueryKey(myPlayerId),
    });
    queryClient.invalidateQueries({
      queryKey: getGetEncounterQueryKey(myPlayerId),
    });
    queryClient.invalidateQueries({ queryKey: getGetPlayersQueryKey() });
  }, [myPlayerId, queryClient]);

  const refreshWorld = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: getGetTilesQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetSpawnedEnemiesQueryKey() });
    refreshGameState();
  }, [queryClient, refreshGameState]);

  // Guard prevents double-firing if two polls arrive at once during collapse
  const isTransitioningRef = useRef(false);

  const triggerStormTransition = useCallback(() => {
    if (isTransitioningRef.current) return;
    // Only trigger if the player is actually in the wilderness — never for Town players.
    if (serverWorldRef.current !== "wilderness") return;
    isTransitioningRef.current = true;
    // Mark prev as 'housing' immediately so the race-condition effect (which watches
    // player query updates) never sees 'wilderness → housing' again for this collapse.
    prevServerWorldRef.current = "housing";
    setStormPhase("fading-out");
  }, []);

  // Called by the overlay's onAnimationEnd. Advances the phase state machine.
  const handleOverlayAnimationEnd = useCallback(() => {
    if (stormPhase === "fading-out") {
      // Screen is fully black — set world override so Town renders under the overlay
      // before the fade-in starts (player query may not have refetched yet)
      console.debug("[storm] fade-out done → switching to fading-in");
      setWorldOverride("housing");
      setStormPhase("fading-in");
    } else if (stormPhase === "fading-in") {
      // Fade-in complete — remove overlay and notify
      console.debug("[storm] fade-in done → idle");
      setStormPhase("idle");
      isTransitioningRef.current = false;
      notify({
        title: "The wilderness collapsed!",
        description: "You've been returned to Town.",
      });
    }
  }, [stormPhase, notify]);

  const fetchWorldState = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch("/api/world-state");
      if (!res.ok) return;
      const data: WorldState = await res.json();
      setWorldState(data);
      if (
        prevWildernessVersion.current > 0 &&
        data.wildernessVersion > prevWildernessVersion.current
      ) {
        // Only trigger for players who are actually in the wilderness at collapse time.
        // Town players should never see the storm transition.
        if (serverWorldRef.current === "wilderness") {
          triggerStormTransition();
        }
      }
      prevWildernessVersion.current = data.wildernessVersion;
    } catch {
      // silent
    }
  }, [enabled, triggerStormTransition]);

  // Normal world-state polling every 3s
  useEffect(() => {
    if (!enabled) return;
    fetchWorldState();
    const interval = setInterval(fetchWorldState, 3_000);
    return () => clearInterval(interval);
  }, [enabled, fetchWorldState]);

  // Countdown display — recalculates from real timestamp every 250ms (≤250ms drift)
  useEffect(() => {
    if (!worldState) return;
    const tick = () => {
      const remaining = worldState.wildernessExpiresAt - Date.now();
      setWildernessSecsLeft(Math.max(0, Math.ceil(remaining / 1000)));
    };
    tick(); // run immediately so display is correct as soon as worldState arrives
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [worldState]);

  // When countdown hits 0: poll immediately then retry every 500ms until server confirms.
  // The retry interval self-clears when worldState updates (wildernessSecsLeft resets to 60).
  useEffect(() => {
    if (wildernessSecsLeft !== 0 || !enabled) return;
    fetchWorldState(); // immediate
    const retry = setInterval(fetchWorldState, 500);
    return () => clearInterval(retry);
  }, [wildernessSecsLeft, enabled, fetchWorldState]);

  useEffect(() => {
    // Don't clear worldOverride mid-transition — it holds 'housing' for the fade-in phase
    if (worldOverride !== null && !isTransitioningRef.current)
      setWorldOverride(null);
    if (player) playerRoleRef.current = player.role ?? "player";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  useEffect(() => {
    if (returnHomeCountdown === null) return;
    if (returnHomeCountdown <= 0) {
      if (myPlayerId) {
        fetch(`/api/player/${myPlayerId}/return-home`, { method: "POST" })
          .then(() => {
            // Stamp prevServerWorldRef BEFORE refreshGameState() so the [player] effect
            // sees prev='housing' when the query resolves — preventing the overlay from
            // firing on a manual return (which would pass returnHomeCountdown===null too).
            prevServerWorldRef.current = "housing";
            setWorldOverride("housing");
            refreshGameState();
            setReturnHomeCountdown(null);
          })
          .catch(() => setReturnHomeCountdown(null));
      }
      return;
    }
    const timer = setTimeout(
      () => setReturnHomeCountdown((c) => (c ?? 1) - 1),
      1000,
    );
    return () => clearTimeout(timer);
  }, [returnHomeCountdown, myPlayerId]);

  // Race-condition guard: the player query (5s interval) can update serverWorld to 'housing'
  // BEFORE fetchWorldState detects the wildernessVersion bump. When that happens, stormPhase
  // is still 'idle' and the Town UI flashes. Detect the transition here and trigger immediately.
  useEffect(() => {
    const prev = prevServerWorldRef.current;
    prevServerWorldRef.current = serverWorldRef.current;
    if (
      prev === "wilderness" &&
      serverWorldRef.current === "housing" &&
      returnHomeCountdown === null && // not a manual return-home
      !isTransitioningRef.current // not already transitioning
    ) {
      triggerStormTransition();
    }
    // serverWorldRef.current is updated in the render body — this effect is driven by
    // the player query update, so we depend on `player` as the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  // Safety net: if onAnimationEnd fails to fire (e.g. CSS animation cancelled by browser),
  // force-reset stormPhase to idle after 2 seconds. Normal transitions complete in ~1.4s.
  useEffect(() => {
    if (stormPhase === "idle") return;
    const timer = setTimeout(() => {
      setStormPhase("idle");
      isTransitioningRef.current = false;
      setWorldOverride(null);
    }, 2000);
    return () => clearTimeout(timer);
  }, [stormPhase]);

  // Update cooldown circle progress every 250ms from server-tracked nextPotionChargeAt
  useEffect(() => {
    const tick = () => {
      const nextAt = player?.nextPotionChargeAt ?? null;
      if (nextAt === null) {
        setChargeProgress(0);
        return;
      }
      const elapsed = POTION_RECHARGE_MS - (nextAt - Date.now());
      setChargeProgress(Math.max(0, Math.min(1, elapsed / POTION_RECHARGE_MS)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [player?.nextPotionChargeAt]);

  const handleCreatePlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    createPlayerMutation.mutate(
      { data: { name: playerName, adminCode: adminCode || undefined } },
      {
        onSuccess: (newPlayer) => {
          localStorage.setItem(PLAYER_ID_KEY, String(newPlayer.id));
          setMyPlayerId(newPlayer.id);
          if (newPlayer.role === "moderator") {
            toast({
              title: "Moderator Created",
              description: "Admin powers unlocked.",
            });
          } else {
            toast({
              title: "Character Created",
              description: "Your journey begins.",
            });
          }
        },
        onError: () =>
          toast({
            title: "Failed to create character",
            variant: "destructive",
          }),
      },
    );
  };

  const handleRollDice = () => {
    if (isRolling || stepsLeft > 0 || isCooldown) return;
    setIsRolling(true);
    let ticks = 0;
    const interval = setInterval(() => {
      setDiceValue(rollDice());
      ticks++;
      if (ticks >= 10) {
        clearInterval(interval);
        const finalValue = rollDice();
        setDiceValue(finalValue);
        setStepsLeft(finalValue);
        setIsRolling(false);
      }
    }, 60);
  };

  const handleMove = useCallback(
    (direction: Dir, isAutoStep = false) => {
      if (!myPlayerId) return;
      const isMod = playerRoleRef.current === "moderator";
      if (!isMod && stepsLeft <= 0) return;
      moveMutation.mutate(
        { id: myPlayerId, data: { direction } },
        {
          onSuccess: () => {
            refreshGameState();
            queryClient.invalidateQueries({
              queryKey: getGetSpawnedEnemiesQueryKey(),
            });
            if (!isMod) {
              setStepsLeft((prev) => {
                const next = prev - 1;
                if (next === 0) {
                  autoWalkPathRef.current = [];
                  autoWalkActiveRef.current = false;
                  setIsAutoWalking(false);
                  setDiceValue(null);
                  setIsCooldown(true);
                  if (cooldownTimer.current)
                    clearTimeout(cooldownTimer.current);
                  cooldownTimer.current = setTimeout(
                    () => setIsCooldown(false),
                    1000,
                  );
                }
                return next;
              });
            }
            // Chain the next auto-walk step after a short delay
            if (isAutoStep) {
              setTimeout(() => scheduleNextAutoStep.current?.(), 220);
            }
          },
          onError: () => {
            autoWalkPathRef.current = [];
            autoWalkActiveRef.current = false;
            setIsAutoWalking(false);
          },
        },
      );
    },
    [myPlayerId, stepsLeft, moveMutation, refreshGameState, queryClient],
  );

  // Keep scheduleNextAutoStep ref current on every render (avoids stale closure)
  scheduleNextAutoStep.current = () => {
    if (!autoWalkActiveRef.current || autoWalkPathRef.current.length === 0) {
      autoWalkActiveRef.current = false;
      setIsAutoWalking(false);
      return;
    }
    const nextDir = autoWalkPathRef.current.shift()!;
    // More steps remain after this one?
    const moreAfter = autoWalkPathRef.current.length > 0;
    handleMove(nextDir, moreAfter);
  };

  const cancelAutoWalk = useCallback(() => {
    autoWalkPathRef.current = [];
    autoWalkActiveRef.current = false;
    setIsAutoWalking(false);
  }, []);

  const handleTileClick = useCallback(
    (worldX: number, worldY: number, isOutOfBounds: boolean) => {
      if (!player || moveMutation.isPending) return;
      if (isOutOfBounds) return; // never move into void
      const isMod = playerRoleRef.current === "moderator";
      if (!isMod && stepsLeft <= 0) return;
      const dx = worldX - player.x;
      const dy = worldY - player.y;
      if (dx === 0 && dy === 0) return;

      // Single adjacent step (or moderator free-move) — no BFS needed
      if (isMod || Math.abs(dx) + Math.abs(dy) === 1) {
        const direction: Dir =
          Math.abs(dx) >= Math.abs(dy)
            ? dx > 0
              ? "right"
              : "left"
            : dy > 0
              ? "down"
              : "up";
        handleMove(direction);
        return;
      }

      // Multi-step: find full bounded path, then slice to stepsLeft budget
      const playerInHousing =
        (player as unknown as { world: string }).world === "housing";
      const playerInDungeon = player.dungeonReturnX !== null;
      const wildBounds =
        !playerInHousing && !playerInDungeon && worldState
          ? { min: worldState.wildernessMin, max: worldState.wildernessMax }
          : undefined;
      const fullPath = bfsDirections(
        player.x,
        player.y,
        worldX,
        worldY,
        200,
        wildBounds,
      );
      if (!fullPath || fullPath.length === 0) return;
      const path = fullPath.slice(0, stepsLeft);
      if (path.length === 0) return;

      // Store remaining directions (tail), kick off first step immediately
      autoWalkPathRef.current = path.slice(1);
      autoWalkActiveRef.current = true;
      setIsAutoWalking(true);
      handleMove(path[0], path.length > 1);
    },
    [player, stepsLeft, moveMutation.isPending, handleMove, worldState],
  );

  const handleAttackMonster = () => {
    if (!myPlayerId) return;
    attackMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: (result) => {
          refreshGameState();
          queryClient.invalidateQueries({
            queryKey: getGetSpawnedEnemiesQueryKey(),
          });
          setCombatLog((prev) => [result.message, ...prev].slice(0, 5));
          if (result.enemyDefeated) {
            notify({
              title: "Victory!",
              description: `+${result.xpGained} XP, +${result.goldGained} Gold`,
            });
            fetchInventory();
          }
          if (result.leveledUp)
            notify({ title: "Level Up!", description: "You grow stronger." });
          if (result.playerDied)
            notify({
              title: "You Died",
              description: "Lost half your gold.",
              variant: "destructive",
            });
        },
        onError: () =>
          notify({ title: "Attack failed", variant: "destructive" }),
      },
    );
  };

  const handleEngageMonster = async () => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/engage`, {
        method: "POST",
      });
      if (res.ok) {
        refreshGameState();
        notify({ title: "Combat started!", description: "Fight the monster." });
      } else {
        const data = await res.json();
        notify({
          title: "Cannot engage",
          description: data.error,
          variant: "destructive",
        });
      }
    } catch {
      notify({ title: "Network error", variant: "destructive" });
    }
  };

  const handleAttackPlayer = (targetId: number, targetName: string) => {
    if (!myPlayerId) return;
    attackPlayerMutation.mutate(
      { data: { attackerId: myPlayerId, targetId } },
      {
        onSuccess: (result) => {
          refreshGameState();
          setCombatLog((prev) => [result.message, ...prev].slice(0, 5));
          if (result.targetDefeated)
            notify({
              title: `Defeated ${targetName}!`,
              description: `Stole ${result.goldStolen} gold!`,
            });
          else notify({ title: "PvP Strike!", description: result.message });
        },
        onError: (e: Error) =>
          notify({
            title: e.message || "Attack failed",
            variant: "destructive",
          }),
      },
    );
  };

  const handleUsePotion = async () => {
    if (
      !myPlayerId ||
      !player ||
      player.potionCharges <= 0 ||
      player.hp >= player.maxHp
    )
      return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/heal-ability`, {
        method: "POST",
      });
      if (!res.ok) return;
      refreshGameState();
      notify({ title: "Healed", description: "Your wounds close." });
    } catch {
      /* silent */
    }
  };

  const handleEnterDungeon = () => {
    if (!myPlayerId) return;
    enterDungeonMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: () => {
          refreshGameState();
          notify({
            title: "Entering Dungeon",
            description: "Beware — monsters lurk within.",
          });
        },
        onError: (e: Error) =>
          toast({
            title: "Cannot enter",
            description: e.message,
            variant: "destructive",
          }),
      },
    );
  };

  const handleExitDungeon = () => {
    if (!myPlayerId) return;
    exitDungeonMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: () => {
          refreshGameState();
          notify({
            title: "Returned to surface",
            description: "The light of day greets you.",
          });
        },
        onError: (e: Error) =>
          toast({
            title: "Cannot exit",
            description: e.message,
            variant: "destructive",
          }),
      },
    );
  };

  const handleReturnHome = () => {
    if (returnHomeCountdown !== null) return;
    setReturnHomeCountdown(10);
  };

  const handleCancelReturnHome = () => setReturnHomeCountdown(null);

  const handleEnterWilderness = async () => {
    if (!myPlayerId) return;
    setWorldOverride("wilderness");
    try {
      const res = await fetch(`/api/player/${myPlayerId}/enter-wilderness`, {
        method: "POST",
      });
      if (res.ok) {
        refreshGameState();
        notify({
          title: "Entering Wilderness",
          description: "Watch out — it's dangerous!",
        });
      } else {
        setWorldOverride(null);
      }
    } catch {
      setWorldOverride(null);
      notify({ title: "Network error", variant: "destructive" });
    }
  };

  const handleRespawn = () => {
    const idToLogout = myPlayerId;
    if (idToLogout) {
      fetch(`/api/player/${idToLogout}/logout`, { method: "POST" }).catch(
        () => {},
      );
    }
    localStorage.removeItem(PLAYER_ID_KEY);
    setMyPlayerId(null);
    setDiceValue(null);
    setStepsLeft(0);
    setCombatLog([]);
    setReturnHomeCountdown(null);
  };

  const handleRespawnRef = useRef(handleRespawn);
  handleRespawnRef.current = handleRespawn;

  const fetchInventory = useCallback(async () => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/inventory`);
      if (res.ok) {
        const data = await res.json();
        setInventory(data.inventory ?? []);
        setQuickSlots(data.quickSlots ?? [null, null, null, null]);
      }
    } catch {}
  }, [myPlayerId]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const handleUseFromInventory = async (itemName: string) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/inventory/use`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemName }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({ title: data.error ?? "Error", variant: "destructive" });
        return;
      }
      setInventory(data.inventory ?? []);
      setQuickSlots(data.quickSlots ?? [null, null, null, null]);
      queryClient.invalidateQueries({
        queryKey: getGetPlayerQueryKey(myPlayerId),
      });
      notify({ title: `Used ${itemName}` });
    } catch {
      notify({ title: "Error using item", variant: "destructive" });
    }
  };

  const handleEquipItem = async (itemName: string) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/inventory/equip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemName }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({ title: data.error ?? "Error", variant: "destructive" });
        return;
      }
      setInventory(data.inventory ?? []);
    } catch {}
  };

  const handleAssignSlot = async (slot: number, itemName: string | null) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/quickslot/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot, itemName }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({ title: data.error ?? "Error", variant: "destructive" });
        return;
      }
      setQuickSlots(data.quickSlots ?? [null, null, null, null]);
    } catch {}
  };

  const handleDropItem = async (itemName: string) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/inventory/drop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemName }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({ title: data.error ?? "Error", variant: "destructive" });
        return;
      }
      setInventory(data.inventory ?? []);
      setQuickSlots(data.quickSlots ?? [null, null, null, null]);
    } catch {}
  };

  // ── Bank helpers ──────────────────────────────────────────────────────────
  const syncBankData = (data: {
    bank?: InventoryItem[];
    used?: number;
    capacity?: number;
    upgrades?: number;
    nextCost?: number | null;
    inventory?: InventoryItem[];
  }) => {
    if (data.bank !== undefined) setBankItems(data.bank);
    if (data.used !== undefined) setBankUsed(data.used);
    if (data.capacity !== undefined) setBankCapacity(data.capacity);
    if (data.upgrades !== undefined) setBankUpgradeCount(data.upgrades);
    if ("nextCost" in data) setBankNextCost(data.nextCost ?? null);
    if (data.inventory !== undefined) setInventory(data.inventory);
  };

  // ── Bank ─────────────────────────────────────────────────────────────────
  const fetchBank = async () => {
    if (!myPlayerId) return;
    setBankLoading(true);
    try {
      const res = await fetch(`/api/player/${myPlayerId}/bank`);
      const data = await res.json();
      syncBankData(data);
    } catch {
    } finally {
      setBankLoading(false);
    }
  };

  const handleOpenBank = () => {
    fetchBank();
    setBankOpen(true);
  };

  const handleDeposit = async (itemName: string, quantity: number) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/bank/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemName, quantity }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Deposit failed",
          variant: "destructive",
        });
        return;
      }
      syncBankData(data);
    } catch {}
  };

  const handleWithdraw = async (itemName: string, quantity: number) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/bank/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemName, quantity }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Withdraw failed",
          variant: "destructive",
        });
        return;
      }
      syncBankData(data);
    } catch {}
  };

  const handleBankUpgrade = async () => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/bank/upgrade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Upgrade failed",
          variant: "destructive",
        });
        return;
      }
      notify({ title: `Bank upgraded! Capacity: ${data.capacity} slots` });
      syncBankData(data);
      refreshGameState();
    } catch {}
  };

  // ── Auction House ─────────────────────────────────────────────────────────
  const fetchAuction = async () => {
    setAuctionLoading(true);
    try {
      const res = await fetch("/api/auction/listings");
      const data = await res.json();
      setAuctionListings(data.listings ?? []);
    } catch {
    } finally {
      setAuctionLoading(false);
    }
  };

  const handleOpenAuction = () => {
    fetchAuction();
    setAuctionOpen(true);
  };

  const handleBuyListing = async (listingId: number) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/auction/${listingId}/buy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: myPlayerId }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Purchase failed",
          variant: "destructive",
        });
        return;
      }
      notify({ title: "Item purchased!" });
      fetchAuction();
      refreshGameState();
    } catch {}
  };

  const handleListItem = async () => {
    if (!myPlayerId || !auctionSellItem) return;
    const price = parseInt(auctionSellPrice, 10);
    const qty = parseInt(auctionSellQty, 10);
    if (isNaN(price) || price < 1 || isNaN(qty) || qty < 1) {
      notify({ title: "Invalid price or quantity", variant: "destructive" });
      return;
    }
    try {
      const res = await fetch("/api/auction/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: myPlayerId,
          itemName: auctionSellItem,
          quantity: qty,
          price,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Listing failed",
          variant: "destructive",
        });
        return;
      }
      notify({ title: "Item listed on Auction House!" });
      setAuctionSellItem("");
      setAuctionSellQty("1");
      setAuctionSellPrice("");
      setInventory(data.inventory ?? []);
      fetchAuction();
    } catch {}
  };

  const handleCancelListing = async (listingId: number) => {
    if (!myPlayerId) return;
    try {
      const res = await fetch(`/api/auction/${listingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: myPlayerId }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({
          title: data.error ?? "Cancel failed",
          variant: "destructive",
        });
        return;
      }
      notify({ title: "Listing cancelled" });
      refreshGameState();
      fetchAuction();
    } catch {}
  };

  const handleUseQuickSlot = async (slot: number) => {
    if (!myPlayerId) return;
    const qs = quickSlots[slot];
    if (!qs) return;
    try {
      const res = await fetch(`/api/player/${myPlayerId}/quickslot/use`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify({ title: data.error ?? "Error", variant: "destructive" });
        return;
      }
      setInventory(data.inventory ?? []);
      setQuickSlots(data.quickSlots ?? [null, null, null, null]);
      queryClient.invalidateQueries({
        queryKey: getGetPlayerQueryKey(myPlayerId),
      });
      notify({ title: `Used ${qs.itemName}` });
    } catch {}
  };

  useEffect(() => {
    if (!myPlayerId) return;
    const AFK_MS = 5 * 60 * 1000;
    lastActivityRef.current = Date.now(); // reset timer fresh on login
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };
    document.addEventListener("pointerdown", onActivity);
    const interval = setInterval(() => {
      const idle = Date.now() - lastActivityRef.current;
      console.log(`[AFK] idle ${Math.floor(idle / 1000)}s / ${AFK_MS / 1000}s`);
      if (idle >= AFK_MS) {
        // Clear immediately — prevents re-firing while React processes the re-render
        clearInterval(interval);
        console.log("[AFK] Logging out player due to inactivity");
        // Guard notify in try/catch — a stale closure throw must never block the logout
        try {
          notify({
            title: "Logged out",
            description: "You were inactive for 5 minutes.",
          });
        } catch (_) {}
        handleRespawnRef.current();
      }
    }, 30_000);
    return () => {
      document.removeEventListener("pointerdown", onActivity);
      clearInterval(interval);
    };
  }, [myPlayerId]);

  if (myPlayerId !== null && isPlayerLoading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background">
        <p className="animate-pulse font-serif text-xl text-muted-foreground">
          Unfurling map...
        </p>
      </div>
    );
  }

  if (myPlayerId === null || playerError || !player) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4 bg-background">
        <Card className="w-full max-w-sm border-border bg-card">
          <CardHeader>
            <CardTitle className="text-3xl text-center text-primary font-serif">
              DiceXP
            </CardTitle>
            <p className="text-center text-muted-foreground text-sm mt-1">
              A world of many adventurers
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePlayer} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Adventurer Name
                </label>
                <Input
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Enter your name..."
                  className="bg-background border-border text-foreground h-12 text-base"
                  disabled={createPlayerMutation.isPending}
                  autoFocus
                />
              </div>
              {showAdminCode ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Moderator Code (optional)
                  </label>
                  <Input
                    value={adminCode}
                    onChange={(e) => setAdminCode(e.target.value)}
                    placeholder="Enter code..."
                    type="password"
                    className="bg-background border-border text-foreground h-10 text-sm"
                    disabled={createPlayerMutation.isPending}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="text-xs text-muted-foreground/40 hover:text-muted-foreground transition-colors"
                  onClick={() => setShowAdminCode(true)}
                >
                  I am a moderator
                </button>
              )}
              <Button
                type="submit"
                className="w-full h-14 text-base"
                disabled={createPlayerMutation.isPending || !playerName.trim()}
              >
                {createPlayerMutation.isPending
                  ? "Creating..."
                  : "Begin Journey"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const serverWorld =
    (player as unknown as { world: string }).world ?? "wilderness";
  // Keep ref in sync so async callbacks (fetchWorldState) always see the current world
  serverWorldRef.current = serverWorld;
  // During fade-out the screen hasn't gone black yet — block inHousing from becoming
  // true so the Town UI doesn't render underneath the (still-visible) wilderness
  const playerWorld =
    stormPhase === "fading-out" ? "wilderness" : (worldOverride ?? serverWorld);
  const inHousing = playerWorld === "housing";
  const inDungeon = player.dungeonReturnX !== null;
  const MAP_SIZE = 7;
  const HALF_MAP = Math.floor(MAP_SIZE / 2);

  const tileMap = new Map<string, string>();
  for (const t of tiles ?? []) {
    tileMap.set(`${t.x},${t.y}`, t.tileType);
  }

  const surfaceX = player.x;
  const surfaceY = inDungeon ? (player.dungeonReturnY ?? player.y) : player.y;
  const isOnDungeonTile =
    !inDungeon &&
    !inHousing &&
    tileMap.get(`${surfaceX},${surfaceY}`) === "dungeon";
  const isOnBankTile =
    inHousing && player.x === BANK_TILE.x && player.y === BANK_TILE.y;
  const isOnAuctionTile =
    inHousing && player.x === AUCTION_TILE.x && player.y === AUCTION_TILE.y;

  const otherPlayers = (allPlayers ?? []).filter((p) => p.id !== myPlayerId);
  const playersAtMyPosition = otherPlayers.filter(
    (p) => p.x === player.x && p.y === player.y,
  );
  const enemiesAtMyPosition = (spawnedEnemies ?? []).filter(
    (e) => e.x === player.x && e.y === player.y,
  );

  const isModerator = player.role === "moderator";
  const canMoveNow =
    isModerator || (stepsLeft > 0 && !moveMutation.isPending && !isCooldown);
  const effectiveSideTab =
    !inHousing && sideTab === "leaderboard" ? "players" : sideTab;
  // Auto-clear PvP selection if target walked off this tile
  const validSelectedPvpTarget =
    selectedPvpTarget &&
    playersAtMyPosition.some((p) => p.id === selectedPvpTarget.id)
      ? selectedPvpTarget
      : null;
  const onlineCount = allPlayers?.length ?? 1;

  const leaderboard = [...(allPlayers ?? [])]
    .sort((a, b) => b.level - a.level || b.xp - a.xp)
    .slice(0, 10);

  const fmtTime = (secs: number) =>
    `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  // Heat-up effect: ramps from 0→1 as wilderness timer drops from 30s→0
  const heatProgress =
    !inHousing &&
    !inDungeon &&
    wildernessSecsLeft > 0 &&
    wildernessSecsLeft <= 30
      ? Math.min(1, 1 - wildernessSecsLeft / 30)
      : 0;

  // Wilderness map bounds from server world-state
  const wildMin = worldState?.wildernessMin ?? 0;
  const wildMax = worldState?.wildernessMax ?? 20;

  const TOWN_MIN = 30;
  const gridSize = inHousing ? 10 : MAP_SIZE;
  const gridStartX = inHousing ? TOWN_MIN : player.x - HALF_MAP;
  const gridStartY = inHousing ? TOWN_MIN : player.y - HALF_MAP;

  const grid = [];
  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const worldX = gridStartX + col;
      const worldY = gridStartY + row;
      const isMe = worldX === player.x && worldY === player.y;

      // Out-of-bounds: wilderness only (housing and dungeon have their own fixed grids)
      const isOutOfBounds =
        !inHousing &&
        !inDungeon &&
        (worldX < wildMin ||
          worldX > wildMax ||
          worldY < wildMin ||
          worldY > wildMax);

      const playersHere = isOutOfBounds
        ? []
        : otherPlayers.filter((p) => p.x === worldX && p.y === worldY);
      const hasEnemyHere =
        !isOutOfBounds &&
        !inHousing &&
        (spawnedEnemies ?? []).some((e) => e.x === worldX && e.y === worldY);

      let bgColor: string;
      if (isOutOfBounds) {
        bgColor = "bg-black/80";
      } else if (inHousing) {
        bgColor = HOUSING_TILE_BG;
      } else if (inDungeon) {
        bgColor = DUNGEON_TILE_BG;
      } else {
        const customTile = tileMap.get(`${worldX},${worldY}`);
        if (customTile) {
          bgColor = TILE_COLORS[customTile] ?? "bg-zinc-800";
        } else {
          const noise = Math.abs((worldX * 13 + worldY * 27) % 3);
          bgColor =
            noise === 0
              ? "bg-[#1f291e]"
              : noise === 1
                ? "bg-[#2d241c]"
                : "bg-zinc-800";
        }
      }

      const clickable = !isOutOfBounds && canMoveNow && !isMe;
      const isBankHere =
        inHousing && worldX === BANK_TILE.x && worldY === BANK_TILE.y;
      const isAuctionHere =
        inHousing && worldX === AUCTION_TILE.x && worldY === AUCTION_TILE.y;

      grid.push(
        <div
          key={`${worldX},${worldY}`}
          onClick={() => handleTileClick(worldX, worldY, isOutOfBounds)}
          className={`aspect-square flex items-center justify-center border ${isOutOfBounds ? "border-black/40 cursor-not-allowed" : "border-border/30"} relative ${bgColor} ${isMe ? (inHousing ? "ring-2 ring-blue-400 z-10" : "ring-2 ring-primary z-10") : ""} ${clickable ? "cursor-pointer hover:brightness-125 active:brightness-150 transition-all" : isOutOfBounds ? "" : "cursor-default"} ${isBankHere ? "ring-1 ring-cyan-500/60" : ""} ${isAuctionHere ? "ring-1 ring-amber-500/60" : ""}`}
        >
          {isMe && (
            <Shield
              className={`w-4 h-4 ${inHousing ? "text-blue-400 fill-blue-400" : "text-primary fill-primary"}`}
            />
          )}
          {!isMe && isBankHere && (
            <span className="text-cyan-400 font-bold text-[10px] leading-none">
              B
            </span>
          )}
          {!isMe && isAuctionHere && (
            <span className="text-amber-400 font-bold text-[10px] leading-none">
              A
            </span>
          )}
          {!isMe && !isBankHere && !isAuctionHere && playersHere.length > 0 && (
            <div className="flex items-center justify-center">
              <User className="w-3 h-3 text-amber-400" />
              {playersHere.length > 1 && (
                <span className="text-[9px] text-amber-400 font-bold">
                  {playersHere.length}
                </span>
              )}
            </div>
          )}
          {!isMe && hasEnemyHere && playersHere.length === 0 && (
            <Skull className="w-3 h-3 text-red-500/70" />
          )}
        </div>,
      );
    }
  }

  const statsBg = inHousing
    ? "bg-blue-950/40 border-blue-900/40"
    : inDungeon
      ? "bg-red-950/50 border-red-900/50"
      : "bg-card border-border";

  return (
    <div className="min-h-[100dvh] flex flex-col max-w-md mx-auto bg-background text-foreground border-x border-border">
      {/* Storm transition overlay — inline style animation so it's never dropped by CSS tooling */}
      {stormPhase !== "idle" && (
        <div
          key={stormPhase}
          style={{
            // Each stormPhase gets a fresh DOM node (key changes) so the browser
            // always starts the animation from scratch with no fill-mode contamination
            // from the previous phase. Inline style bypasses Tailwind class scanning.
            animation:
              stormPhase === "fading-out"
                ? "fadeToBlack 0.7s ease forwards"
                : "fadeFromBlack 0.7s ease forwards",
          }}
          onAnimationEnd={(e) => {
            // Guard: only fire for this div's own animation, not bubbling children
            if (e.target === e.currentTarget) handleOverlayAnimationEnd();
          }}
          className="fixed inset-0 z-[9998] flex flex-col gap-3 items-center justify-center pointer-events-auto bg-black"
        >
          {stormPhase === "fading-out" && (
            <p className="text-white/70 text-base font-serif tracking-widest select-none">
              The wilderness collapses...
            </p>
          )}
        </div>
      )}

      {/* ── Bank Modal ──────────────────────────────────────────────────────── */}
      {bankOpen &&
        (() => {
          const FILTER_TABS = [
            { key: "all" as const, label: "All" },
            { key: "equipment" as const, label: "Equip" },
            { key: "consumable" as const, label: "Use" },
            { key: "resource" as const, label: "Res" },
          ];
          function matchesBankFilter(item: InventoryItem) {
            if (bankFilter === "all") return true;
            if (bankFilter === "equipment")
              return item.type === "weapon" || item.type === "armor";
            return item.type === bankFilter;
          }
          const filterAndSearch = (items: InventoryItem[]) =>
            items.filter(
              (i) =>
                matchesBankFilter(i) &&
                i.itemName.toLowerCase().includes(bankSearch.toLowerCase()),
            );
          const visibleInv = filterAndSearch(inventory);
          const visibleBank = filterAndSearch(bankItems);
          const capPct = Math.min(
            100,
            Math.round((bankUsed / bankCapacity) * 100),
          );
          const capColor =
            capPct >= 90
              ? "bg-red-500"
              : capPct >= 70
                ? "bg-amber-500"
                : "bg-cyan-500";
          return (
            <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
              {/* Header */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-cyan-950/80 border-b border-cyan-800/50 backdrop-blur-sm shrink-0">
                <h2 className="font-serif text-lg text-cyan-300">Bank</h2>
                <button
                  onClick={() => setBankOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Search + Filters */}
              <div className="px-3 pt-3 pb-2 space-y-2 shrink-0">
                <Input
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Search items…"
                  className="h-8 text-sm"
                />
                <div className="flex gap-1">
                  {FILTER_TABS.map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setBankFilter(key)}
                      className={`flex-1 py-1.5 rounded-md text-[11px] font-medium transition-colors border
                      ${
                        bankFilter === key
                          ? "bg-cyan-900/40 border-cyan-600/50 text-cyan-300"
                          : "border-border/30 text-muted-foreground/60 hover:text-foreground hover:border-border/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-4">
                {bankLoading ? (
                  <p className="text-center text-muted-foreground py-8">
                    Loading…
                  </p>
                ) : (
                  <>
                    {/* Inventory → Deposit */}
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        Inventory{" "}
                        <span className="text-muted-foreground/50 font-normal">
                          ({inventory.length}/{30})
                        </span>
                      </p>
                      {visibleInv.length === 0 ? (
                        <p className="text-xs text-muted-foreground/50 italic">
                          {inventory.length === 0
                            ? "Nothing to deposit."
                            : "No items match."}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {visibleInv.map((item) => (
                            <div
                              key={item.itemName}
                              className="flex items-center justify-between bg-muted/30 rounded-md px-3 py-2 border border-border/40"
                            >
                              <div>
                                <span
                                  className={`text-sm font-medium ${RARITY_COLORS[item.rarity]}`}
                                >
                                  {item.itemName}
                                </span>
                                <span className="text-xs text-muted-foreground ml-2">
                                  ×{item.quantity}
                                </span>
                              </div>
                              <Button
                                size="sm"
                                className="h-7 text-xs bg-cyan-900 hover:bg-cyan-800 text-cyan-100 border border-cyan-700/40"
                                onClick={() => handleDeposit(item.itemName, 1)}
                                disabled={
                                  bankUsed >= bankCapacity &&
                                  !bankItems.some(
                                    (b) => b.itemName === item.itemName,
                                  )
                                }
                              >
                                Deposit
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Bank storage → Withdraw */}
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        Bank Storage{" "}
                        <span className="text-muted-foreground/50 font-normal">
                          ({bankUsed}/{bankCapacity})
                        </span>
                      </p>
                      {visibleBank.length === 0 ? (
                        <p className="text-xs text-muted-foreground/50 italic">
                          {bankItems.length === 0
                            ? "Bank is empty."
                            : "No items match."}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {visibleBank.map((item) => (
                            <div
                              key={item.itemName}
                              className="flex items-center justify-between bg-cyan-950/20 rounded-md px-3 py-2 border border-cyan-800/30"
                            >
                              <div>
                                <span
                                  className={`text-sm font-medium ${RARITY_COLORS[item.rarity]}`}
                                >
                                  {item.itemName}
                                </span>
                                <span className="text-xs text-muted-foreground ml-2">
                                  ×{item.quantity}
                                </span>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs border-cyan-700/40 text-cyan-400 hover:bg-cyan-950/40"
                                onClick={() => handleWithdraw(item.itemName, 1)}
                              >
                                Withdraw
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Footer: capacity + upgrade */}
              <div className="shrink-0 border-t border-cyan-900/40 px-3 py-3 bg-cyan-950/20 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Storage:{" "}
                    <span className="text-cyan-300 font-medium">
                      {bankUsed} / {bankCapacity}
                    </span>{" "}
                    slots
                  </span>
                  {bankNextCost !== null ? (
                    <span>
                      Next upgrade:{" "}
                      <span className="text-amber-400 font-medium">
                        {bankNextCost.toLocaleString()}g
                      </span>
                    </span>
                  ) : (
                    <span className="text-cyan-400/60">Max level</span>
                  )}
                </div>
                <div className="w-full h-1.5 bg-muted/30 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${capColor}`}
                    style={{ width: `${capPct}%` }}
                  />
                </div>
                {bankNextCost !== null && (
                  <Button
                    size="sm"
                    className="w-full h-9 bg-cyan-900 hover:bg-cyan-800 text-cyan-100 border border-cyan-700/40 text-xs"
                    onClick={handleBankUpgrade}
                    disabled={(player?.gold ?? 0) < bankNextCost}
                  >
                    Upgrade Storage (+20% capacity) ·{" "}
                    {bankNextCost.toLocaleString()}g
                  </Button>
                )}
              </div>
            </div>
          );
        })()}

      {/* ── Auction House Modal ──────────────────────────────────────────────── */}
      {auctionOpen &&
        (() => {
          const AH_FILTER_TABS = [
            { key: "all" as const, label: "All" },
            { key: "equipment" as const, label: "Equip" },
            { key: "consumable" as const, label: "Use" },
            { key: "resource" as const, label: "Res" },
          ];
          function matchesAuctionFilter(rarity: string, type: string) {
            if (auctionFilter === "all") return true;
            if (auctionFilter === "equipment")
              return type === "weapon" || type === "armor";
            return type === auctionFilter;
          }
          const visibleListings = auctionListings.filter((l) => {
            const type = (l.itemData as InventoryItem | null)?.type ?? "";
            const rarity = (l.itemData as InventoryItem | null)?.rarity ?? "";
            return (
              matchesAuctionFilter(rarity, type) &&
              l.itemName.toLowerCase().includes(auctionSearch.toLowerCase())
            );
          });
          return (
            <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
              {/* Header */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-amber-950/80 border-b border-amber-800/50 backdrop-blur-sm shrink-0">
                <h2 className="font-serif text-lg text-amber-300">
                  Auction House
                </h2>
                <button
                  onClick={() => setAuctionOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* List an Item */}
              <div className="px-3 pt-3 pb-2 shrink-0 space-y-2 border-b border-border/40">
                <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                  List an Item
                </p>
                <select
                  value={auctionSellItem}
                  onChange={(e) => setAuctionSellItem(e.target.value)}
                  className="w-full bg-background border border-border/60 rounded px-2 py-1.5 text-sm text-foreground"
                >
                  <option value="">Select item…</option>
                  {inventory.map((item) => (
                    <option key={item.itemName} value={item.itemName}>
                      {item.itemName} (×{item.quantity})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={1}
                    value={auctionSellQty}
                    onChange={(e) => setAuctionSellQty(e.target.value)}
                    placeholder="Qty"
                    className="w-20 h-8 text-sm"
                  />
                  <Input
                    type="number"
                    min={1}
                    value={auctionSellPrice}
                    onChange={(e) => setAuctionSellPrice(e.target.value)}
                    placeholder="Price (gold)"
                    className="flex-1 h-8 text-sm"
                  />
                  <Button
                    size="sm"
                    className="h-8 bg-amber-800 hover:bg-amber-700 text-amber-100 border border-amber-600/40 text-xs whitespace-nowrap"
                    onClick={handleListItem}
                    disabled={!auctionSellItem || !auctionSellPrice}
                  >
                    List
                  </Button>
                </div>
              </div>

              {/* Search + Filters */}
              <div className="px-3 pt-2 pb-2 space-y-2 shrink-0">
                <div className="flex items-center gap-2">
                  <Input
                    value={auctionSearch}
                    onChange={(e) => setAuctionSearch(e.target.value)}
                    placeholder="Search listings…"
                    className="h-8 text-sm flex-1"
                  />
                  <button
                    onClick={fetchAuction}
                    className="text-xs text-amber-400 hover:text-amber-300 whitespace-nowrap"
                  >
                    Refresh
                  </button>
                </div>
                <div className="flex gap-1">
                  {AH_FILTER_TABS.map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setAuctionFilter(key)}
                      className={`flex-1 py-1.5 rounded-md text-[11px] font-medium transition-colors border
                      ${
                        auctionFilter === key
                          ? "bg-amber-900/40 border-amber-600/50 text-amber-300"
                          : "border-border/30 text-muted-foreground/60 hover:text-foreground hover:border-border/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Listings */}
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
                {auctionLoading ? (
                  <p className="text-center text-muted-foreground py-6">
                    Loading…
                  </p>
                ) : visibleListings.length === 0 ? (
                  <p className="text-xs text-muted-foreground/50 italic py-4">
                    {auctionListings.length === 0
                      ? "No listings yet."
                      : "No listings match."}
                  </p>
                ) : (
                  visibleListings.map((listing) => {
                    const isOwn = listing.sellerId === myPlayerId;
                    const itemRarity =
                      (listing.itemData as InventoryItem | null)?.rarity ??
                      "common";
                    return (
                      <div
                        key={listing.id}
                        className="flex items-center justify-between bg-muted/30 rounded-md px-3 py-2 border border-border/40"
                      >
                        <div className="min-w-0 flex-1">
                          <span
                            className={`text-sm font-medium ${RARITY_COLORS[itemRarity]}`}
                          >
                            {listing.itemName}
                          </span>
                          <span className="text-xs text-muted-foreground ml-2">
                            ×{listing.quantity}
                          </span>
                          <div className="text-xs text-muted-foreground">
                            {listing.sellerName} ·{" "}
                            <span className="text-amber-400 font-medium">
                              {listing.price.toLocaleString()}g
                            </span>
                          </div>
                        </div>
                        {isOwn ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-red-700/40 text-red-400 hover:bg-red-950/30 ml-2 shrink-0"
                            onClick={() => handleCancelListing(listing.id)}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            className="h-7 text-xs bg-amber-900 hover:bg-amber-800 text-amber-100 border border-amber-700/40 ml-2 shrink-0"
                            onClick={() => handleBuyListing(listing.id)}
                            disabled={(player?.gold ?? 0) < listing.price}
                          >
                            Buy
                          </Button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })()}

      {/* Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <Card className="w-72 border-border bg-card mx-4 shadow-2xl">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-serif text-primary flex items-center justify-between">
                <span>Settings</span>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex items-center justify-between py-1">
                <div className="flex items-center gap-2">
                  {notificationsDisabled ? (
                    <BellOff className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <Bell className="w-4 h-4 text-emerald-400" />
                  )}
                  <span className="text-sm text-foreground">Notifications</span>
                </div>
                <button
                  onClick={toggleNotifications}
                  className={`relative w-12 h-6 rounded-full transition-colors ${notificationsDisabled ? "bg-zinc-700" : "bg-emerald-600"}`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${notificationsDisabled ? "translate-x-0" : "translate-x-6"}`}
                  />
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                {notificationsDisabled
                  ? "Notifications are off"
                  : "Notifications are on"}
              </p>
              <div className="pt-2 border-t border-border">
                <button
                  className="text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors underline-offset-2 hover:underline"
                  onClick={() => {
                    setSettingsOpen(false);
                    handleRespawn();
                  }}
                >
                  Switch character
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Stats Bar */}
      <div className={`p-3 border-b sticky top-0 z-20 ${statsBg}`}>
        <div className="flex justify-between items-center mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="font-serif text-base text-primary truncate">
              {player.name}
            </h2>
            {isModerator && (
              <span className="text-[9px] font-bold text-violet-400 bg-violet-950/50 border border-violet-700/40 px-1 py-0.5 rounded shrink-0">
                MOD
              </span>
            )}
            {inDungeon && (
              <span className="text-[9px] font-bold text-red-400 bg-red-950/50 border border-red-700/40 px-1 py-0.5 rounded shrink-0">
                DUNGEON
              </span>
            )}
            {inHousing && (
              <span className="text-[9px] font-bold text-blue-400 bg-blue-950/50 border border-blue-700/40 px-1 py-0.5 rounded shrink-0">
                TOWN
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5 text-xs shrink-0">
            <span className="flex items-center gap-1 text-emerald-400">
              <Sparkles className="w-3 h-3" /> Lvl {player.level}
            </span>
            <span className="flex items-center gap-1 text-primary">
              <Coins className="w-3 h-3" /> {player.gold}
            </span>
            <button
              onClick={() => setSettingsOpen(true)}
              className="text-muted-foreground hover:text-foreground transition-colors p-1 -mr-1"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Heart className="w-3 h-3 text-red-500 fill-red-500 shrink-0" />
          <Progress
            value={(player.hp / player.maxHp) * 100}
            className="h-2 flex-1 [&>div]:bg-red-500"
          />
          <span className="text-xs text-red-400 shrink-0">
            {player.hp}/{player.maxHp}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
          <Progress
            value={player.xp % 100}
            className="h-1.5 flex-1 [&>div]:bg-emerald-500"
          />
          <span className="text-xs text-emerald-500 shrink-0">
            {player.xp} XP
          </span>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* World Info Banner */}
        <div
          className={`flex items-center justify-between py-1.5 px-3 rounded-lg border ${inHousing ? "bg-blue-950/20 border-blue-800/40" : "bg-muted/20 border-border/50"}`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${inHousing ? "bg-blue-400" : "bg-emerald-500"}`}
            />
            <span className="text-xs text-muted-foreground">
              <span
                className={`font-semibold ${inHousing ? "text-blue-400" : "text-emerald-400"}`}
              >
                {onlineCount}
              </span>{" "}
              players online
            </span>
          </div>
          {!inHousing && worldState && (
            <span
              className={`text-xs font-mono ${wildernessSecsLeft <= 15 ? "text-red-400 animate-pulse" : "text-orange-400"}`}
            >
              🌪 {fmtTime(wildernessSecsLeft)}
            </span>
          )}
        </div>

        {/* Map */}
        <Card
          className={`overflow-hidden relative ${inHousing ? "border-blue-800/40 bg-blue-950/10" : inDungeon ? "border-red-800/50 bg-red-950/10" : "bg-card border-border"}`}
          style={
            heatProgress > 0
              ? {
                  borderColor: `rgba(220, 38, 38, ${0.3 + heatProgress * 0.7})`,
                  transition: "border-color 0.3s linear",
                }
              : undefined
          }
        >
          {/* Heat-up overlay — red tint that intensifies as the timer drops toward 0 */}
          {heatProgress > 0 && (
            <div
              className={`absolute inset-0 pointer-events-none z-10 ${wildernessSecsLeft < 10 ? "animate-heat-glow" : ""}`}
              style={{
                backgroundColor: `rgba(180, 20, 20, ${heatProgress * 0.22})`,
                transition: "background-color 0.3s linear",
              }}
            />
          )}
          <CardHeader
            className={`py-2 px-3 border-b ${inHousing ? "bg-blue-950/30 border-blue-900/40" : inDungeon ? "bg-red-950/30 border-red-900/40" : "bg-muted/30 border-border"}`}
          >
            <CardTitle className="text-xs font-medium flex justify-between items-center">
              <span
                className={
                  inHousing
                    ? "text-blue-400 font-serif"
                    : inDungeon
                      ? "text-red-400 font-serif"
                      : ""
                }
              >
                {inHousing
                  ? "Nexus"
                  : inDungeon
                    ? "⚔ Dungeon Level"
                    : "World Map"}
              </span>
              <span className="font-mono text-muted-foreground">
                [{player.x}, {inDungeon ? player.y - DUNGEON_OFFSET : player.y}]
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-2">
            <div
              className={`grid ${inHousing ? "grid-cols-10" : "grid-cols-7"} gap-0.5 w-full`}
            >
              {grid}
            </div>
          </CardContent>

          {isOnDungeonTile && !encounter?.hasEnemy && (
            <div className="px-3 pb-3">
              <Button
                className="w-full h-12 bg-red-900 hover:bg-red-800 text-red-100 border border-red-700/50 font-serif text-sm"
                onClick={handleEnterDungeon}
                disabled={enterDungeonMutation.isPending}
              >
                <DoorOpen className="w-4 h-4 mr-2" />
                Enter Dungeon
              </Button>
            </div>
          )}
          {inDungeon && !encounter?.hasEnemy && (
            <div className="px-3 pb-3">
              <Button
                variant="outline"
                className="w-full h-12 border-red-700/40 text-red-400 hover:bg-red-950/30 font-serif text-sm"
                onClick={handleExitDungeon}
                disabled={exitDungeonMutation.isPending}
              >
                <DoorClosed className="w-4 h-4 mr-2" />
                Exit Dungeon
              </Button>
            </div>
          )}

          {isOnBankTile && (
            <div className="px-3 pb-3">
              <Button
                className="w-full h-12 bg-cyan-900 hover:bg-cyan-800 text-cyan-100 border border-cyan-700/50 font-serif text-sm"
                onClick={handleOpenBank}
              >
                Open Bank
              </Button>
            </div>
          )}

          {isOnAuctionTile && (
            <div className="px-3 pb-3">
              <Button
                className="w-full h-12 bg-amber-900 hover:bg-amber-800 text-amber-100 border border-amber-700/50 font-serif text-sm"
                onClick={handleOpenAuction}
              >
                Open Auction House
              </Button>
            </div>
          )}

          {!inDungeon && !inHousing && (tiles ?? []).length > 0 && (
            <div className="px-3 pb-2 flex gap-3 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-900/60 inline-block" />
                City
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1f291e] inline-block" />
                Wilderness
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-950/80 inline-block" />
                Dungeon
              </span>
            </div>
          )}
        </Card>

        {/* Potion · Home · Dice — single aligned row */}
        <div className="flex gap-2 items-stretch">
          {/* Potion — flex-1, charge-based ability */}
          <div className="flex-1 relative">
            <Button
              variant="outline"
              className="w-full h-14 flex-col gap-0.5 relative"
              disabled={player.potionCharges <= 0 || player.hp >= player.maxHp}
              onClick={handleUsePotion}
            >
              <Heart className="w-5 h-5 text-red-500" />
              <span className="text-[10px] text-muted-foreground">Potion</span>
              <span className="absolute -top-1.5 -right-1.5 bg-primary text-primary-foreground text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-background">
                {player.potionCharges}
              </span>
            </Button>
            {/* Cooldown ring — only visible while recharging */}
            {player.potionCharges < POTION_MAX_CHARGES && (
              <svg
                className="absolute pointer-events-none"
                style={{
                  width: 58,
                  height: 58,
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%,-50%) rotate(-90deg)",
                }}
                viewBox="0 0 58 58"
              >
                <circle
                  cx="29"
                  cy="29"
                  r="26"
                  fill="none"
                  stroke="rgb(239 68 68 / 0.15)"
                  strokeWidth="3"
                />
                <circle
                  cx="29"
                  cy="29"
                  r="26"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 26}
                  strokeDashoffset={(1 - chargeProgress) * 2 * Math.PI * 26}
                  style={{ transition: "stroke-dashoffset 0.25s linear" }}
                />
              </svg>
            )}
          </div>

          {/* Home / Wilderness / Cancel — same element, same size always */}
          {!inDungeon && (
            <Button
              variant="outline"
              className={`flex-1 h-14 flex-col gap-0.5 ${
                returnHomeCountdown !== null
                  ? "border-orange-700/40 text-orange-300 bg-orange-950/30 hover:bg-orange-950/50"
                  : inHousing
                    ? "bg-amber-800/80 hover:bg-amber-700/80 text-amber-100 border-amber-600/40"
                    : "border-blue-700/40 text-blue-400 hover:bg-blue-950/20"
              }`}
              disabled={
                inHousing && !returnHomeCountdown && !!encounter?.hasEnemy
              }
              onClick={
                returnHomeCountdown !== null
                  ? handleCancelReturnHome
                  : inHousing
                    ? handleEnterWilderness
                    : handleReturnHome
              }
            >
              {returnHomeCountdown !== null ? (
                <>
                  <span className="text-xs font-mono font-bold leading-none">
                    {returnHomeCountdown}s
                  </span>
                  <span className="text-[10px] leading-none">cancel</span>
                </>
              ) : inHousing ? (
                <>
                  <Swords className="w-4 h-4" />
                  <span className="text-[10px]">Wilderness</span>
                </>
              ) : (
                <>
                  <Home className="w-4 h-4" />
                  <span className="text-[10px]">Home</span>
                </>
              )}
            </Button>
          )}

          {/* Bag — flex-1 */}
          <Button
            variant="outline"
            className="flex-1 h-14 flex-col gap-0.5 relative border-emerald-800/40 text-emerald-400 hover:bg-emerald-950/20"
            onClick={() => setBagOpen(true)}
          >
            <Package className="w-5 h-5" />
            <span className="text-[10px]">Bag</span>
            {inventory.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-emerald-700 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-background">
                {inventory.length}
              </span>
            )}
          </Button>

          {/* Dice — flex-[2], fixed layout, no dynamic text inside */}
          <Button
            variant={
              stepsLeft > 0 ? "outline" : isCooldown ? "outline" : "secondary"
            }
            className={`flex-[2] h-14 flex-col gap-0.5 ${isRolling ? "animate-pulse" : ""} ${isCooldown ? "border-orange-600/60 text-orange-400" : ""}`}
            onClick={handleRollDice}
            disabled={isRolling || stepsLeft > 0 || isCooldown}
          >
            {stepsLeft > 0 ? (
              <span className="text-2xl font-bold leading-none tabular-nums">
                {stepsLeft}
              </span>
            ) : (
              <Dices
                className={`w-6 h-6 ${isRolling ? "animate-spin" : isCooldown ? "animate-pulse text-orange-400" : ""}`}
              />
            )}
          </Button>
        </div>

        {/* Quickslots — directly below button row */}
        <div className="flex gap-1.5 mt-2">
          {quickSlots.map((qs, i) => {
            const item = qs
              ? inventory.find((it) => it.itemName === qs.itemName)
              : null;
            return (
              <button
                key={i}
                onClick={() =>
                  item?.type === "consumable" && handleUseQuickSlot(i)
                }
                className={`flex-1 h-11 rounded border flex flex-col items-center justify-center relative transition-colors
                  ${item ? "border-primary/30 bg-primary/10 hover:bg-primary/20 active:scale-95" : "border-dashed border-border/30 bg-muted/5"}`}
              >
                {item ? (
                  <>
                    <span
                      className={`font-medium leading-tight px-0.5 text-center w-full truncate text-[9px] ${RARITY_COLORS[item.rarity]}`}
                    >
                      {item.itemName.length > 9
                        ? item.itemName.slice(0, 8) + "…"
                        : item.itemName}
                    </span>
                    {item.quantity > 1 && (
                      <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-background">
                        {item.quantity}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground/20 text-sm">+</span>
                )}
                <span className="text-[8px] text-muted-foreground/30 absolute bottom-0.5">
                  Q{i + 1}
                </span>
              </button>
            );
          })}
        </div>

        {/* Cancel auto-walk — only visible when walking, collapses otherwise */}
        {isAutoWalking && (
          <div className="flex justify-center mt-1">
            <button
              onClick={cancelAutoWalk}
              className="text-[11px] font-mono text-destructive/70 hover:text-destructive underline underline-offset-2 transition-colors"
            >
              cancel walk
            </button>
          </div>
        )}

        {/* Tabs: Players / Monsters (wilderness) / Board (town) — always visible */}
        <Card className="border-border bg-card">
          <CardHeader className="py-0 px-0">
            <div className="flex border-b border-border">
              <button
                className={`flex-1 py-3 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${effectiveSideTab === "players" ? "text-amber-400 border-b-2 border-amber-400 -mb-px" : "text-muted-foreground"}`}
                onClick={() => setSideTab("players")}
              >
                <Users className="w-3.5 h-3.5" /> Players (
                {playersAtMyPosition.length})
              </button>
              {!inHousing && (
                <button
                  className={`flex-1 py-3 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${effectiveSideTab === "monsters" ? "text-red-400 border-b-2 border-red-400 -mb-px" : "text-muted-foreground"}`}
                  onClick={() => setSideTab("monsters")}
                >
                  <Skull className="w-3.5 h-3.5" /> Monsters (
                  {enemiesAtMyPosition.length})
                </button>
              )}
              {inHousing && (
                <button
                  className={`flex-1 py-3 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${effectiveSideTab === "leaderboard" ? "text-yellow-400 border-b-2 border-yellow-400 -mb-px" : "text-muted-foreground"}`}
                  onClick={() => setSideTab("leaderboard")}
                >
                  <Trophy className="w-3.5 h-3.5" /> Board
                </button>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-3">
            {effectiveSideTab === "players" && (
              <>
                {playersAtMyPosition.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-3">
                    No other adventurers here
                  </p>
                ) : (
                  <div className="space-y-2">
                    {playersAtMyPosition.map((p) => (
                      <button
                        key={p.id}
                        className={`w-full text-left rounded p-1.5 transition-colors ${validSelectedPvpTarget?.id === p.id ? "bg-red-950/40 ring-1 ring-red-700/50" : "hover:bg-muted/20"}`}
                        onClick={() =>
                          !inHousing &&
                          setSelectedPvpTarget(
                            validSelectedPvpTarget?.id === p.id
                              ? null
                              : { id: p.id, name: p.name },
                          )
                        }
                      >
                        <div className="flex justify-between text-xs mb-0.5">
                          <span className="text-amber-300 font-medium truncate">
                            {p.name}
                          </span>
                          <span className="text-muted-foreground shrink-0">
                            Lvl {p.level}
                          </span>
                        </div>
                        <Progress
                          value={(p.hp / p.maxHp) * 100}
                          className="h-1.5 [&>div]:bg-red-500"
                        />
                      </button>
                    ))}
                    {!inHousing && validSelectedPvpTarget && (
                      <Button
                        variant="destructive"
                        className="w-full h-11 text-sm gap-2"
                        onClick={() => {
                          handleAttackPlayer(
                            validSelectedPvpTarget.id,
                            validSelectedPvpTarget.name,
                          );
                        }}
                        disabled={attackPlayerMutation.isPending}
                      >
                        <Swords className="w-4 h-4" />
                        Fight {validSelectedPvpTarget.name}
                      </Button>
                    )}
                    {!inHousing && !validSelectedPvpTarget && (
                      <p className="text-[10px] text-muted-foreground text-center pt-1">
                        Tap a player to select, then Fight
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
            {effectiveSideTab === "monsters" && !inHousing && (
              <div className="space-y-2">
                {/* Active encounter — enemy info + Attack button */}
                {encounter?.hasEnemy && encounter.enemy && (
                  <>
                    <div className="rounded border border-red-800/40 bg-red-950/20 p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-red-400 font-serif flex items-center gap-1.5">
                          <Sword className="w-3 h-3" /> {encounter.enemy.name}
                          {inDungeon && (
                            <span className="text-[10px] text-red-500 font-sans">
                              (dungeon)
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground">
                          Lvl {encounter.enemy.level}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-red-400 shrink-0">
                          HP
                        </span>
                        <Progress
                          value={
                            (encounter.enemy.hp / encounter.enemy.maxHp) * 100
                          }
                          className="h-2 flex-1 [&>div]:bg-red-500"
                        />
                        <span className="text-xs text-red-400 shrink-0">
                          {encounter.enemy.hp}/{encounter.enemy.maxHp}
                        </span>
                      </div>
                      {combatLog.length > 0 && (
                        <div className="bg-background/60 rounded border border-border p-1.5 space-y-0.5 max-h-16 overflow-y-auto">
                          {combatLog.map((log, i) => (
                            <p
                              key={i}
                              className={`text-xs font-mono ${i === 0 ? "text-foreground" : "text-muted-foreground opacity-60"}`}
                            >
                              {log}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                    {/* Fight button — sole way to attack the active monster */}
                    <Button
                      variant="destructive"
                      className="w-full h-11 text-sm gap-2"
                      onClick={handleAttackMonster}
                      disabled={attackMutation.isPending}
                    >
                      <Crosshair className="w-4 h-4" />
                      Fight {encounter.enemy.name}
                    </Button>
                  </>
                )}
                {/* Post-combat log */}
                {!encounter?.hasEnemy && combatLog.length > 0 && (
                  <div className="bg-card rounded border border-border p-2 space-y-1 max-h-16 overflow-y-auto">
                    {combatLog.map((log, i) => (
                      <p
                        key={i}
                        className={`text-xs font-mono ${i === 0 ? "text-foreground" : "text-muted-foreground opacity-60"}`}
                      >
                        {log}
                      </p>
                    ))}
                  </div>
                )}
                {/* Spawned enemies — only when no active encounter */}
                {!encounter?.hasEnemy &&
                  (enemiesAtMyPosition.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-3">
                      No monsters here
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {enemiesAtMyPosition.map((e) => (
                        <div key={e.id} className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between text-xs">
                              <span className="text-red-300 font-medium flex items-center gap-1">
                                <Skull className="w-3 h-3" /> {e.name}
                              </span>
                              <span className="text-muted-foreground shrink-0">
                                Lvl {e.level} · HP {e.level * 30}
                              </span>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-11 px-4 shrink-0 text-xs bg-red-900 hover:bg-red-800"
                            onClick={handleEngageMonster}
                          >
                            <Sword className="w-3 h-3 mr-1" /> Fight!
                          </Button>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            )}
            {effectiveSideTab === "leaderboard" && (
              <>
                {leaderboard.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-3">
                    No adventurers yet
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {leaderboard.map((p, i) => (
                      <div key={p.id} className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold w-5 text-center shrink-0 ${i === 0 ? "text-yellow-400" : i === 1 ? "text-zinc-300" : i === 2 ? "text-amber-600" : "text-muted-foreground"}`}
                        >
                          {i + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between text-xs">
                            <span
                              className={`font-medium truncate ${p.id === myPlayerId ? "text-primary" : "text-foreground"}`}
                            >
                              {p.name}
                            </span>
                            <span className="text-muted-foreground shrink-0 ml-1">
                              Lvl {p.level}
                            </span>
                          </div>
                          <Progress
                            value={(p.hp / p.maxHp) * 100}
                            className="h-1 mt-0.5 [&>div]:bg-emerald-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Admin Panel */}
      {isModerator && (
        <AdminPanel
          playerId={player.id}
          currentX={player.x}
          currentY={player.y}
          onWorldChanged={refreshWorld}
        />
      )}

      {/* Bag Overlay */}
      {bagOpen && (
        <BagMenu
          inventory={inventory}
          quickSlots={quickSlots}
          onClose={() => setBagOpen(false)}
          onUse={handleUseFromInventory}
          onEquip={handleEquipItem}
          onAssignSlot={handleAssignSlot}
          onDrop={handleDropItem}
        />
      )}

      {/* Bottom Controls */}
      <div className="px-3 pt-2 pb-4 border-t border-border shrink-0 bg-card">
        <button
          className="text-xs text-muted-foreground/40 hover:text-muted-foreground underline-offset-2 hover:underline w-full text-center transition-colors"
          onClick={handleRespawn}
        >
          Switch character
        </button>
      </div>
    </div>
  );
}
