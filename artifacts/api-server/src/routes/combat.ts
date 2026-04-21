import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, pool, playersTable, spawnedEnemiesTable } from "@workspace/db";
import {
  AttackEnemyParams,
  GetEncounterParams,
  AttackPlayerBody,
} from "@workspace/api-zod";
import { getPlayerFromRow } from "./player";
import { LOOT_TABLE, type InventoryItem } from "./inventory";

const router: IRouter = Router();

const XP_PER_LEVEL = 100;

function getEnemyFromRow(row: typeof playersTable.$inferSelect) {
  if (!row.enemyName || !row.enemyHp || !row.enemyMaxHp || !row.enemyLevel) return null;
  return {
    name: row.enemyName,
    hp: row.enemyHp,
    maxHp: row.enemyMaxHp,
    level: row.enemyLevel,
  };
}

router.get("/combat/:id/encounter", async (req, res): Promise<void> => {
  const params = GetEncounterParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.json({ hasEnemy: false, enemy: null });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.json({ hasEnemy: false, enemy: null });
    return;
  }
  const enemy = getEnemyFromRow(player);
  res.json({ hasEnemy: !!enemy, enemy });
});

router.post("/combat/:id/attack", async (req, res): Promise<void> => {
  const params = AttackEnemyParams.safeParse({ id: req.params.id });
  if (!params.success) {
    res.status(400).json({ error: "Invalid player ID" });
    return;
  }
  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, params.data.id));
  if (!player) {
    res.status(400).json({ error: "Player not found" });
    return;
  }
  if (!player.enemyHp || !player.enemyName || !player.enemyMaxHp || !player.enemyLevel) {
    res.status(400).json({ error: "No enemy to attack" });
    return;
  }

  const playerAtk = Math.floor(10 + player.level * 5 + Math.random() * 10);
  const enemyAtk = Math.floor(5 + player.enemyLevel * 3 + Math.random() * 8);
  const newEnemyHp = player.enemyHp - playerAtk;
  const newPlayerHp = player.hp - enemyAtk;

  let message = "";
  let enemyDefeated = false;
  let xpGained = 0;
  let goldGained = 0;
  let leveledUp = false;
  let playerDied = false;
  const updates: Partial<typeof playersTable.$inferInsert> = {};

  if (newEnemyHp <= 0) {
    enemyDefeated = true;
    xpGained = player.enemyLevel * 30;
    goldGained = player.enemyLevel * 10 + Math.floor(Math.random() * 20);
    const newXp = player.xp + xpGained;
    const newLevel = Math.floor(newXp / XP_PER_LEVEL) + 1;
    leveledUp = newLevel > player.level;
    const newMaxHp = leveledUp ? player.maxHp + 10 : player.maxHp;
    message = `You defeated the ${player.enemyName}! Gained ${xpGained} XP and ${goldGained} gold.`;
    if (leveledUp) message += ` Level up! You are now level ${newLevel}!`;
    updates.enemyName = null;
    updates.enemyHp = null;
    updates.enemyMaxHp = null;
    updates.enemyLevel = null;
    updates.xp = newXp;
    updates.gold = player.gold + goldGained;
    updates.level = newLevel;
    updates.maxHp = newMaxHp;
    updates.potions = player.potions + (leveledUp ? 1 : 0);
    updates.hp = Math.max(1, newPlayerHp);
    const drops = LOOT_TABLE.filter(l => Math.random() < l.chance);
    if (drops.length > 0) {
      const currentInventory: InventoryItem[] = (player.inventory as InventoryItem[] | null) ?? [];
      for (const drop of drops) {
        const existing = currentInventory.find(i => i.itemName === drop.itemName);
        if (existing) { existing.quantity += 1; } else { currentInventory.push({ ...drop }); }
      }
      (updates as Record<string, unknown>).inventory = currentInventory;
      message += ` Loot: ${drops.map(d => d.itemName).join(", ")}!`;
    }
  } else if (newPlayerHp <= 0) {
    playerDied = true;
    message = `The ${player.enemyName} has slain you!`;
    updates.hp = 1;
    updates.enemyName = null;
    updates.enemyHp = null;
    updates.enemyMaxHp = null;
    updates.enemyLevel = null;
    updates.gold = Math.floor(player.gold / 2);
  } else {
    message = `You hit the ${player.enemyName} for ${playerAtk}. The ${player.enemyName} hits you for ${enemyAtk}.`;
    updates.hp = newPlayerHp;
    updates.enemyHp = newEnemyHp;
  }

  const [updated] = await db
    .update(playersTable)
    .set(updates)
    .where(eq(playersTable.id, params.data.id))
    .returning();

  if (enemyDefeated || playerDied) {
    await pool.query(
      "DELETE FROM spawned_enemies WHERE x = $1 AND y = $2 AND name = $3",
      [player.x, player.y, player.enemyName]
    );
  }

  const enemyForResponse = enemyDefeated || playerDied
    ? { name: player.enemyName, hp: 0, maxHp: player.enemyMaxHp, level: player.enemyLevel }
    : { name: player.enemyName, hp: Math.max(0, newEnemyHp), maxHp: player.enemyMaxHp, level: player.enemyLevel };

  res.json({
    player: getPlayerFromRow(updated),
    enemy: enemyForResponse,
    playerDamage: playerAtk,
    enemyDamage: enemyAtk,
    message,
    enemyDefeated,
    xpGained,
    goldGained,
    playerDied,
    leveledUp,
  });
});

router.post("/combat/attack-player", async (req, res): Promise<void> => {
  const parsed = AttackPlayerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid attack data" });
    return;
  }

  const { attackerId, targetId } = parsed.data;

  if (attackerId === targetId) {
    res.status(400).json({ error: "Cannot attack yourself" });
    return;
  }

  const [attacker] = await db.select().from(playersTable).where(eq(playersTable.id, attackerId));
  const [target] = await db.select().from(playersTable).where(eq(playersTable.id, targetId));

  if (!attacker || !target) {
    res.status(400).json({ error: "Player not found" });
    return;
  }

  if (attacker.world === "housing" || target.world === "housing") {
    res.status(400).json({ error: "PvP is disabled in Town" });
    return;
  }

  if (attacker.x !== target.x || attacker.y !== target.y) {
    res.status(400).json({ error: "Target is not at your position" });
    return;
  }

  const attackerDmg = Math.floor(8 + attacker.level * 4 + Math.random() * 12);
  const targetDmg = Math.floor(4 + target.level * 2 + Math.random() * 8);

  const newTargetHp = Math.max(0, target.hp - attackerDmg);
  const newAttackerHp = Math.max(0, attacker.hp - targetDmg);

  const targetDefeated = newTargetHp <= 0;
  const attackerDied = newAttackerHp <= 0;

  const goldStolen = targetDefeated ? Math.floor(target.gold * 0.3) : 0;

  let message = "";
  if (targetDefeated) {
    message = `${attacker.name} defeated ${target.name} and stole ${goldStolen} gold!`;
  } else if (attackerDied) {
    message = `${target.name} fought back and defeated ${attacker.name}!`;
  } else {
    message = `${attacker.name} hit ${target.name} for ${attackerDmg}. ${target.name} struck back for ${targetDmg}.`;
  }

  const [updatedAttacker] = await db
    .update(playersTable)
    .set({
      hp: targetDefeated ? newAttackerHp : Math.max(1, newAttackerHp),
      gold: attacker.gold + goldStolen,
    })
    .where(eq(playersTable.id, attackerId))
    .returning();

  const [updatedTarget] = await db
    .update(playersTable)
    .set({
      hp: Math.max(1, newTargetHp),
      gold: targetDefeated ? Math.max(0, target.gold - goldStolen) : target.gold,
    })
    .where(eq(playersTable.id, targetId))
    .returning();

  res.json({
    attacker: getPlayerFromRow(updatedAttacker),
    target: getPlayerFromRow(updatedTarget),
    attackerDamage: attackerDmg,
    targetDamage: targetDmg,
    message,
    targetDefeated,
    goldStolen,
    attackerDied,
  });
});

export default router;
