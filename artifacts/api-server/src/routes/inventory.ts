import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, playersTable } from "@workspace/db";

const router: IRouter = Router();

export type InventoryItem = {
  itemName: string;
  type: "consumable" | "weapon" | "armor" | "resource";
  quantity: number;
  rarity: "common" | "uncommon" | "rare" | "epic";
  stats: { healAmount?: number; attackBonus?: number; defenseBonus?: number };
  equipped?: boolean;
};
export type QuickSlot = { itemName: string } | null;

export const STARTING_INVENTORY: InventoryItem[] = [
  { itemName: "Minor Health Potion", type: "consumable", quantity: 2, rarity: "common", stats: { healAmount: 40 } },
  { itemName: "Iron Sword", type: "weapon", quantity: 1, rarity: "uncommon", stats: { attackBonus: 3 } },
  { itemName: "Leather Vest", type: "armor", quantity: 1, rarity: "common", stats: { defenseBonus: 2 } },
];

export const LOOT_TABLE: (InventoryItem & { chance: number })[] = [
  { itemName: "Minor Health Potion", type: "consumable", quantity: 1, rarity: "common", stats: { healAmount: 40 }, chance: 0.35 },
  { itemName: "Greater Health Potion", type: "consumable", quantity: 1, rarity: "uncommon", stats: { healAmount: 80 }, chance: 0.15 },
  { itemName: "Iron Sword", type: "weapon", quantity: 1, rarity: "uncommon", stats: { attackBonus: 3 }, chance: 0.08 },
  { itemName: "Steel Sword", type: "weapon", quantity: 1, rarity: "rare", stats: { attackBonus: 6 }, chance: 0.03 },
  { itemName: "Leather Vest", type: "armor", quantity: 1, rarity: "common", stats: { defenseBonus: 2 }, chance: 0.06 },
  { itemName: "Chain Mail", type: "armor", quantity: 1, rarity: "uncommon", stats: { defenseBonus: 4 }, chance: 0.05 },
  { itemName: "Shadow Blade", type: "weapon", quantity: 1, rarity: "epic", stats: { attackBonus: 12 }, chance: 0.01 },
];

function getInv(player: typeof playersTable.$inferSelect): InventoryItem[] {
  return (player.inventory as InventoryItem[] | null) ?? [];
}
function getSlots(player: typeof playersTable.$inferSelect): QuickSlot[] {
  return (player.quickSlots as QuickSlot[] | null) ?? [null, null, null, null];
}

router.get("/player/:id/inventory", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }
  res.json({ inventory: getInv(player), quickSlots: getSlots(player) });
});

router.post("/player/:id/inventory/use", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  if (!itemName) { res.status(400).json({ error: "Missing itemName" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const idx = inventory.findIndex(i => i.itemName === itemName);
  if (idx === -1) { res.status(400).json({ error: "Item not in inventory" }); return; }
  const item = inventory[idx];
  if (item.type !== "consumable") { res.status(400).json({ error: "Not a consumable" }); return; }

  const updates: Record<string, unknown> = {};
  if (item.stats.healAmount) {
    updates.hp = Math.min(player.maxHp, player.hp + item.stats.healAmount);
  }

  item.quantity -= 1;
  let quickSlots = getSlots(player);
  if (item.quantity <= 0) {
    inventory.splice(idx, 1);
    quickSlots = quickSlots.map(s => s?.itemName === itemName ? null : s);
  } else {
    inventory[idx] = item;
  }
  updates.inventory = inventory;
  updates.quickSlots = quickSlots;

  const [updated] = await db
    .update(playersTable)
    .set(updates as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated), quickSlots: getSlots(updated), hp: updated.hp });
});

router.post("/player/:id/inventory/equip", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  if (!itemName) { res.status(400).json({ error: "Missing itemName" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const idx = inventory.findIndex(i => i.itemName === itemName);
  if (idx === -1) { res.status(400).json({ error: "Item not found" }); return; }
  const item = inventory[idx];
  if (item.type !== "weapon" && item.type !== "armor") { res.status(400).json({ error: "Not equippable" }); return; }

  const nowEquipped = !item.equipped;
  inventory.forEach((it, i) => {
    if (it.type === item.type && it.equipped) inventory[i] = { ...it, equipped: false };
  });
  inventory[idx] = { ...item, equipped: nowEquipped };

  const [updated] = await db
    .update(playersTable)
    .set({ inventory } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated) });
});

router.post("/player/:id/quickslot/assign", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const slot = typeof req.body?.slot === "number" ? req.body.slot : -1;
  const itemName: string | null = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  if (slot < 0 || slot > 3) { res.status(400).json({ error: "Invalid slot (0-3)" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  if (itemName !== null && !inventory.find(i => i.itemName === itemName)) {
    res.status(400).json({ error: "Item not in inventory" }); return;
  }

  const quickSlots = getSlots(player);
  quickSlots[slot] = itemName ? { itemName } : null;

  const [updated] = await db
    .update(playersTable)
    .set({ quickSlots } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ quickSlots: getSlots(updated) });
});

router.post("/player/:id/quickslot/use", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const slot = typeof req.body?.slot === "number" ? req.body.slot : -1;
  if (slot < 0 || slot > 3) { res.status(400).json({ error: "Invalid slot (0-3)" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const quickSlots = getSlots(player);
  const qs = quickSlots[slot];
  if (!qs) { res.status(400).json({ error: "Slot is empty" }); return; }

  const inventory = getInv(player);
  const idx = inventory.findIndex(i => i.itemName === qs.itemName);
  if (idx === -1) { res.status(400).json({ error: "Item no longer in inventory" }); return; }
  const item = inventory[idx];
  if (item.type !== "consumable") { res.status(400).json({ error: "Only consumables can be used from quickslots" }); return; }

  const updates: Record<string, unknown> = {};
  if (item.stats.healAmount) {
    updates.hp = Math.min(player.maxHp, player.hp + item.stats.healAmount);
  }

  item.quantity -= 1;
  let newQuickSlots = quickSlots;
  if (item.quantity <= 0) {
    inventory.splice(idx, 1);
    newQuickSlots = quickSlots.map(s => s?.itemName === qs.itemName ? null : s);
  } else {
    inventory[idx] = item;
  }
  updates.inventory = inventory;
  updates.quickSlots = newQuickSlots;

  const [updated] = await db
    .update(playersTable)
    .set(updates as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated), quickSlots: getSlots(updated), hp: updated.hp });
});

router.post("/player/:id/inventory/drop", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  if (!itemName) { res.status(400).json({ error: "Missing itemName" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const idx = inventory.findIndex(i => i.itemName === itemName);
  if (idx === -1) { res.status(400).json({ error: "Item not in inventory" }); return; }

  inventory.splice(idx, 1);
  const quickSlots = getSlots(player).map(s => s?.itemName === itemName ? null : s);

  const [updated] = await db
    .update(playersTable)
    .set({ inventory, quickSlots } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated), quickSlots: getSlots(updated) });
});

export default router;
