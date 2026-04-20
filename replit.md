# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Contains a browser RPG game inspired by Freewar, with a React frontend and Express backend.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + TailwindCSS

## Project: Browser RPG (Freewar Lite)

### Frontend (`artifacts/freewar-game/`)
- Single-page game at `/`
- Mobile-friendly with big touch controls
- Dark fantasy visual theme
- Admin panel for moderators (violet-themed, collapsible)

### Backend (`artifacts/api-server/`)
- Express API at `/api`
- Routes: player.ts (player CRUD + GET /tiles), combat.ts (monster + PvP), admin.ts (world editor)

### Database Schema
- `lib/db/src/schema/player.ts` — `players` table: id, name, hp, maxHp, gold, x, y, potions, level, xp, role, enemyName, enemyHp, enemyMaxHp, enemyLevel
- `lib/db/src/schema/world.ts` — `tiles` table (id, x, y, tileType), `spawned_enemies` table (id, x, y, name, level)

### Game Features
1. **Player system**: name, HP, gold, position (x,y), level, XP, role (player/moderator)
2. **Map system**: 20x20 grid, 4-directional movement, custom tile types shown with distinct colors
3. **Combat system**: random encounters on move, spawned permanent enemies, attack/defend turns, XP and gold rewards
4. **Multiplayer**: other players visible on map, PvP combat when sharing a tile
5. **Dice movement**: roll d6 to get movement steps, spend one step per tile
6. **Inventory**: health potions (restore 40% of max HP)
7. **Progression**: level up every 100 XP, max HP increases

### Moderator / Admin System
- Role field on players: "player" (default) or "moderator"
- Set by entering the moderator code (`SHADOW_MOD` by default, or `ADMIN_CODE` env var) on character creation
- Moderators see "MOD" badge in header and an Admin Panel below the map
- Admin Panel features:
  - Quick tile buttons for current position (City / Wilderness / Dungeon)
  - Spawn enemy at current position
  - Create Tile form (x, y, type)
  - Spawn Enemy form (name, x, y, level)
  - Give Item form (target player name, amount, type=potion)
  - Command bar: natural language commands parsed by regex

### Admin Command Syntax
- `create city at 5,3` / `create wilderness at X,Y` / `create dungeon at X,Y`
- `create city` (no coords = use current position)
- `spawn goblin at 5,3` / `spawn dragon at 2,8 level 5`
- `spawn dragon level 3` (no coords = current position)
- `give potion to PlayerName` / `give 5 potions to PlayerName`

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## Notes

- After running codegen, manually reset `lib/api-zod/src/index.ts` to only export from `./generated/api` (not `./generated/types`) to avoid duplicate export conflicts.
- Player IDs stored in browser localStorage under key `freewar_player_id`

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
