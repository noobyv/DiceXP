import { Router, type IRouter } from "express";
import { db, pool, spawnedEnemiesTable } from "@workspace/db";

let wildernessExpiresAt = Date.now() + 60_000;
let wildernessVersion = 1;

// ── Wilderness map sizing ─────────────────────────────────────────────────────
// totalFields = 60 + onlinePlayers → dim = ceil(sqrt(totalFields))
// Bounds: x/y in [0, wildernessMapSize - 1]
let wildernessMapSize = Math.ceil(Math.sqrt(60)); // default: 8 (8×8 = 64 tiles)

function computeWildernessSize(players: number): number {
  return Math.ceil(Math.sqrt(60 + players));
}

export function getWildernessBounds(): { min: number; max: number } {
  return { min: 0, max: wildernessMapSize - 1 };
}

// ── Monster list ─────────────────────────────────────────────────────────────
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
  const { max } = getWildernessBounds();
  const dim = max + 1;
  const count = 5 + Math.floor(Math.random() * 5);
  for (let i = 0; i < count; i++) {
    const m = WILD_MONSTERS[Math.floor(Math.random() * WILD_MONSTERS.length)];
    await db.insert(spawnedEnemiesTable).values({
      x: Math.floor(Math.random() * dim),
      y: Math.floor(Math.random() * dim),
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

  // Recalculate map size based on current player count before resetting
  const countResult = await pool.query(
    "SELECT COUNT(*) as count FROM players WHERE world = 'wilderness'"
  );
  wildernessMapSize = computeWildernessSize(parseInt(countResult.rows[0].count, 10));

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

  // Seed initial size from current wilderness player count
  try {
    const countResult = await pool.query(
      "SELECT COUNT(*) as count FROM players WHERE world = 'wilderness'"
    );
    wildernessMapSize = computeWildernessSize(parseInt(countResult.rows[0].count, 10));
  } catch {
    wildernessMapSize = Math.ceil(Math.sqrt(60));
  }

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
  const { min: wildernessMin, max: wildernessMax } = getWildernessBounds();
  res.json({
    wildernessExpiresAt,
    wildernessVersion,
    wildernessSize: wildernessMapSize,
    wildernessPlayers,
    wildernessMin,
    wildernessMax,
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
  const { max } = getWildernessBounds();
  const dim = max + 1;
  const x = Math.floor(Math.random() * dim);
  const y = Math.floor(Math.random() * dim);
  await pool.query(
    "UPDATE players SET world = 'wilderness', x = $1, y = $2 WHERE id = $3",
    [x, y, id]
  );
  res.json({ success: true, x, y });
});

export default router;
