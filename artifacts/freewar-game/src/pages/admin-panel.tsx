import { useState } from "react";
import {
  useAdminCreateTile,
  useAdminSpawnEnemy,
  useAdminGiveItem,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Wand2, MapPin, Skull, Gift, Terminal, ChevronDown, ChevronUp, User } from "lucide-react";

interface AdminPanelProps {
  playerId: number;
  currentX: number;
  currentY: number;
  onWorldChanged: () => void;
}

type TileType = "city" | "wilderness" | "dungeon";

const TILE_OPTIONS: { value: TileType; label: string; color: string }[] = [
  { value: "city", label: "City", color: "text-amber-400" },
  { value: "wilderness", label: "Wilderness", color: "text-green-400" },
  { value: "dungeon", label: "Dungeon", color: "text-red-400" },
];

function parseCommand(
  cmd: string,
  defaultX: number,
  defaultY: number
):
  | { type: "tile"; x: number; y: number; tileType: TileType }
  | { type: "enemy"; x: number; y: number; enemyName: string; level: number }
  | { type: "give"; targetName: string; amount: number }
  | { type: "error"; message: string }
  | null {
  const lower = cmd.trim().toLowerCase();
  if (!lower) return null;

  const tileMatch = lower.match(
    /^create\s+(city|wilderness|dungeon|forest|plains|cave|dungeon)\s+(?:at\s+)?(-?\d+)[,\s]+(-?\d+)$/
  );
  if (tileMatch) {
    const raw = tileMatch[1];
    const tileType: TileType =
      raw === "city" ? "city" : raw === "dungeon" || raw === "cave" ? "dungeon" : "wilderness";
    return { type: "tile", x: parseInt(tileMatch[2]), y: parseInt(tileMatch[3]), tileType };
  }

  const tileHereMatch = lower.match(/^create\s+(city|wilderness|dungeon|forest|plains|cave)$/);
  if (tileHereMatch) {
    const raw = tileHereMatch[1];
    const tileType: TileType =
      raw === "city" ? "city" : raw === "dungeon" || raw === "cave" ? "dungeon" : "wilderness";
    return { type: "tile", x: defaultX, y: defaultY, tileType };
  }

  const enemyMatch = lower.match(
    /^spawn\s+(.+?)\s+(?:at\s+)?(-?\d+)[,\s]+(-?\d+)(?:\s+(?:level\s+)?(\d+))?$/
  );
  if (enemyMatch) {
    const name = enemyMatch[1].trim().replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      type: "enemy",
      x: parseInt(enemyMatch[2]),
      y: parseInt(enemyMatch[3]),
      enemyName: name,
      level: enemyMatch[4] ? parseInt(enemyMatch[4]) : 1,
    };
  }

  const enemyHereMatch = lower.match(/^spawn\s+(.+?)(?:\s+level\s+(\d+))?$/);
  if (enemyHereMatch) {
    const name = enemyHereMatch[1].trim().replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      type: "enemy",
      x: defaultX,
      y: defaultY,
      enemyName: name,
      level: enemyHereMatch[2] ? parseInt(enemyHereMatch[2]) : 1,
    };
  }

  const giveMatch = cmd.trim().match(/^give\s+(?:(\d+)\s+)?potions?\s+to\s+(.+)$/i);
  if (giveMatch) {
    return {
      type: "give",
      targetName: giveMatch[2].trim(),
      amount: giveMatch[1] ? parseInt(giveMatch[1]) : 1,
    };
  }

  return { type: "error", message: `Unknown command: "${cmd}"` };
}

export default function AdminPanel({ playerId, currentX, currentY, onWorldChanged }: AdminPanelProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<"tile" | "enemy" | "give" | "cmd" | "dummy" | null>(null);
  const [dummyName, setDummyName] = useState("");
  const [dummyBusy, setDummyBusy] = useState(false);

  const [tileX, setTileX] = useState(String(currentX));
  const [tileY, setTileY] = useState(String(currentY));
  const [tileType, setTileType] = useState<TileType>("city");

  const [enemyX, setEnemyX] = useState(String(currentX));
  const [enemyY, setEnemyY] = useState(String(currentY));
  const [enemyName, setEnemyName] = useState("Goblin");
  const [enemyLevel, setEnemyLevel] = useState("1");

  const [giveTarget, setGiveTarget] = useState("");
  const [giveAmount, setGiveAmount] = useState("1");

  const [cmdText, setCmdText] = useState("");

  const createTileMutation = useAdminCreateTile();
  const spawnEnemyMutation = useAdminSpawnEnemy();
  const giveItemMutation = useAdminGiveItem();

  const busy =
    createTileMutation.isPending || spawnEnemyMutation.isPending || giveItemMutation.isPending;

  function handleCreateTile(x: number, y: number, type: TileType) {
    createTileMutation.mutate(
      { data: { playerId, x, y, tileType: type } },
      {
        onSuccess: () => {
          onWorldChanged();
          toast({ title: "Tile updated", description: `(${x},${y}) set to ${type}` });
        },
        onError: (e: Error) => {
          toast({ title: "Failed", description: e.message, variant: "destructive" });
        },
      }
    );
  }

  function handleSpawnEnemy(x: number, y: number, name: string, level: number) {
    spawnEnemyMutation.mutate(
      { data: { playerId, x, y, enemyName: name, level } },
      {
        onSuccess: () => {
          onWorldChanged();
          toast({ title: "Enemy spawned", description: `${name} (Lvl ${level}) at (${x},${y})` });
        },
        onError: (e: Error) => {
          toast({ title: "Failed", description: e.message, variant: "destructive" });
        },
      }
    );
  }

  function handleGiveItem(targetName: string, amount: number) {
    giveItemMutation.mutate(
      { data: { playerId, targetName, itemType: "potion", amount } },
      {
        onSuccess: () => {
          toast({ title: "Item given", description: `${amount} potion(s) → ${targetName}` });
        },
        onError: (e: Error) => {
          toast({ title: "Failed", description: e.message, variant: "destructive" });
        },
      }
    );
  }

  function handleRunCommand(e: React.FormEvent) {
    e.preventDefault();
    const result = parseCommand(cmdText, currentX, currentY);
    if (!result) return;
    if (result.type === "error") {
      toast({ title: result.message, variant: "destructive" });
      return;
    }
    if (result.type === "tile") {
      handleCreateTile(result.x, result.y, result.tileType);
    } else if (result.type === "enemy") {
      handleSpawnEnemy(result.x, result.y, result.enemyName, result.level);
    } else if (result.type === "give") {
      handleGiveItem(result.targetName, result.amount);
    }
    setCmdText("");
  }

  const toggleSection = (s: typeof section) => setSection((prev) => (prev === s ? null : s));

  if (!open) {
    return (
      <div className="px-3 pb-1">
        <button
          onClick={() => setOpen(true)}
          className="w-full flex items-center justify-center gap-2 text-xs text-violet-400 hover:text-violet-300 transition-colors py-1"
        >
          <Wand2 className="w-3 h-3" />
          Admin Mode
          <ChevronUp className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <Card className="border-violet-700/40 bg-violet-950/20 mx-3 mb-2">
      <CardHeader className="py-2 px-3 border-b border-violet-700/30">
        <CardTitle className="text-xs font-serif text-violet-400 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Wand2 className="w-4 h-4" /> Admin Mode
          </span>
          <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
            <ChevronDown className="w-4 h-4" />
          </button>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3 space-y-2">

        {/* Quick-place buttons for current tile */}
        <div className="space-y-1">
          <p className="text-[10px] text-muted-foreground">Current tile ({currentX},{currentY})</p>
          <div className="flex gap-1.5">
            {TILE_OPTIONS.map((t) => (
              <Button
                key={t.value}
                size="sm"
                variant="outline"
                className={`flex-1 h-9 text-[11px] ${t.color} border-current/30`}
                disabled={busy}
                onClick={() => handleCreateTile(currentX, currentY, t.value)}
              >
                {t.label}
              </Button>
            ))}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="w-full h-9 text-[11px] text-red-400 border-red-700/30"
            disabled={busy}
            onClick={() => handleSpawnEnemy(currentX, currentY, "Goblin", 1)}
          >
            <Skull className="w-3 h-3 mr-1" /> Spawn Enemy Here
          </Button>
        </div>

        {/* Section: Create Tile */}
        <div>
          <button
            className="flex items-center gap-2 text-xs text-violet-300 w-full py-1"
            onClick={() => toggleSection("tile")}
          >
            <MapPin className="w-3 h-3" /> Create Tile
            {section === "tile" ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>
          {section === "tile" && (
            <div className="space-y-2 pt-1">
              <div className="flex gap-2">
                <Input
                  value={tileX}
                  onChange={(e) => setTileX(e.target.value)}
                  placeholder="X"
                  className="h-10 text-sm"
                />
                <Input
                  value={tileY}
                  onChange={(e) => setTileY(e.target.value)}
                  placeholder="Y"
                  className="h-10 text-sm"
                />
              </div>
              <div className="flex gap-1.5">
                {TILE_OPTIONS.map((t) => (
                  <button
                    key={t.value}
                    className={`flex-1 text-xs py-1.5 rounded border transition-colors ${
                      tileType === t.value
                        ? "border-violet-500 bg-violet-900/40 text-violet-300"
                        : "border-border text-muted-foreground"
                    }`}
                    onClick={() => setTileType(t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <Button
                size="sm"
                className="w-full h-10"
                disabled={busy}
                onClick={() =>
                  handleCreateTile(parseInt(tileX) || currentX, parseInt(tileY) || currentY, tileType)
                }
              >
                Create
              </Button>
            </div>
          )}
        </div>

        {/* Section: Spawn Enemy */}
        <div>
          <button
            className="flex items-center gap-2 text-xs text-violet-300 w-full py-1"
            onClick={() => toggleSection("enemy")}
          >
            <Skull className="w-3 h-3" /> Spawn Enemy
            {section === "enemy" ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>
          {section === "enemy" && (
            <div className="space-y-2 pt-1">
              <Input
                value={enemyName}
                onChange={(e) => setEnemyName(e.target.value)}
                placeholder="Enemy name"
                className="h-10 text-sm"
              />
              <div className="flex gap-2">
                <Input
                  value={enemyX}
                  onChange={(e) => setEnemyX(e.target.value)}
                  placeholder="X"
                  className="h-10 text-sm"
                />
                <Input
                  value={enemyY}
                  onChange={(e) => setEnemyY(e.target.value)}
                  placeholder="Y"
                  className="h-10 text-sm"
                />
                <Input
                  value={enemyLevel}
                  onChange={(e) => setEnemyLevel(e.target.value)}
                  placeholder="Lvl"
                  className="h-10 text-sm w-16"
                />
              </div>
              <Button
                size="sm"
                className="w-full h-10"
                disabled={busy || !enemyName.trim()}
                onClick={() =>
                  handleSpawnEnemy(
                    parseInt(enemyX) || currentX,
                    parseInt(enemyY) || currentY,
                    enemyName.trim(),
                    parseInt(enemyLevel) || 1
                  )
                }
              >
                Spawn
              </Button>
            </div>
          )}
        </div>

        {/* Section: Give Item */}
        <div>
          <button
            className="flex items-center gap-2 text-xs text-violet-300 w-full py-1"
            onClick={() => toggleSection("give")}
          >
            <Gift className="w-3 h-3" /> Give Item
            {section === "give" ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>
          {section === "give" && (
            <div className="space-y-2 pt-1">
              <Input
                value={giveTarget}
                onChange={(e) => setGiveTarget(e.target.value)}
                placeholder="Player name"
                className="h-10 text-sm"
              />
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={giveAmount}
                  onChange={(e) => setGiveAmount(e.target.value)}
                  placeholder="Amount"
                  className="h-10 text-sm w-24"
                  min={1}
                />
                <Button
                  size="sm"
                  className="flex-1 h-10"
                  disabled={busy || !giveTarget.trim()}
                  onClick={() => handleGiveItem(giveTarget.trim(), parseInt(giveAmount) || 1)}
                >
                  Give Potion
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Section: Spawn Dummy */}
        <div>
          <button
            className="flex items-center gap-2 text-xs text-violet-300 w-full py-1"
            onClick={() => toggleSection("dummy")}
          >
            <User className="w-3 h-3" /> Spawn Dummy Player
            {section === "dummy" ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>
          {section === "dummy" && (
            <div className="space-y-2 pt-1">
              <Input
                value={dummyName}
                onChange={(e) => setDummyName(e.target.value)}
                placeholder={`Dummy_${currentX}_${currentY}`}
                className="h-10 text-sm"
              />
              <Button
                size="sm"
                className="w-full h-10"
                disabled={dummyBusy}
                onClick={async () => {
                  setDummyBusy(true);
                  try {
                    const res = await fetch("/api/admin/spawn-dummy", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        playerId,
                        name: dummyName.trim() || undefined,
                        x: currentX,
                        y: currentY,
                      }),
                    });
                    if (res.ok) {
                      const d = await res.json();
                      toast({ title: "Dummy spawned", description: `${d.name} at (${currentX},${currentY})` });
                      setDummyName("");
                      onWorldChanged();
                    } else {
                      const e = await res.json().catch(() => ({}));
                      toast({ title: "Failed", description: e.error ?? "Unknown error", variant: "destructive" });
                    }
                  } finally {
                    setDummyBusy(false);
                  }
                }}
              >
                Spawn Dummy Here
              </Button>
            </div>
          )}
        </div>

        {/* Section: Command */}
        <div>
          <button
            className="flex items-center gap-2 text-xs text-violet-300 w-full py-1"
            onClick={() => toggleSection("cmd")}
          >
            <Terminal className="w-3 h-3" /> Command
            {section === "cmd" ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>
          {section === "cmd" && (
            <form onSubmit={handleRunCommand} className="space-y-1 pt-1">
              <Input
                value={cmdText}
                onChange={(e) => setCmdText(e.target.value)}
                placeholder='e.g. "spawn dragon at 5,5 level 3"'
                className="h-10 text-sm font-mono"
              />
              <p className="text-[10px] text-muted-foreground leading-relaxed">
                create city|wilderness|dungeon at X,Y · spawn NAME at X,Y level N · give N potions to NAME
              </p>
              <Button type="submit" size="sm" className="w-full h-10" disabled={busy || !cmdText.trim()}>
                Run
              </Button>
            </form>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
