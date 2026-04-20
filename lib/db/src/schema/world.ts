import { pgTable, text, serial, integer } from "drizzle-orm/pg-core";

export const tilesTable = pgTable("tiles", {
  id: serial("id").primaryKey(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  tileType: text("tile_type").notNull().default("wilderness"),
});

export const spawnedEnemiesTable = pgTable("spawned_enemies", {
  id: serial("id").primaryKey(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  name: text("name").notNull(),
  level: integer("level").notNull().default(1),
});

export type Tile = typeof tilesTable.$inferSelect;
export type SpawnedEnemy = typeof spawnedEnemiesTable.$inferSelect;
