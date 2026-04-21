import { Router, type IRouter } from "express";
import { eq, and, gt, sql } from "drizzle-orm";
import { db, playersTable, tilesTable, spawnedEnemiesTable } from "@workspace/db";
import { STARTING_INVENTORY } from "./inventory";
import { getWildernessBounds } from "./world";
import {
  CreatePlayerBody,
  MovePlayerBody,
  GetPlayerParams,
  MovePlayerParams,
  UsePotionParams,
} from "@workspace/api-zod";

const router: IRouter = Router();
const DUNGEON_OFFSET = 500;

const POTION_MAX_CHARGES = 3;
const POTION_RECHARGE_MS = 120_000;

function computePotionCharges(charges: number, nextAt: number | null): { charges: number; nextAt: number | null } {
  if (charges >= POTION_MAX_CHARGES || nextAt === null) {
    return { charges: Math.min(charges, POTION_MAX_CHARGES), nextAt: null };
  }
  let c = charges;
  let n = nextAt;
  const now = Date.now();
  while (now >= n && c < POTION_MAX_CHARGES) { c++; n += POTION_RECHARGE_MS; }
  return { charges: c, nextAt: c >= POTION_MAX_CHARGES ? null : n };
}

const ADMIN_CODE = process.env.ADMIN_CODE ?? "SHADOW_MOD";

const ENEMY_POOL = [
  { name: "Goblin", baseHp: 25 },
  { name: "Skeleton", baseHp: 35 },
  { name: "Orc", baseHp: 55 },
  { name: "Troll", baseHp: 80 },
  { name: "Dark Knight", baseHp: 100 },
  { name: "Shadow Wolf", baseHp: 40 },
  { name: "Bandit", baseHp: 30 },
];

const DUNGEON_ENEMY_POOL = [
  { name: "Cave Bat", baseHp: 30 },
  { name: "Stone Golem", baseHp: 90 },
  { name: "Dungeon Wraith", baseHp: 60 },
  { name: "Lich", baseHp: 120 },
  { name: "Bone Dragon", baseHp: 150 },
  { name: "Cursed Knight", baseHp: 85 },
];

export function getPlayerFromRow(row: typeof playersTable.$inferSelect) {
  const { charges, nextAt } = computePotionCharges(
    row.potionCharges ?? POTION_MAX_CHARGES,
    row.nextPotionChargeAt ?? null
  );
  return {
    id: row.id,
    name: row.name,
    hp: row.hp,
    maxHp: row.maxHp,
    gold: row.gold,
    x: row.x,
    y: row.y,
    potions: row.potions,
    level: row.level,
    xp: row.xp,
    role: row.role,
    dungeonReturnX: row.dungeonReturnX ?? null,
    dungeonReturnY: row.dungeonReturnY ?? null,
    world: row.world,
    potionCharges: charges,
    nextPotionChargeAt: nextAt,
  };
}

function rollEncounter(playerLevel: number, inDungeon: boolean): {
  name: string;
  hp: number;
  maxHp: number;
  level: number;
} | null {
  const chance = inDungeon ? 0.6 : 0.4;
  if (Math.random() > chance) return null;
  const pool = inDungeon ? DUNGEON_ENEMY_POOL : ENEMY_POOL;
  const template = pool[Math.floor(Math.random() * pool.length)];
  const levelBonus = inDungeon ? 2 : 0;
  const enemyLevel = Math.max(1, playerLevel + Math.floor(Math.random() * 3) - 1 + levelBonus);
  const maxHp = Math.floor(template.baseHp * (1 + (enemyLevel - 1) * 0.2));
  return { name: template.name, hp: maxHp, maxHp, level: enemyLevel };
}

router.get("/players", async (_req, res): Promise<void> => {
  const players = await db
    .select()
    .from(playersTable)
    .where(gt(playersTable.lastSeenAt, sql`now() - interval '30 seconds'`));
  const summaries = players.map((p) => ({
    id: p.id,
    name: p.name,
    hp: p.hp,
    maxHp: p.maxHp,
    level: p.level,
    x: p.x,
    y: p.y,
    role: p.role,
    world: p.world,
  }));
  res.json(summaries);
});

router.get("/tiles", async (_req, res): Promise<void> => {
  const tiles = await db.select().from(tilesTable);
  res.json(tiles.map((t) => ({ id: t.id, x: t.x, y: t.y, tileType: t.tileType })));
});

router.get("/spawned-enemies", async (_req, res): Promise<void> => {
  const enemies = await db.select().from(spawnedEnemiesTable);
  res.json(enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, name: e.name, level: e.level })));
});

router.get("/player/:id", async (req, res): Promise<void> => {
  const params = GetPlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .update(playersTable)
    .set({ lastSeenAt: sql`now()` })
    .where(eq(playersTable.id, params.data.id))
    .returning();
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  res.json(getPlayerFromRow(player));
});

router.post("/player/create", async (req, res): Promise<void> => {
  const parsed = CreatePlayerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const role = parsed.data.adminCode === ADMIN_CODE ? "moderator" : "player";
  const spawnX = 33 + Math.floor(Math.random() * 4); // 33-36 (centre of 30-39 town)
  const spawnY = 33 + Math.floor(Math.random() * 4);
  const [player] = await db
    .insert(playersTable)
    .values({
      name: parsed.data.name,
      hp: 100,
      maxHp: 100,
      gold: 0,
      x: spawnX,
      y: spawnY,
      potions: 3,
      level: 1,
      xp: 0,
      role,
      world: "housing",
      inventory: STARTING_INVENTORY as unknown as string,
      quickSlots: [null, null, null, null] as unknown as string,
    })
    .returning();
  res.status(201).json(getPlayerFromRow(player));
});

router.post("/player/:id/move", async (req, res): Promise<void> => {
  const params = MovePlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const body = MovePlayerBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid direction" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }

  const inDungeon = player.dungeonReturnX !== null;
  const isHousing = player.world === "housing";
  const HOUSING_MIN = 30;
  const HOUSING_MAX = 39;
  const DUNGEON_MAP_MAX = 20; // dungeons keep a fixed 20-wide layout
  const { min: WILD_MIN, max: WILD_MAX } = getWildernessBounds();
  let { x, y } = player;
  const dir = body.data.direction;
  if (isHousing) {
    if (dir === "up") y = Math.max(HOUSING_MIN, y - 1);
    else if (dir === "down") y = Math.min(HOUSING_MAX, y + 1);
    else if (dir === "left") x = Math.max(HOUSING_MIN, x - 1);
    else if (dir === "right") x = Math.min(HOUSING_MAX, x + 1);
  } else if (inDungeon) {
    if (dir === "up") y = Math.max(DUNGEON_OFFSET, y - 1);
    else if (dir === "down") y = Math.min(DUNGEON_OFFSET + DUNGEON_MAP_MAX, y + 1);
    else if (dir === "left") x = Math.max(0, x - 1);
    else if (dir === "right") x = Math.min(DUNGEON_MAP_MAX, x + 1);
  } else {
    // Wilderness: use dynamic bounds
    if (dir === "up") y = Math.max(WILD_MIN, y - 1);
    else if (dir === "down") y = Math.min(WILD_MAX, y + 1);
    else if (dir === "left") x = Math.max(WILD_MIN, x - 1);
    else if (dir === "right") x = Math.min(WILD_MAX, x + 1);
  }

  const updates: Partial<typeof playersTable.$inferInsert> = { x, y };

  if (!player.enemyHp && player.world !== "housing" && player.role !== "moderator") {
    const encounter = rollEncounter(player.level, inDungeon);
    if (encounter) {
      updates.enemyName = encounter.name;
      updates.enemyHp = encounter.hp;
      updates.enemyMaxHp = encounter.maxHp;
      updates.enemyLevel = encounter.level;
    } else {
      updates.enemyName = null;
      updates.enemyHp = null;
      updates.enemyMaxHp = null;
      updates.enemyLevel = null;
    }
  }

  const [updated] = await db
    .update(playersTable)
    .set(updates)
    .where(eq(playersTable.id, params.data.id))
    .returning();
  res.json(getPlayerFromRow(updated));
});

router.post("/player/:id/heal-ability", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid player ID" }); return; }
  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }
  const { charges, nextAt } = computePotionCharges(player.potionCharges ?? POTION_MAX_CHARGES, player.nextPotionChargeAt ?? null);
  if (charges <= 0) { res.status(400).json({ error: "No charges available" }); return; }
  if (player.hp >= player.maxHp) { res.status(400).json({ error: "HP is already full" }); return; }
  const newCharges = charges - 1;
  // If going from max → one used, start the recharge clock; otherwise keep existing timer
  const newNextAt = charges === POTION_MAX_CHARGES ? Date.now() + POTION_RECHARGE_MS : nextAt;
  const healAmount = Math.floor(player.maxHp * 0.4);
  const newHp = Math.min(player.maxHp, player.hp + healAmount);
  const [updated] = await db.update(playersTable)
    .set({ hp: newHp, potionCharges: newCharges, nextPotionChargeAt: newNextAt })
    .where(eq(playersTable.id, id)).returning();
  res.json(getPlayerFromRow(updated));
});

router.post("/player/:id/use-potion", async (req, res): Promise<void> => {
  const params = UsePotionParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  if (player.potions <= 0) {
    res.status(400).json({ error: "No potions available" });
    return;
  }
  if (player.hp >= player.maxHp) {
    res.status(400).json({ error: "HP is already full" });
    return;
  }
  const healAmount = Math.floor(player.maxHp * 0.4);
  const newHp = Math.min(player.maxHp, player.hp + healAmount);
  const [updated] = await db
    .update(playersTable)
    .set({ hp: newHp, potions: player.potions - 1 })
    .where(eq(playersTable.id, params.data.id))
    .returning();
  res.json(getPlayerFromRow(updated));
});

router.post("/player/:id/enter-dungeon", async (req, res): Promise<void> => {
  const params = GetPlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  if (player.dungeonReturnX !== null) {
    res.status(400).json({ error: "Already in a dungeon" });
    return;
  }
  const [tile] = await db
    .select()
    .from(tilesTable)
    .where(and(eq(tilesTable.x, player.x), eq(tilesTable.y, player.y)));
  if (!tile || tile.tileType !== "dungeon") {
    res.status(400).json({ error: "No dungeon entrance at this location" });
    return;
  }
  const dungeonY = DUNGEON_OFFSET + player.y;
  const [updated] = await db
    .update(playersTable)
    .set({
      dungeonReturnX: player.x,
      dungeonReturnY: player.y,
      y: dungeonY,
      enemyName: null,
      enemyHp: null,
      enemyMaxHp: null,
      enemyLevel: null,
    })
    .where(eq(playersTable.id, params.data.id))
    .returning();
  res.json(getPlayerFromRow(updated));
});

router.post("/player/:id/engage", async (req, res): Promise<void> => {
  const params = GetPlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  if (player.enemyHp) {
    res.status(400).json({ error: "Already in combat" });
    return;
  }
  const [spawned] = await db
    .select()
    .from(spawnedEnemiesTable)
    .where(and(eq(spawnedEnemiesTable.x, player.x), eq(spawnedEnemiesTable.y, player.y)));
  if (!spawned) {
    res.status(400).json({ error: "No spawned enemy at this location" });
    return;
  }
  const maxHp = spawned.level * 30;
  const [updated] = await db
    .update(playersTable)
    .set({ enemyName: spawned.name, enemyHp: maxHp, enemyMaxHp: maxHp, enemyLevel: spawned.level })
    .where(eq(playersTable.id, params.data.id))
    .returning();
  res.json(getPlayerFromRow(updated));
});

router.post("/player/:id/logout", async (req, res): Promise<void> => {
  const params = GetPlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  await db
    .update(playersTable)
    .set({ lastSeenAt: sql`'epoch'::timestamptz` })
    .where(eq(playersTable.id, params.data.id));
  res.json({ ok: true });
});

router.post("/player/:id/exit-dungeon", async (req, res): Promise<void> => {
  const params = GetPlayerParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  if (player.dungeonReturnX === null || player.dungeonReturnY === null) {
    res.status(400).json({ error: "Not in a dungeon" });
    return;
  }
  const [updated] = await db
    .update(playersTable)
    .set({
      x: player.dungeonReturnX,
      y: player.dungeonReturnY,
      dungeonReturnX: null,
      dungeonReturnY: null,
      enemyName: null,
      enemyHp: null,
      enemyMaxHp: null,
      enemyLevel: null,
    })
    .where(eq(playersTable.id, params.data.id))
    .returning();
  res.json(getPlayerFromRow(updated));
});

export default router;
