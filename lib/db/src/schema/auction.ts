import { pgTable, serial, integer, text, json, timestamp } from "drizzle-orm/pg-core";

export const auctionListingsTable = pgTable("auction_listings", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id").notNull(),
  sellerName: text("seller_name").notNull(),
  itemName: text("item_name").notNull(),
  itemData: json("item_data").notNull(),
  quantity: integer("quantity").notNull().default(1),
  price: integer("price").notNull(),
  listedAt: timestamp("listed_at").notNull().defaultNow(),
});

export type AuctionListing = typeof auctionListingsTable.$inferSelect;
