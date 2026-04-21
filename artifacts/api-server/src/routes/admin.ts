import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, playersTable, tilesTable, spawnedEnemiesTable } from "@workspace/db";
import {
  AdminCreateTileBody,
  AdminSpawnEnemyBody,
  AdminGiveItemBody,
} from "@workspace/api-zod";
import { getPlayerFromRow } from "./player";

const router: IRouter = Router();

async function getModerator(playerId: number) {
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, playerId));
  if (!player || player.role !== "moderator") return null;
  return player;
}

router.post("/admin/create-tile", async (req, res): Promise<void> => {
  const parsed = AdminCreateTileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { playerId, x, y, tileType } = parsed.data;

  const mod = await getModerator(playerId);
  if (!mod) {
    res.status(403).json({ error: "Not authorized. Moderator role required." });
    return;
  }

  const [existing] = await db
    .select()
    .from(tilesTable)
    .where(and(eq(tilesTable.x, x), eq(tilesTable.y, y)));

  let tile;
  if (existing) {
    const [updated] = await db
      .update(tilesTable)
      .set({ tileType })
      .where(eq(tilesTable.id, existing.id))
      .returning();
    tile = updated;
  } else {
    const [created] = await db
      .insert(tilesTable)
      .values({ x, y, tileType })
      .returning();
    tile = created;
  }

  res.json({ id: tile.id, x: tile.x, y: tile.y, tileType: tile.tileType });
});

router.post("/admin/spawn-enemy", async (req, res): Promise<void> => {
  const parsed = AdminSpawnEnemyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { playerId, x, y, enemyName, level } = parsed.data;

  const mod = await getModerator(playerId);
  if (!mod) {
    res.status(403).json({ error: "Not authorized. Moderator role required." });
    return;
  }

  const [existing] = await db
    .select()
    .from(spawnedEnemiesTable)
    .where(and(eq(spawnedEnemiesTable.x, x), eq(spawnedEnemiesTable.y, y)));

  let enemy;
  if (existing) {
    const [updated] = await db
      .update(spawnedEnemiesTable)
      .set({ name: enemyName, level })
      .where(eq(spawnedEnemiesTable.id, existing.id))
      .returning();
    enemy = updated;
  } else {
    const [created] = await db
      .insert(spawnedEnemiesTable)
      .values({ x, y, name: enemyName, level })
      .returning();
    enemy = created;
  }

  if (mod.x === x && mod.y === y && !mod.enemyHp) {
    const maxHp = level * 30;
    await db
      .update(playersTable)
      .set({ enemyName, enemyHp: maxHp, enemyMaxHp: maxHp, enemyLevel: level })
      .where(eq(playersTable.id, playerId));
  }

  res.json({ id: enemy.id, x: enemy.x, y: enemy.y, name: enemy.name, level: enemy.level });
});

router.post("/admin/give-item", async (req, res): Promise<void> => {
  const parsed = AdminGiveItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { playerId, targetName, itemType, amount } = parsed.data;

  const mod = await getModerator(playerId);
  if (!mod) {
    res.status(403).json({ error: "Not authorized. Moderator role required." });
    return;
  }

  const allPlayers = await db.select().from(playersTable);
  const target = allPlayers.find(
    (p) => p.name.toLowerCase() === targetName.toLowerCase()
  );
  if (!target) {
    res.status(404).json({ error: `Player "${targetName}" not found` });
    return;
  }

  let updated;
  if (itemType === "potion") {
    const [row] = await db
      .update(playersTable)
      .set({ potions: target.potions + amount })
      .where(eq(playersTable.id, target.id))
      .returning();
    updated = row;
  } else {
    res.status(400).json({ error: "Unknown item type" });
    return;
  }

  res.json(getPlayerFromRow(updated));
});

router.post("/admin/spawn-dummy", async (req, res): Promise<void> => {
  const { playerId, name, x, y } = req.body ?? {};
  if (typeof playerId !== "number") {
    res.status(400).json({ error: "Missing playerId" });
    return;
  }
  const mod = await getModerator(playerId);
  if (!mod) {
    res.status(403).json({ error: "Not authorized. Moderator role required." });
    return;
  }
  const dummyName = (typeof name === "string" && name.trim()) || `Dummy_${Date.now() % 10000}`;
  const spawnX = typeof x === "number" ? x : mod.x;
  const spawnY = typeof y === "number" ? y : mod.y;
  const [dummy] = await db
    .insert(playersTable)
    .values({
      name: dummyName,
      hp: 100, maxHp: 100, gold: 0,
      x: spawnX, y: spawnY,
      potions: 0, level: 1, xp: 0,
      role: "dummy",
      world: mod.world,
    })
    .returning();
  res.status(201).json(getPlayerFromRow(dummy));
});

export default router;
