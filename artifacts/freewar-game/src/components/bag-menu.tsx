import { useState } from "react";
import { X, Package, Sword, Shield, FlaskConical, Trash2 } from "lucide-react";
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

type FilterTab = "all" | "equipment" | "consumable" | "resource";

const FILTER_LABELS: { key: FilterTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "equipment", label: "Equipment" },
  { key: "consumable", label: "Consumables" },
  { key: "resource", label: "Resources" },
];

function matchesFilter(item: InventoryItem, filter: FilterTab): boolean {
  if (filter === "all") return true;
  if (filter === "equipment") return item.type === "weapon" || item.type === "armor";
  return item.type === filter;
}

interface BagMenuProps {
  inventory: InventoryItem[];
  quickSlots: QuickSlot[];
  onClose: () => void;
  onUse: (itemName: string) => Promise<void>;
  onEquip: (itemName: string) => Promise<void>;
  onAssignSlot: (slot: number, itemName: string | null) => Promise<void>;
  onDrop: (itemName: string) => Promise<void>;
}

export default function BagMenu({
  inventory,
  quickSlots,
  onClose,
  onUse,
  onEquip,
  onAssignSlot,
  onDrop,
}: BagMenuProps) {
  const [filter, setFilter] = useState<FilterTab>("all");
  const [confirmDrop, setConfirmDrop] = useState<string | null>(null);

  const visible = inventory.filter(item => matchesFilter(item, filter));

  return (
    /* Full-screen overlay — backdrop dims + blocks the main UI */
    <div className="fixed inset-0 z-50">
      {/* Backdrop — semi-transparent, click to close */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel — bottom sheet that slides up over the backdrop */}
      <div className="absolute inset-x-0 bottom-0 top-12 flex flex-col bg-background rounded-t-2xl overflow-hidden shadow-2xl animate-in slide-in-from-bottom-4 duration-200">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0 bg-card rounded-t-2xl">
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

        {/* Quickslots */}
        <div className="px-4 pt-3 pb-3 border-b border-border/60 shrink-0 bg-card/40">
          <p className="text-[10px] font-medium text-muted-foreground/60 uppercase tracking-widest mb-2.5">
            Quickslots
          </p>
          <div className="flex gap-2">
            {quickSlots.map((qs, i) => {
              const item = qs ? inventory.find(it => it.itemName === qs.itemName) : null;
              return (
                <div key={i} className="flex-1 relative">
                  <div className={`rounded-lg border min-h-[52px] flex flex-col items-center justify-center px-1 py-1.5 gap-0.5
                    ${item ? "border-primary/30 bg-primary/10" : "border-dashed border-border/30 bg-muted/5"}`}>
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

        {/* Filter tabs */}
        <div className="flex gap-1 px-4 pt-2.5 pb-2 shrink-0">
          {FILTER_LABELS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`flex-1 py-1.5 rounded-md text-[11px] font-medium transition-colors border
                ${filter === key
                  ? "bg-primary/15 border-primary/40 text-primary"
                  : "border-border/30 text-muted-foreground/60 hover:text-foreground hover:border-border/60"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Inventory list */}
        <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-2.5">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-muted-foreground/40">
              <Package className="w-9 h-9" />
              <p className="text-sm">
                {inventory.length === 0 ? "Your bag is empty" : "Nothing in this category"}
              </p>
            </div>
          ) : (
            visible.map((item) => (
              <div key={item.itemName} className="rounded-xl border border-border/50 bg-card p-3.5 space-y-3">
                {/* Name + qty */}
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

                {/* Confirm drop */}
                {confirmDrop === item.itemName ? (
                  <div className="flex items-center gap-2 rounded-lg bg-destructive/10 border border-destructive/30 px-3 py-2">
                    <span className="text-xs text-destructive/80 flex-1">Drop this item?</span>
                    <button
                      onClick={async () => { await onDrop(item.itemName); setConfirmDrop(null); }}
                      className="px-3 py-1.5 rounded-md bg-destructive text-destructive-foreground text-xs font-semibold hover:bg-destructive/80 transition-colors"
                    >
                      Drop
                    </button>
                    <button
                      onClick={() => setConfirmDrop(null)}
                      className="px-3 py-1.5 rounded-md border border-border/60 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  /* Action buttons */
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.type === "consumable" && (
                      <Button size="sm" variant="outline" className="h-10 text-sm flex-1 min-w-[60px]"
                        onClick={() => onUse(item.itemName)}>
                        Use
                      </Button>
                    )}
                    {(item.type === "weapon" || item.type === "armor") && (
                      <Button size="sm" variant={item.equipped ? "default" : "outline"}
                        className="h-10 text-sm flex-1 min-w-[70px]"
                        onClick={() => onEquip(item.itemName)}>
                        {item.equipped ? "Unequip" : "Equip"}
                      </Button>
                    )}

                    {/* Quickslot assign — consumables only */}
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

                    {/* Drop button */}
                    <button
                      onClick={() => setConfirmDrop(item.itemName)}
                      className="ml-auto p-2 rounded-md text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
                      title="Drop item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

      </div>{/* end panel */}
    </div>
  );
}
