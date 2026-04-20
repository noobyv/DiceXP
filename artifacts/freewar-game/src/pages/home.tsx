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
import { useState, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  Shield,
  Coins,
  Heart,
  Sword,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Skull,
  Crosshair,
  Sparkles,
  Dices,
  User,
  Users,
  Swords,
  DoorOpen,
  DoorClosed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import AdminPanel from "./admin-panel";

const PLAYER_ID_KEY = "freewar_player_id";

function rollDice(): number {
  return Math.floor(Math.random() * 6) + 1;
}

const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

const TILE_COLORS: Record<string, string> = {
  city: "bg-amber-900/60",
  wilderness: "bg-[#1f291e]",
  dungeon: "bg-red-950/80",
};

const DUNGEON_TILE_BG = "bg-red-950/40";
const DUNGEON_OFFSET = 500;

type SideTab = "players" | "monsters";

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
  const [sideTab, setSideTab] = useState<SideTab>("players");

  const playerId = myPlayerId ?? 0;
  const enabled = myPlayerId !== null;

  const { data: player, isLoading: isPlayerLoading, error: playerError } = useGetPlayer(playerId, {
    query: { enabled, queryKey: getGetPlayerQueryKey(playerId), refetchInterval: 5000 },
  });
  const { data: encounter } = useGetEncounter(playerId, {
    query: { enabled, queryKey: getGetEncounterQueryKey(playerId), refetchInterval: 3000 },
  });
  const { data: allPlayers } = useGetPlayers({
    query: { enabled, queryKey: getGetPlayersQueryKey(), refetchInterval: 4000 },
  });
  const { data: tiles } = useGetTiles({
    query: { enabled, queryKey: getGetTilesQueryKey(), refetchInterval: 10000 },
  });
  const { data: spawnedEnemies } = useGetSpawnedEnemies({
    query: { enabled, queryKey: getGetSpawnedEnemiesQueryKey(), refetchInterval: 6000 },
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
    queryClient.invalidateQueries({ queryKey: getGetPlayerQueryKey(myPlayerId) });
    queryClient.invalidateQueries({ queryKey: getGetEncounterQueryKey(myPlayerId) });
    queryClient.invalidateQueries({ queryKey: getGetPlayersQueryKey() });
  }, [myPlayerId, queryClient]);

  const refreshWorld = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: getGetTilesQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetSpawnedEnemiesQueryKey() });
    refreshGameState();
  }, [queryClient, refreshGameState]);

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
            toast({ title: "Moderator Created", description: "Admin powers unlocked." });
          } else {
            toast({ title: "Character Created", description: "Your journey begins." });
          }
        },
        onError: () => toast({ title: "Failed to create character", variant: "destructive" }),
      }
    );
  };

  const handleRollDice = () => {
    if (isRolling || stepsLeft > 0) return;
    setIsRolling(true);
    let ticks = 0;
    const interval = setInterval(() => {
      setDiceValue(rollDice());
      ticks++;
      if (ticks >= 8) {
        clearInterval(interval);
        const finalValue = rollDice();
        setDiceValue(finalValue);
        setStepsLeft(finalValue);
        setIsRolling(false);
      }
    }, 80);
  };

  const handleMove = (direction: "up" | "down" | "left" | "right") => {
    if (!myPlayerId || encounter?.hasEnemy || stepsLeft <= 0) return;
    moveMutation.mutate(
      { id: myPlayerId, data: { direction } },
      {
        onSuccess: () => {
          refreshGameState();
          setStepsLeft((prev) => {
            const next = prev - 1;
            if (next === 0) setDiceValue(null);
            return next;
          });
        },
      }
    );
  };

  const handleAttackMonster = () => {
    if (!myPlayerId) return;
    attackMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: (result) => {
          refreshGameState();
          setCombatLog((prev) => [result.message, ...prev].slice(0, 5));
          if (result.enemyDefeated) toast({ title: "Victory!", description: `+${result.xpGained} XP, +${result.goldGained} Gold` });
          if (result.leveledUp) toast({ title: "Level Up!", description: "You grow stronger." });
          if (result.playerDied) toast({ title: "You Died", description: "Lost half your gold.", variant: "destructive" });
        },
        onError: () => toast({ title: "Attack failed", variant: "destructive" }),
      }
    );
  };

  const handleAttackPlayer = (targetId: number, targetName: string) => {
    if (!myPlayerId) return;
    attackPlayerMutation.mutate(
      { data: { attackerId: myPlayerId, targetId } },
      {
        onSuccess: (result) => {
          refreshGameState();
          setCombatLog((prev) => [result.message, ...prev].slice(0, 5));
          if (result.targetDefeated) toast({ title: `Defeated ${targetName}!`, description: `Stole ${result.goldStolen} gold!` });
          else toast({ title: "PvP Strike!", description: result.message });
        },
        onError: () => toast({ title: "Attack failed", variant: "destructive" }),
      }
    );
  };

  const handleUsePotion = () => {
    if (!myPlayerId || !player || player.potions <= 0 || player.hp >= player.maxHp) return;
    potionMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: () => {
          refreshGameState();
          toast({ title: "Healed", description: "Your wounds close." });
        },
      }
    );
  };

  const handleEnterDungeon = () => {
    if (!myPlayerId) return;
    enterDungeonMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: () => {
          refreshGameState();
          toast({ title: "Entering Dungeon", description: "Beware — monsters lurk within." });
        },
        onError: (e: Error) => toast({ title: "Cannot enter", description: e.message, variant: "destructive" }),
      }
    );
  };

  const handleExitDungeon = () => {
    if (!myPlayerId) return;
    exitDungeonMutation.mutate(
      { id: myPlayerId },
      {
        onSuccess: () => {
          refreshGameState();
          toast({ title: "Returned to surface", description: "The light of day greets you." });
        },
        onError: (e: Error) => toast({ title: "Cannot exit", description: e.message, variant: "destructive" }),
      }
    );
  };

  const handleRespawn = () => {
    localStorage.removeItem(PLAYER_ID_KEY);
    setMyPlayerId(null);
    setDiceValue(null);
    setStepsLeft(0);
    setCombatLog([]);
  };

  if (myPlayerId !== null && isPlayerLoading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background">
        <p className="animate-pulse font-serif text-xl text-muted-foreground">Unfurling map...</p>
      </div>
    );
  }

  if (myPlayerId === null || playerError || !player) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4 bg-background">
        <Card className="w-full max-w-sm border-border bg-card">
          <CardHeader>
            <CardTitle className="text-3xl text-center text-primary font-serif">Freewar Lite</CardTitle>
            <p className="text-center text-muted-foreground text-sm mt-1">A world of many adventurers</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePlayer} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Adventurer Name</label>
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
                  <label className="text-xs font-medium text-muted-foreground">Moderator Code (optional)</label>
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
                {createPlayerMutation.isPending ? "Creating..." : "Begin Journey"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const inDungeon = player.dungeonReturnX !== null;
  const MAP_SIZE = 7;
  const HALF_MAP = Math.floor(MAP_SIZE / 2);

  const tileMap = new Map<string, string>();
  for (const t of tiles ?? []) {
    tileMap.set(`${t.x},${t.y}`, t.tileType);
  }

  const surfaceX = player.x;
  const surfaceY = inDungeon ? (player.dungeonReturnY ?? player.y) : player.y;
  const isOnDungeonTile = !inDungeon && tileMap.get(`${surfaceX},${surfaceY}`) === "dungeon";

  const otherPlayers = (allPlayers ?? []).filter((p) => p.id !== myPlayerId);
  const playersAtMyPosition = otherPlayers.filter((p) => p.x === player.x && p.y === player.y);

  const enemiesAtMyPosition = (spawnedEnemies ?? []).filter(
    (e) => e.x === player.x && e.y === player.y
  );

  const canMoveNow = !encounter?.hasEnemy && stepsLeft > 0 && !moveMutation.isPending;

  const grid = [];
  for (let row = 0; row < MAP_SIZE; row++) {
    for (let col = 0; col < MAP_SIZE; col++) {
      const worldX = player.x - HALF_MAP + col;
      const worldY = player.y - HALF_MAP + row;
      const isMe = worldX === player.x && worldY === player.y;
      const playersHere = otherPlayers.filter((p) => p.x === worldX && p.y === worldY);

      let bgColor: string;
      if (inDungeon) {
        bgColor = DUNGEON_TILE_BG;
      } else {
        const customTile = tileMap.get(`${worldX},${worldY}`);
        if (customTile) {
          bgColor = TILE_COLORS[customTile] ?? "bg-zinc-800";
        } else {
          const noise = Math.abs((worldX * 13 + worldY * 27) % 3);
          bgColor = noise === 0 ? "bg-[#1f291e]" : noise === 1 ? "bg-[#2d241c]" : "bg-zinc-800";
        }
      }

      grid.push(
        <div
          key={`${worldX},${worldY}`}
          className={`aspect-square flex items-center justify-center border border-border/30 relative ${bgColor} ${isMe ? "ring-2 ring-primary z-10" : ""}`}
        >
          {isMe && <Shield className="w-4 h-4 text-primary fill-primary" />}
          {!isMe && playersHere.length > 0 && (
            <div className="flex items-center justify-center">
              <User className="w-3 h-3 text-amber-400" />
              {playersHere.length > 1 && (
                <span className="text-[9px] text-amber-400 font-bold">{playersHere.length}</span>
              )}
            </div>
          )}
        </div>
      );
    }
  }

  const isModerator = player.role === "moderator";

  return (
    <div className="min-h-[100dvh] flex flex-col max-w-md mx-auto bg-background text-foreground border-x border-border">

      {/* Stats Bar */}
      <div className={`p-3 border-b sticky top-0 z-20 ${inDungeon ? "bg-red-950/50 border-red-900/50" : "bg-card border-border"}`}>
        <div className="flex justify-between items-center mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="font-serif text-base text-primary truncate">{player.name}</h2>
            {isModerator && (
              <span className="text-[9px] font-bold text-violet-400 bg-violet-950/50 border border-violet-700/40 px-1 py-0.5 rounded shrink-0">MOD</span>
            )}
            {inDungeon && (
              <span className="text-[9px] font-bold text-red-400 bg-red-950/50 border border-red-700/40 px-1 py-0.5 rounded shrink-0">DUNGEON</span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <span className="flex items-center gap-1 text-emerald-400">
              <Sparkles className="w-3 h-3" /> Lvl {player.level}
            </span>
            <span className="flex items-center gap-1 text-primary">
              <Coins className="w-3 h-3" /> {player.gold}
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">
              <Users className="w-3 h-3" /> {(allPlayers?.length ?? 1)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Heart className="w-3 h-3 text-red-500 fill-red-500 shrink-0" />
          <Progress value={(player.hp / player.maxHp) * 100} className="h-2 flex-1 [&>div]:bg-red-500" />
          <span className="text-xs text-red-400 shrink-0">{player.hp}/{player.maxHp}</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
          <Progress value={(player.xp % 100)} className="h-1.5 flex-1 [&>div]:bg-emerald-500" />
          <span className="text-xs text-emerald-500 shrink-0">{player.xp} XP</span>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">

        {/* Map */}
        <Card className={`overflow-hidden ${inDungeon ? "border-red-800/50 bg-red-950/10" : "bg-card border-border"}`}>
          <CardHeader className={`py-2 px-3 border-b ${inDungeon ? "bg-red-950/30 border-red-900/40" : "bg-muted/30 border-border"}`}>
            <CardTitle className="text-xs font-medium flex justify-between items-center">
              <span className={inDungeon ? "text-red-400 font-serif" : ""}>
                {inDungeon ? "⚔ Dungeon Level" : "World Map"}
              </span>
              <span className="font-mono text-muted-foreground">[{player.x}, {inDungeon ? player.y - DUNGEON_OFFSET : player.y}]</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 flex justify-center">
            <div className="grid grid-cols-7 gap-0.5 w-full">
              {grid}
            </div>
          </CardContent>

          {/* Enter / Exit dungeon */}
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

          {/* Tile legend */}
          {!inDungeon && (tiles ?? []).length > 0 && (
            <div className="px-3 pb-2 flex gap-3 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-900/60 inline-block" />City</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#1f291e] inline-block" />Wilderness</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-950/80 inline-block" />Dungeon</span>
            </div>
          )}
        </Card>

        {/* Monster Combat Panel (always show when active) */}
        {encounter?.hasEnemy && encounter.enemy && (
          <Card className="border-red-800/50 bg-red-950/20">
            <CardHeader className="py-2 px-3 border-b border-red-800/30">
              <CardTitle className="text-sm font-serif text-red-400 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Sword className="w-4 h-4" />
                  {encounter.enemy.name}
                  {inDungeon && <span className="text-[10px] text-red-500 font-sans">(dungeon)</span>}
                </span>
                <span className="text-xs text-muted-foreground">Lvl {encounter.enemy.level}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-400 shrink-0">HP</span>
                <Progress value={(encounter.enemy.hp / encounter.enemy.maxHp) * 100} className="h-2 flex-1 [&>div]:bg-red-500" />
                <span className="text-xs text-red-400 shrink-0">{encounter.enemy.hp}/{encounter.enemy.maxHp}</span>
              </div>
              {combatLog.length > 0 && (
                <div className="bg-background/60 rounded border border-border p-2 space-y-1 max-h-20 overflow-y-auto">
                  {combatLog.map((log, i) => (
                    <p key={i} className={`text-xs font-mono ${i === 0 ? "text-foreground" : "text-muted-foreground opacity-60"}`}>{log}</p>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Tabs: Players / Monsters (only when no active combat) */}
        {!encounter?.hasEnemy && (
          <Card className="border-border bg-card">
            <CardHeader className="py-0 px-0">
              <div className="flex border-b border-border">
                <button
                  className={`flex-1 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${sideTab === "players" ? "text-amber-400 border-b-2 border-amber-400 -mb-px" : "text-muted-foreground"}`}
                  onClick={() => setSideTab("players")}
                >
                  <Users className="w-3.5 h-3.5" /> Players ({playersAtMyPosition.length})
                </button>
                <button
                  className={`flex-1 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${sideTab === "monsters" ? "text-red-400 border-b-2 border-red-400 -mb-px" : "text-muted-foreground"}`}
                  onClick={() => setSideTab("monsters")}
                >
                  <Skull className="w-3.5 h-3.5" /> Monsters ({enemiesAtMyPosition.length})
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-3">
              {sideTab === "players" && (
                <>
                  {playersAtMyPosition.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-2">No other adventurers here</p>
                  ) : (
                    <div className="space-y-2">
                      {playersAtMyPosition.map((p) => (
                        <div key={p.id} className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between text-xs mb-0.5">
                              <span className="text-amber-300 font-medium truncate">{p.name}</span>
                              <span className="text-muted-foreground shrink-0">Lvl {p.level}</span>
                            </div>
                            <Progress value={(p.hp / p.maxHp) * 100} className="h-1.5 [&>div]:bg-red-500" />
                          </div>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-10 px-3 shrink-0 text-xs"
                            onClick={() => handleAttackPlayer(p.id, p.name)}
                            disabled={attackPlayerMutation.isPending}
                          >
                            <Swords className="w-3 h-3 mr-1" /> Attack
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              {sideTab === "monsters" && (
                <>
                  {enemiesAtMyPosition.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-2">No monsters here</p>
                  ) : (
                    <div className="space-y-2">
                      {enemiesAtMyPosition.map((e) => (
                        <div key={e.id} className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between text-xs">
                              <span className="text-red-300 font-medium flex items-center gap-1">
                                <Skull className="w-3 h-3" /> {e.name}
                              </span>
                              <span className="text-muted-foreground shrink-0">Lvl {e.level}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5">Move onto this tile to fight</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* Combat log (no active combat) */}
        {!encounter?.hasEnemy && combatLog.length > 0 && (
          <div className="bg-card rounded border border-border p-2 space-y-1 max-h-20 overflow-y-auto">
            {combatLog.map((log, i) => (
              <p key={i} className={`text-xs font-mono ${i === 0 ? "text-foreground" : "text-muted-foreground opacity-60"}`}>{log}</p>
            ))}
          </div>
        )}
      </div>

      {/* Admin Panel (moderators only) */}
      {isModerator && (
        <AdminPanel
          playerId={player.id}
          currentX={player.x}
          currentY={player.y}
          onWorldChanged={refreshWorld}
        />
      )}

      {/* Controls */}
      <div className={`p-3 border-t space-y-3 shrink-0 ${inDungeon ? "bg-red-950/20 border-red-900/40" : "bg-card border-border"}`}>

        {encounter?.hasEnemy ? (
          /* Monster combat controls */
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1 h-16 text-sm flex-col gap-1"
              disabled={player.potions <= 0 || player.hp >= player.maxHp || potionMutation.isPending}
              onClick={handleUsePotion}
            >
              <Heart className="w-5 h-5 text-red-500" />
              <span>Potion ({player.potions})</span>
            </Button>
            <Button
              variant="destructive"
              className="flex-[2] h-16 text-lg font-serif"
              onClick={handleAttackMonster}
              disabled={attackMutation.isPending}
            >
              <Crosshair className="w-6 h-6 mr-2" />
              ATTACK
            </Button>
          </div>
        ) : (
          /* Movement controls */
          <div className="space-y-2">
            {/* Dice + potion row */}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="h-14 w-14 shrink-0 p-0 flex-col gap-0.5 text-[10px] relative"
                disabled={player.potions <= 0 || player.hp >= player.maxHp || potionMutation.isPending}
                onClick={handleUsePotion}
              >
                <Heart className="w-5 h-5 text-red-500" />
                <span className="absolute -top-1.5 -right-1.5 bg-primary text-primary-foreground text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-background">
                  {player.potions}
                </span>
              </Button>
              <Button
                variant={stepsLeft > 0 ? "outline" : "secondary"}
                className="h-14 flex-1 text-sm gap-2"
                onClick={handleRollDice}
                disabled={isRolling || stepsLeft > 0}
              >
                <Dices className="w-5 h-5" />
                {isRolling
                  ? diceValue ? DICE_FACES[diceValue] : "..."
                  : diceValue
                  ? `${DICE_FACES[diceValue]} ${stepsLeft} left`
                  : "Roll Dice"}
              </Button>
            </div>

            {/* D-Pad */}
            <div className="grid grid-cols-3 gap-2">
              <div />
              <Button
                variant="secondary"
                className="h-16 w-full text-base flex-col gap-0.5"
                onClick={() => handleMove("up")}
                disabled={!canMoveNow}
              >
                <ArrowUp className="w-6 h-6" />
                <span className="text-[10px]">Up</span>
              </Button>
              <div />
              <Button
                variant="secondary"
                className="h-16 w-full text-base flex-col gap-0.5"
                onClick={() => handleMove("left")}
                disabled={!canMoveNow}
              >
                <ArrowLeft className="w-6 h-6" />
                <span className="text-[10px]">Left</span>
              </Button>
              <Button
                variant="secondary"
                className="h-16 w-full text-base flex-col gap-0.5"
                onClick={() => handleMove("down")}
                disabled={!canMoveNow}
              >
                <ArrowDown className="w-6 h-6" />
                <span className="text-[10px]">Down</span>
              </Button>
              <Button
                variant="secondary"
                className="h-16 w-full text-base flex-col gap-0.5"
                onClick={() => handleMove("right")}
                disabled={!canMoveNow}
              >
                <ArrowRight className="w-6 h-6" />
                <span className="text-[10px]">Right</span>
              </Button>
            </div>
          </div>
        )}

        <button
          className="text-xs text-muted-foreground/50 hover:text-muted-foreground underline-offset-2 hover:underline w-full text-center transition-colors"
          onClick={handleRespawn}
        >
          Switch character
        </button>
      </div>
    </div>
  );
}
