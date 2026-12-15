# CIVILISATION

An emergent world simulation. Generate a planet, then watch populations become societies,
societies become civilisations, and civilisations trade, fight, reform and collapse, while you
oversee (and occasionally nudge) the whole world rather than playing a single ruler.

> The project name is configurable: set `VITE_APP_NAME` in a `.env` file (see `src/config.ts`).

## Running it

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev        # open http://localhost:5173
```

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build a static bundle into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests (Vitest) |

Everything runs in the browser. There is no server, account or external API; worlds are stored in
IndexedDB and can be exported to / imported from files.

## Controls

| Action | Control |
| --- | --- |
| Pan | Drag the map |
| Zoom | Mouse wheel / trackpad pinch (zooms about the cursor) |
| Inspect a region | Click it |
| Hide / show sidebar | ◀ button at the top-left of the map |
| Switch theme | ☾ / ☀ in the top bar |

## Features (current)

- **Procedural worlds** from a seed: tectonic plates, mountain ranges, rift valleys, volcanic arcs,
  latitude-and-wind driven climate with rain shadows, priority-flood river networks and lakes,
  Whittaker biomes, soil fertility and geologically placed mineral deposits.
- **Regions**: land is partitioned into ~900 regions (medium map) that act as the regional population groups of the simulation.
- **World map**: high-resolution hillshaded terrain, smoothed rivers and borders, east–west wrapping,
  smooth zoom/pan, hover tooltips, and Physical / Climate / Resources layers.
- **Saving**: multiple named saves in IndexedDB, automatic save of the current world, resume on reload,
  export/import as compressed files.

See `DEVELOPMENT.md` for status and roadmap and `SIMULATION_MODEL.md` for how the models work.

## Dependencies

React 19, TypeScript, Vite, Tailwind CSS 4, `idb` (IndexedDB wrapper), bundled Inter and Cormorant Garamond fonts.
Rendering uses the Canvas 2D API; generation runs in a Web Worker.
