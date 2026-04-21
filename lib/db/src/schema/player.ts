import { pgTable, text, serial, integer, bigint, timestamp, json } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const playersTable = pgTable("players", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  hp: integer("hp").notNull().default(100),
  maxHp: integer("max_hp").notNull().default(100),
  gold: integer("gold").notNull().default(0),
  x: integer("x").notNull().default(5),
  y: integer("y").notNull().default(5),
  potions: integer("potions").notNull().default(3),
  level: integer("level").notNull().default(1),
  xp: integer("xp").notNull().default(0),
  role: text("role").notNull().default("player"),
  enemyName: text("enemy_name"),
  enemyHp: integer("enemy_hp"),
  enemyMaxHp: integer("enemy_max_hp"),
  enemyLevel: integer("enemy_level"),
  dungeonReturnX: integer("dungeon_return_x"),
  dungeonReturnY: integer("dungeon_return_y"),
  world: text("world").notNull().default("wilderness"),
  potionCharges: integer("potion_charges").notNull().default(3),
  nextPotionChargeAt: bigint("next_potion_charge_at", { mode: "number" }),
  lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  inventory: json("inventory").notNull().default([]),
  quickSlots: json("quick_slots").notNull().default([null, null, null, null]),
  bank: json("bank").notNull().default([]),
  bankUpgrades: integer("bank_upgrades").notNull().default(0),
});

export const insertPlayerSchema = createInsertSchema(playersTable).omit({
  id: true,
});
export type InsertPlayer = z.infer<typeof insertPlayerSchema>;
export type Player = typeof playersTable.$inferSelect;
