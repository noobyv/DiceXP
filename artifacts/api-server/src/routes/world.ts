import { Router, type IRouter } from "express";
import { db, pool, spawnedEnemiesTable } from "@workspace/db";

let wildernessExpiresAt = Date.now() + 60_000;
let wildernessVersion = 1;

const WILD_MONSTERS = [
  { name: "Forest Wolf", level: 1 },
  { name: "Bandit", level: 2 },
  { name: "Cave Troll", level: 2 },
  { name: "Swamp Hag", level: 3 },
  { name: "Dark Rider", level: 4 },
  { name: "Wyvern", level: 5 },
  { name: "Ogre", level: 3 },
  { name: "Assassin", level: 4 },
];

async function spawnWildernessMonsters() {
  const count = 5 + Math.floor(Math.random() * 5);
  for (let i = 0; i < count; i++) {
    const m = WILD_MONSTERS[Math.floor(Math.random() * WILD_MONSTERS.length)];
    await db.insert(spawnedEnemiesTable).values({
      x: Math.floor(Math.random() * 20),
      y: Math.floor(Math.random() * 20),
      name: m.name,
      level: m.level,
    });
  }
}

async function resetWilderness() {
  // Bump expiry and version FIRST — before any await — so the setInterval check
  // immediately sees a future expiry and cannot re-enter while DB work is in progress.
  wildernessExpiresAt = Date.now() + 60_000;
  wildernessVersion++;
  await pool.query(`
    UPDATE players
    SET world = 'housing',
        x = 35 + (random() * 3)::int,
        y = 35 + (random() * 3)::int,
        enemy_name = NULL,
        enemy_hp = NULL,
        enemy_max_hp = NULL,
        enemy_level = NULL
    WHERE world = 'wilderness'
  `);
  await pool.query("DELETE FROM spawned_enemies WHERE y < 200");
  await spawnWildernessMonsters();
}

export async function initWorld() {
  await pool.query(
    "ALTER TABLE players ADD COLUMN IF NOT EXISTS world text DEFAULT 'wilderness' NOT NULL"
  );
  await pool.query(
    "ALTER TABLE players ADD COLUMN IF NOT EXISTS potion_charges integer DEFAULT 3 NOT NULL"
  );
  await pool.query(
    "ALTER TABLE players ADD COLUMN IF NOT EXISTS next_potion_charge_at bigint"
  );
  await pool.query(
    "ALTER TABLE players ADD COLUMN IF NOT EXISTS bank jsonb NOT NULL DEFAULT '[]'"
  );
  await pool.query(
    "ALTER TABLE players ADD COLUMN IF NOT EXISTS bank_upgrades integer NOT NULL DEFAULT 0"
  );
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auction_listings (
      id SERIAL PRIMARY KEY,
      seller_id INTEGER NOT NULL,
      seller_name TEXT NOT NULL,
      item_name TEXT NOT NULL,
      item_data JSONB NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      price INTEGER NOT NULL,
      listed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await spawnWildernessMonsters();
  setInterval(async () => {
    try {
      if (Date.now() >= wildernessExpiresAt) {
        await resetWilderness();
      }
    } catch (err) {
      console.error("Wilderness reset error:", err);
    }
  }, 1_000);
}

const router: IRouter = Router();

router.get("/world-state", async (_req, res): Promise<void> => {
  const result = await pool.query(
    "SELECT COUNT(*) as count FROM players WHERE world = 'wilderness'"
  );
  const wildernessPlayers = parseInt(result.rows[0].count, 10);
  const wildernessSize = Math.round(20 * (1 + wildernessPlayers * 0.02));
  res.json({
    wildernessExpiresAt,
    wildernessVersion,
    wildernessSize,
    wildernessPlayers,
  });
});

router.post("/player/:id/return-home", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  const x = 35 + Math.floor(Math.random() * 4);
  const y = 35 + Math.floor(Math.random() * 4);
  await pool.query(
    "UPDATE players SET world = 'housing', x = $1, y = $2, enemy_name = NULL, enemy_hp = NULL, enemy_max_hp = NULL, enemy_level = NULL WHERE id = $3",
    [x, y, id]
  );
  res.json({ success: true, x, y });
});

router.post("/player/:id/enter-wilderness", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  const x = Math.floor(Math.random() * 20);
  const y = Math.floor(Math.random() * 20);
  await pool.query(
    "UPDATE players SET world = 'wilderness', x = $1, y = $2 WHERE id = $3",
    [x, y, id]
  );
  res.json({ success: true, x, y });
});

export default router;
