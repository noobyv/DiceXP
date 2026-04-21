import { X, Package, Sword, Shield, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";

export interface InventoryItem {
  itemName: string;
  type: "consumable" | "weapon" | "armor" | "resource";
  quantity: number;
  rarity: "common" | "uncommon" | "rare" | "epic";
  stats: { healAmount?: number; attackBonus?: number; defenseBonus?: number };
  equipped?: boolean;
}
export type QuickSlot = { itemName: string } | null;

const RARITY_COLORS: Record<string, string> = {
  common: "text-zinc-400",
  uncommon: "text-green-400",
  rare: "text-blue-400",
  epic: "text-purple-400",
};

const TYPE_ICONS: Record<string, ReactNode> = {
  consumable: <FlaskConical className="w-3.5 h-3.5 text-green-400 shrink-0" />,
  weapon: <Sword className="w-3.5 h-3.5 text-orange-400 shrink-0" />,
  armor: <Shield className="w-3.5 h-3.5 text-blue-400 shrink-0" />,
  resource: <Package className="w-3.5 h-3.5 text-zinc-400 shrink-0" />,
};

interface BagMenuProps {
  inventory: InventoryItem[];
  quickSlots: QuickSlot[];
  onClose: () => void;
  onUse: (itemName: string) => Promise<void>;
  onEquip: (itemName: string) => Promise<void>;
  onAssignSlot: (slot: number, itemName: string | null) => Promise<void>;
}

export default function BagMenu({ inventory, quickSlots, onClose, onUse, onEquip, onAssignSlot }: BagMenuProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0 bg-card">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-emerald-400" />
          <span className="text-sm font-serif text-emerald-400">Bag</span>
          <span className="text-xs text-muted-foreground/60">({inventory.length} items)</span>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-md hover:bg-muted/30 transition-colors text-muted-foreground hover:text-foreground"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Quickslots section */}
      <div className="px-4 pt-3 pb-3 border-b border-border/60 shrink-0 bg-card/40">
        <p className="text-[10px] font-medium text-muted-foreground/60 uppercase tracking-widest mb-2.5">
          Quickslots — tap a slot number in the list below to assign
        </p>
        <div className="flex gap-2">
          {quickSlots.map((qs, i) => {
            const item = qs ? inventory.find(it => it.itemName === qs.itemName) : null;
            return (
              <div key={i} className="flex-1 relative">
                <div
                  className={`rounded-lg border min-h-[56px] flex flex-col items-center justify-center px-1 py-1.5 gap-0.5
                    ${item
                      ? "border-primary/30 bg-primary/10"
                      : "border-dashed border-border/30 bg-muted/5"}`}
                >
                  <span className="text-[8px] text-muted-foreground/40 absolute top-1 left-1.5">Q{i + 1}</span>
                  {item ? (
                    <>
                      <span className={`text-[9px] font-semibold text-center leading-tight w-full truncate px-1 ${RARITY_COLORS[item.rarity]}`}>
                        {item.itemName.length > 9 ? item.itemName.slice(0, 8) + "…" : item.itemName}
                      </span>
                      <span className="text-[8px] text-muted-foreground/60">×{item.quantity}</span>
                      <button
                        onClick={() => onAssignSlot(i, null)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center hover:bg-destructive/80 transition-colors shadow"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <span className="text-muted-foreground/20 text-xl leading-none">+</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inventory list */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
        {inventory.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground/40">
            <Package className="w-10 h-10" />
            <p className="text-sm">Your bag is empty</p>
          </div>
        ) : (
          inventory.map((item) => (
            <div
              key={item.itemName}
              className="rounded-xl border border-border/50 bg-card p-3.5 space-y-3"
            >
              {/* Item name + qty */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {TYPE_ICONS[item.type]}
                  <span className={`text-sm font-medium truncate ${RARITY_COLORS[item.rarity]}`}>
                    {item.itemName}
                  </span>
                  {item.equipped && (
                    <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/30 font-medium">
                      EQ
                    </span>
                  )}
                </div>
                <span className="text-sm font-bold text-muted-foreground shrink-0">×{item.quantity}</span>
              </div>

              {/* Stats */}
              {(item.stats.healAmount || item.stats.attackBonus || item.stats.defenseBonus) && (
                <p className="text-[11px] text-muted-foreground/60 font-mono tracking-tight">
                  {item.stats.healAmount ? `+${item.stats.healAmount} HP  ` : ""}
                  {item.stats.attackBonus ? `+${item.stats.attackBonus} ATK  ` : ""}
                  {item.stats.defenseBonus ? `+${item.stats.defenseBonus} DEF` : ""}
                </p>
              )}

              {/* Action buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                {item.type === "consumable" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-10 text-sm flex-1 min-w-[70px]"
                    onClick={() => onUse(item.itemName)}
                  >
                    Use
                  </Button>
                )}
                {(item.type === "weapon" || item.type === "armor") && (
                  <Button
                    size="sm"
                    variant={item.equipped ? "default" : "outline"}
                    className="h-10 text-sm flex-1 min-w-[80px]"
                    onClick={() => onEquip(item.itemName)}
                  >
                    {item.equipped ? "Unequip" : "Equip"}
                  </Button>
                )}

                {/* Quickslot assign — only for consumables */}
                {item.type === "consumable" && (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-[10px] text-muted-foreground/50 shrink-0">→ Slot</span>
                    {[0, 1, 2, 3].map((slot) => {
                      const assigned = quickSlots[slot]?.itemName === item.itemName;
                      return (
                        <button
                          key={slot}
                          onClick={() => onAssignSlot(slot, assigned ? null : item.itemName)}
                          className={`w-8 h-10 rounded-lg text-xs font-bold border transition-colors
                            ${assigned
                              ? "bg-primary text-primary-foreground border-primary"
                              : "border-border/60 text-muted-foreground hover:border-primary/50 hover:text-foreground"}`}
                        >
                          {slot + 1}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
