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

### Backend (`artifacts/api-server/`)
- Express API at `/api`
- Endpoints: `/player`, `/player/create`, `/player/move`, `/player/use-potion`, `/combat/attack`, `/combat/encounter`

### Database Schema (`lib/db/src/schema/player.ts`)
- `players` table: id, name, hp, maxHp, gold, x, y, potions, level, xp, enemyName, enemyHp, enemyMaxHp, enemyLevel

### Game Features
1. **Player system**: name, HP, gold, position (x,y), level, XP
2. **Map system**: 20x20 grid, 4-directional movement
3. **Combat system**: random encounters on move, attack/defend turns, XP and gold rewards
4. **Inventory**: health potions (restore 40% of max HP)
5. **Progression**: level up every 100 XP, max HP increases, bonus potion on level up

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## Notes

- After running codegen, manually reset `lib/api-zod/src/index.ts` to only export from `./generated/api` (not `./generated/types`) to avoid duplicate export conflicts.
- One player is stored at a time (single-player game, delete + recreate on new character)

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
