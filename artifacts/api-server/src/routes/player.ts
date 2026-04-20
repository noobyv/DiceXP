import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, playersTable } from "@workspace/db";
import {
  CreatePlayerBody,
  MovePlayerBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

const MAP_MIN = 0;
const MAP_MAX = 20;

const ENEMY_POOL = [
  { name: "Goblin", basePower: 8, baseHp: 25 },
  { name: "Skeleton", basePower: 12, baseHp: 35 },
  { name: "Orc", basePower: 18, baseHp: 55 },
  { name: "Troll", basePower: 25, baseHp: 80 },
  { name: "Dark Knight", basePower: 35, baseHp: 100 },
  { name: "Shadow Wolf", basePower: 15, baseHp: 40 },
  { name: "Bandit", basePower: 10, baseHp: 30 },
];

const XP_PER_LEVEL = 100;

function getPlayerFromRow(row: typeof playersTable.$inferSelect) {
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
  };
}

function rollEncounter(playerLevel: number): {
  name: string;
  hp: number;
  maxHp: number;
  level: number;
} | null {
  const ENCOUNTER_CHANCE = 0.4;
  if (Math.random() > ENCOUNTER_CHANCE) return null;

  const eligible = ENEMY_POOL.filter(
    (e) => e.basePower <= playerLevel * 15 + 20
  );
  const template = eligible[Math.floor(Math.random() * eligible.length)];
  const enemyLevel = Math.max(1, playerLevel + Math.floor(Math.random() * 3) - 1);
  const maxHp = Math.floor(template.baseHp * (1 + (enemyLevel - 1) * 0.2));

  return {
    name: template.name,
    hp: maxHp,
    maxHp,
    level: enemyLevel,
  };
}

async function getActivePlayer(req: any, res: any): Promise<typeof playersTable.$inferSelect | null> {
  const [player] = await db.select().from(playersTable).limit(1);
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return null;
  }
  return player;
}

router.get("/player", async (req, res): Promise<void> => {
  const [player] = await db.select().from(playersTable).limit(1);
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

  await db.delete(playersTable);

  const [player] = await db
    .insert(playersTable)
    .values({
      name: parsed.data.name,
      hp: 100,
      maxHp: 100,
      gold: 0,
      x: 5,
      y: 5,
      potions: 3,
      level: 1,
      xp: 0,
    })
    .returning();

  res.status(201).json(getPlayerFromRow(player));
});

router.post("/player/move", async (req, res): Promise<void> => {
  const parsed = MovePlayerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid direction" });
    return;
  }

  const player = await getActivePlayer(req, res);
  if (!player) return;

  let { x, y } = player;
  const dir = parsed.data.direction;

  if (dir === "up") y = Math.max(MAP_MIN, y - 1);
  else if (dir === "down") y = Math.min(MAP_MAX, y + 1);
  else if (dir === "left") x = Math.max(MAP_MIN, x - 1);
  else if (dir === "right") x = Math.min(MAP_MAX, x + 1);

  let encounter = null;
  if (!player.enemyHp) {
    encounter = rollEncounter(player.level);
  }

  const updates: Partial<typeof playersTable.$inferInsert> = { x, y };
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

  const [updated] = await db
    .update(playersTable)
    .set(updates)
    .where(eq(playersTable.id, player.id))
    .returning();

  res.json(getPlayerFromRow(updated));
});

router.post("/player/use-potion", async (req, res): Promise<void> => {
  const player = await getActivePlayer(req, res);
  if (!player) return;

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
    .where(eq(playersTable.id, player.id))
    .returning();

  res.json(getPlayerFromRow(updated));
});

export default router;
