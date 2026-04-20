import { useQueryClient } from "@tanstack/react-query";
import { 
  useGetPlayer, 
  useGetEncounter, 
  useCreatePlayer, 
  useMovePlayer, 
  useUsePotion, 
  useAttackEnemy,
  getGetPlayerQueryKey,
  getGetEncounterQueryKey
} from "@workspace/api-client-react";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { Shield, Coins, Heart, Sword, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Skull, Crosshair, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export default function Game() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  // Queries
  const { data: player, isLoading: isPlayerLoading, error: playerError } = useGetPlayer();
  const { data: encounter, isLoading: isEncounterLoading } = useGetEncounter();
  
  // Mutations
  const createPlayerMutation = useCreatePlayer();
  const moveMutation = useMovePlayer();
  const attackMutation = useAttackEnemy();
  const potionMutation = useUsePotion();

  const [playerName, setPlayerName] = useState("");
  const [combatLog, setCombatLog] = useState<string[]>([]);

  // Invalidate queries helper
  const refreshGameState = () => {
    queryClient.invalidateQueries({ queryKey: getGetPlayerQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetEncounterQueryKey() });
  };

  const handleCreatePlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    
    createPlayerMutation.mutate(
      { data: { name: playerName } },
      {
        onSuccess: () => {
          refreshGameState();
          toast({ title: "Character Created", description: "Your journey begins." });
        }
      }
    );
  };

  const handleMove = (direction: "up" | "down" | "left" | "right") => {
    if (encounter?.hasEnemy) return; // Can't move if enemy present
    
    moveMutation.mutate(
      { data: { direction } },
      {
        onSuccess: () => {
          refreshGameState();
        }
      }
    );
  };

  const handleAttack = () => {
    attackMutation.mutate(
      undefined,
      {
        onSuccess: (result) => {
          refreshGameState();
          setCombatLog(prev => [result.message, ...prev].slice(0, 5));
          
          if (result.enemyDefeated) {
            toast({ 
              title: "Victory!", 
              description: `Gained ${result.xpGained} XP and ${result.goldGained} Gold.`,
              variant: "default" 
            });
          }
          if (result.leveledUp) {
            toast({ 
              title: "Level Up!", 
              description: "Your stats have increased.",
              variant: "default" 
            });
          }
          if (result.playerDied) {
            toast({ 
              title: "You Died", 
              description: "Your journey has come to an end.",
              variant: "destructive" 
            });
          }
        },
        onError: () => {
          toast({ title: "Attack failed", variant: "destructive" });
        }
      }
    );
  };

  const handleUsePotion = () => {
    if (!player || player.potions <= 0 || player.hp >= player.maxHp) return;
    
    potionMutation.mutate(
      undefined,
      {
        onSuccess: () => {
          refreshGameState();
          toast({ title: "Healed", description: "You feel your wounds close." });
        }
      }
    );
  };

  // State: Loading
  if (isPlayerLoading) {
    return <div className="min-h-[100dvh] flex items-center justify-center"><div className="animate-pulse font-serif text-xl">Unfurling map...</div></div>;
  }

  // State: No Player (404 or missing)
  // Assuming playerError is truthy or player is null if not found
  if (playerError || !player) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4 bg-background">
        <Card className="w-full max-w-sm border-border bg-card">
          <CardHeader>
            <CardTitle className="text-3xl text-center text-primary font-serif">Freewar Lite</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePlayer} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Adventurer Name</label>
                <Input 
                  value={playerName} 
                  onChange={(e) => setPlayerName(e.target.value)} 
                  placeholder="Enter name..."
                  className="bg-background border-border text-foreground"
                  disabled={createPlayerMutation.isPending}
                />
              </div>
              <Button 
                type="submit" 
                className="w-full" 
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

  // State: Player Died
  if (player.hp <= 0) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-4 bg-background space-y-6">
        <Skull className="w-24 h-24 text-destructive animate-bounce" />
        <h1 className="text-4xl font-serif text-destructive">You Died</h1>
        <p className="text-muted-foreground text-center max-w-md">
          Your bones join the countless others scattered across these accursed lands.
        </p>
        <Button onClick={() => window.location.reload()} size="lg" className="mt-8">
          Respawn
        </Button>
      </div>
    );
  }

  // Calculate Map Grid (7x7)
  const MAP_SIZE = 7;
  const HALF_MAP = Math.floor(MAP_SIZE / 2);
  const grid = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const worldX = player.x - HALF_MAP + x;
      const worldY = player.y - HALF_MAP + y;
      const isPlayer = worldX === player.x && worldY === player.y;
      
      // Pseudo-random terrain based on coordinates
      const noise = Math.abs((worldX * 13 + worldY * 27) % 3);
      let bgColor = "bg-zinc-800"; // dungeon
      if (noise === 0) bgColor = "bg-[#1f291e]"; // dark green forest
      else if (noise === 1) bgColor = "bg-[#2d241c]"; // dark tan plains

      grid.push(
        <div 
          key={`${worldX},${worldY}`} 
          className={`aspect-square flex items-center justify-center border border-border/30 ${bgColor} ${isPlayer ? 'ring-2 ring-primary relative z-10' : ''}`}
        >
          {isPlayer && <Shield className="w-4 h-4 text-primary fill-primary" />}
        </div>
      );
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col max-w-md mx-auto bg-background text-foreground border-x border-border shadow-2xl">
      
      {/* Player Stats Bar */}
      <div className="p-4 bg-card border-b border-border sticky top-0 z-20">
        <div className="flex justify-between items-center mb-2">
          <h2 className="font-serif text-lg text-primary">{player.name}</h2>
          <div className="flex items-center gap-3 text-sm">
            <span className="flex items-center gap-1"><Sparkles className="w-4 h-4 text-emerald-500" /> Lvl {player.level}</span>
            <span className="flex items-center gap-1 text-primary"><Coins className="w-4 h-4" /> {player.gold}</span>
          </div>
        </div>
        
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 text-destructive"><Heart className="w-3 h-3 fill-current" /> {player.hp} / {player.maxHp}</span>
            <span className="text-emerald-500">XP {player.xp}</span>
          </div>
          <Progress value={(player.hp / player.maxHp) * 100} className="h-2 [&>div]:bg-destructive" />
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        
        {/* Map View */}
        <Card className="bg-card border-border overflow-hidden">
          <CardHeader className="py-3 px-4 bg-muted/30 border-b border-border">
            <CardTitle className="text-sm font-medium flex justify-between">
              <span>World Map</span>
              <span className="text-muted-foreground font-mono">[{player.x}, {player.y}]</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 flex justify-center">
            <div className="grid grid-cols-7 gap-1 w-full max-w-[280px]">
              {grid}
            </div>
          </CardContent>
        </Card>

        {/* Combat Panel */}
        {encounter?.hasEnemy && encounter.enemy && (
          <Card className="border-destructive/50 bg-destructive/10 relative overflow-hidden">
            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-10 mix-blend-overlay"></div>
            <CardHeader className="py-3 px-4 border-b border-destructive/20 relative z-10">
              <CardTitle className="text-lg font-serif text-destructive flex items-center gap-2">
                <Sword className="w-5 h-5" /> 
                {encounter.enemy.name}
                <span className="text-xs ml-auto text-muted-foreground">Lvl {encounter.enemy.level}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-4 relative z-10">
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-destructive">
                  <span>HP</span>
                  <span>{encounter.enemy.hp} / {encounter.enemy.maxHp}</span>
                </div>
                <Progress value={(encounter.enemy.hp / encounter.enemy.maxHp) * 100} className="h-2 bg-destructive/20 [&>div]:bg-destructive" />
              </div>
              
              {combatLog.length > 0 && (
                <div className="bg-background/80 rounded border border-border p-2 text-xs font-mono space-y-1 max-h-24 overflow-y-auto">
                  {combatLog.map((log, i) => (
                    <div key={i} className={i === 0 ? "text-foreground" : "text-muted-foreground opacity-70"}>
                      {log}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Action Controls */}
      <div className="p-4 bg-card border-t border-border mt-auto">
        <div className="flex items-end justify-between gap-4">
          
          {/* Inventory/Potions */}
          <div className="flex-1">
            <Button 
              variant="outline" 
              className="w-full h-14 relative"
              disabled={player.potions <= 0 || player.hp >= player.maxHp || potionMutation.isPending}
              onClick={handleUsePotion}
            >
              <Heart className="w-6 h-6 mr-2 text-destructive" />
              Potion
              <span className="absolute -top-2 -right-2 bg-primary text-primary-foreground text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center border-2 border-background">
                {player.potions}
              </span>
            </Button>
          </div>

          {/* D-Pad or Attack Button */}
          <div className="flex-[2] flex justify-end">
            {encounter?.hasEnemy ? (
              <Button 
                variant="destructive" 
                size="lg" 
                className="w-full h-24 text-xl font-serif"
                onClick={handleAttack}
                disabled={attackMutation.isPending}
              >
                <Crosshair className="w-8 h-8 mr-2" />
                ATTACK
              </Button>
            ) : (
              <div className="grid grid-cols-3 gap-2 w-[160px]">
                <div />
                <Button 
                  variant="secondary" 
                  className="h-14" 
                  onClick={() => handleMove("up")}
                  disabled={moveMutation.isPending}
                >
                  <ArrowUp className="w-6 h-6" />
                </Button>
                <div />
                <Button 
                  variant="secondary" 
                  className="h-14" 
                  onClick={() => handleMove("left")}
                  disabled={moveMutation.isPending}
                >
                  <ArrowLeft className="w-6 h-6" />
                </Button>
                <Button 
                  variant="secondary" 
                  className="h-14" 
                  onClick={() => handleMove("down")}
                  disabled={moveMutation.isPending}
                >
                  <ArrowDown className="w-6 h-6" />
                </Button>
                <Button 
                  variant="secondary" 
                  className="h-14" 
                  onClick={() => handleMove("right")}
                  disabled={moveMutation.isPending}
                >
                  <ArrowRight className="w-6 h-6" />
                </Button>
              </div>
            )}
          </div>
          
        </div>
      </div>
      
    </div>
  );
}
