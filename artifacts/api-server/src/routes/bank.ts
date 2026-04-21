import { Router, type IRouter } from "express";
import { eq, ne } from "drizzle-orm";
import { db, playersTable, auctionListingsTable } from "@workspace/db";
import type { InventoryItem } from "./inventory";

const router: IRouter = Router();

function getInv(player: typeof playersTable.$inferSelect): InventoryItem[] {
  return (player.inventory as InventoryItem[] | null) ?? [];
}
function getBank(player: typeof playersTable.$inferSelect): InventoryItem[] {
  return (player.bank as InventoryItem[] | null) ?? [];
}

// ── Bank ─────────────────────────────────────────────────────────────────────

router.get("/player/:id/bank", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }
  res.json({ bank: getBank(player) });
});

router.post("/player/:id/bank/deposit", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  const quantity = typeof req.body?.quantity === "number" ? Math.max(1, req.body.quantity) : 1;
  if (!itemName) { res.status(400).json({ error: "Missing itemName" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const invIdx = inventory.findIndex(i => i.itemName === itemName);
  if (invIdx === -1) { res.status(400).json({ error: "Item not in inventory" }); return; }

  const invItem = inventory[invIdx];
  const qty = Math.min(quantity, invItem.quantity);

  invItem.quantity -= qty;
  if (invItem.quantity <= 0) inventory.splice(invIdx, 1);
  else inventory[invIdx] = invItem;

  const bank = getBank(player);
  const bankIdx = bank.findIndex(i => i.itemName === itemName);
  if (bankIdx >= 0) bank[bankIdx].quantity += qty;
  else bank.push({ ...invItem, quantity: qty, equipped: false });

  const [updated] = await db
    .update(playersTable)
    .set({ inventory, bank } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated), bank: getBank(updated) });
});

router.post("/player/:id/bank/withdraw", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  const quantity = typeof req.body?.quantity === "number" ? Math.max(1, req.body.quantity) : 1;
  if (!itemName) { res.status(400).json({ error: "Missing itemName" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, id));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const bank = getBank(player);
  const bankIdx = bank.findIndex(i => i.itemName === itemName);
  if (bankIdx === -1) { res.status(400).json({ error: "Item not in bank" }); return; }

  const bankItem = bank[bankIdx];
  const qty = Math.min(quantity, bankItem.quantity);

  bankItem.quantity -= qty;
  if (bankItem.quantity <= 0) bank.splice(bankIdx, 1);
  else bank[bankIdx] = bankItem;

  const inventory = getInv(player);
  const invIdx = inventory.findIndex(i => i.itemName === itemName);
  if (invIdx >= 0) inventory[invIdx].quantity += qty;
  else inventory.push({ ...bankItem, quantity: qty });

  const [updated] = await db
    .update(playersTable)
    .set({ inventory, bank } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, id))
    .returning();
  res.json({ inventory: getInv(updated), bank: getBank(updated) });
});

// ── Auction House ─────────────────────────────────────────────────────────────

router.get("/auction/listings", async (_req, res): Promise<void> => {
  const listings = await db
    .select()
    .from(auctionListingsTable)
    .orderBy(auctionListingsTable.listedAt);
  res.json({ listings });
});

router.post("/auction/list", async (req, res): Promise<void> => {
  const playerId = typeof req.body?.playerId === "number" ? req.body.playerId : null;
  const itemName = typeof req.body?.itemName === "string" ? req.body.itemName : null;
  const quantity = typeof req.body?.quantity === "number" ? Math.max(1, req.body.quantity) : 1;
  const price = typeof req.body?.price === "number" ? req.body.price : null;
  if (!playerId || !itemName || !price || price < 1) {
    res.status(400).json({ error: "Missing or invalid fields" }); return;
  }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const invIdx = inventory.findIndex(i => i.itemName === itemName);
  if (invIdx === -1) { res.status(400).json({ error: "Item not in inventory" }); return; }

  const invItem = inventory[invIdx];
  const qty = Math.min(quantity, invItem.quantity);

  invItem.quantity -= qty;
  if (invItem.quantity <= 0) inventory.splice(invIdx, 1);
  else inventory[invIdx] = invItem;

  await db
    .update(playersTable)
    .set({ inventory } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, playerId));

  const [listing] = await db.insert(auctionListingsTable).values({
    sellerId: playerId,
    sellerName: player.name,
    itemName,
    itemData: invItem,
    quantity: qty,
    price,
  }).returning();

  res.json({ listing, inventory });
});

router.post("/auction/:id/buy", async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id);
  const buyerId = typeof req.body?.playerId === "number" ? req.body.playerId : null;
  if (isNaN(listingId) || !buyerId) { res.status(400).json({ error: "Invalid request" }); return; }

  const [listing] = await db
    .select().from(auctionListingsTable)
    .where(eq(auctionListingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.sellerId === buyerId) { res.status(400).json({ error: "Cannot buy your own listing" }); return; }

  const [buyer] = await db.select().from(playersTable).where(eq(playersTable.id, buyerId));
  if (!buyer) { res.status(404).json({ error: "Buyer not found" }); return; }
  if (buyer.gold < listing.price) { res.status(400).json({ error: "Not enough gold" }); return; }

  const inventory = getInv(buyer);
  const existingIdx = inventory.findIndex(i => i.itemName === listing.itemName);
  const itemData = listing.itemData as InventoryItem;
  if (existingIdx >= 0) inventory[existingIdx].quantity += listing.quantity;
  else inventory.push({ ...itemData, quantity: listing.quantity, equipped: false });

  await db
    .update(playersTable)
    .set({ gold: buyer.gold - listing.price, inventory } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, buyerId));

  // Give gold to seller
  const [seller] = await db.select().from(playersTable).where(eq(playersTable.id, listing.sellerId));
  if (seller) {
    await db
      .update(playersTable)
      .set({ gold: seller.gold + listing.price } as Partial<typeof playersTable.$inferInsert>)
      .where(eq(playersTable.id, listing.sellerId));
  }

  await db.delete(auctionListingsTable).where(eq(auctionListingsTable.id, listingId));
  res.json({ success: true, goldSpent: listing.price });
});

router.post("/auction/:id/cancel", async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id);
  const playerId = typeof req.body?.playerId === "number" ? req.body.playerId : null;
  if (isNaN(listingId) || !playerId) { res.status(400).json({ error: "Invalid request" }); return; }

  const [listing] = await db
    .select().from(auctionListingsTable)
    .where(eq(auctionListingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.sellerId !== playerId) { res.status(403).json({ error: "Not your listing" }); return; }

  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  const inventory = getInv(player);
  const itemData = listing.itemData as InventoryItem;
  const existingIdx = inventory.findIndex(i => i.itemName === listing.itemName);
  if (existingIdx >= 0) inventory[existingIdx].quantity += listing.quantity;
  else inventory.push({ ...itemData, quantity: listing.quantity, equipped: false });

  await db
    .update(playersTable)
    .set({ inventory } as Partial<typeof playersTable.$inferInsert>)
    .where(eq(playersTable.id, playerId));

  await db.delete(auctionListingsTable).where(eq(auctionListingsTable.id, listingId));
  res.json({ success: true });
});

export default router;
