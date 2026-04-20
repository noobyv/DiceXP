import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, playersTable } from "@workspace/db";

const router: IRouter = Router();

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

function getEnemyFromRow(row: typeof playersTable.$inferSelect) {
  if (!row.enemyName || !row.enemyHp || !row.enemyMaxHp || !row.enemyLevel) return null;
  return {
    name: row.enemyName,
    hp: row.enemyHp,
    maxHp: row.enemyMaxHp,
    level: row.enemyLevel,
  };
}

router.get("/combat/encounter", async (req, res): Promise<void> => {
  const [player] = await db.select().from(playersTable).limit(1);
  if (!player) {
    res.json({ hasEnemy: false, enemy: null });
    return;
  }

  const enemy = getEnemyFromRow(player);
  res.json({ hasEnemy: !!enemy, enemy });
});

router.post("/combat/attack", async (req, res): Promise<void> => {
  const [player] = await db.select().from(playersTable).limit(1);
  if (!player) {
    res.status(400).json({ error: "No player found" });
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
    const potionReward = leveledUp ? 1 : 0;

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
    updates.potions = player.potions + potionReward;

    if (newPlayerHp <= 0) {
      updates.hp = player.hp;
    } else {
      updates.hp = Math.max(1, newPlayerHp);
    }
  } else if (newPlayerHp <= 0) {
    playerDied = true;
    message = `The ${player.enemyName} has slain you! Your journey ends here.`;

    updates.hp = 1;
    updates.enemyName = null;
    updates.enemyHp = null;
    updates.enemyMaxHp = null;
    updates.enemyLevel = null;
    updates.gold = Math.floor(player.gold / 2);
  } else {
    message = `You hit the ${player.enemyName} for ${playerAtk} damage. The ${player.enemyName} hits you for ${enemyAtk} damage.`;
    updates.hp = newPlayerHp;
    updates.enemyHp = newEnemyHp;
  }

  const [updated] = await db
    .update(playersTable)
    .set(updates)
    .where(eq(playersTable.id, player.id))
    .returning();

  const enemy = getEnemyFromRow(
    enemyDefeated || playerDied
      ? updated
      : {
          ...updated,
          enemyHp: newEnemyHp,
          enemyMaxHp: player.enemyMaxHp,
          enemyName: player.enemyName,
          enemyLevel: player.enemyLevel,
        }
  );

  res.json({
    player: getPlayerFromRow(updated),
    enemy: enemy ?? {
      name: player.enemyName,
      hp: Math.max(0, newEnemyHp),
      maxHp: player.enemyMaxHp,
      level: player.enemyLevel,
    },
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

export default router;
