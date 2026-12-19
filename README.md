# SKYTRACE: FREIGHT

A freight game for the phone browser. You fly a bush plane between five strips in the Varrow Basin, carrying whatever fits in the hold, and get paid for what arrives in one piece.

**Play it:** https://scottyfncodes.github.io/SKYTRACE/

![The freight board: three loads aboard, the hold plan, the balance mark and the takeoff run](docs/screenshots/board.png)

## How a leg goes

1. **Take freight off the board.** Every strip has loads waiting for the others. Each has a weight, a destination and a kind: crated, liquid, livestock or fragile.
2. **Load the hold.** Six positions, two abreast and three deep. The sheet shows where the weight sits and how much runway the takeoff will need against how much there is. Put the heavy load forward of the mark or behind it, strap down the one that worries you, or go overweight and find out.
3. **Fly it.** The takeoff, the route and the landing are yours. There is no auto-land.
4. **Put it down.** The receipt is written from what the wheels and the hold felt: each load is paid by its condition, the landing is graded and stamped, fuel and repairs come off.
5. **Take the back-haul.** There is always freight waiting where you just delivered. Loaded legs in a row build a bonus; flying empty ends it.

![Climbing out of Varrow Airfield as an unstrapped load slides aft](docs/screenshots/climb.png)

## What makes it hard

**The load.** Weight lengthens the takeoff run, flattens the climb, raises the stall speed and lengthens the landing roll. Balance changes the handling: tail-heavy is twitchy in pitch, nose-heavy needs more runway to lift off, and weight to one side leans the aeroplane that way for the whole flight. A loose load slides under power and braking and takes the balance with it. Liquid sloshes. Livestock move about when the ride is rough. Fragile freight counts every bump.

**The ground.** Five strips, rated like ski runs.

| Strip | Surface | Length | What it asks |
| --- | --- | --- | --- |
| Varrow Airfield | Sealed | 240 m | Long and flat. Home. |
| Harrow Quarry | Gravel | 210 m | Drops away to the west, high ground to the east. |
| Varrow Sands | Soft sand | 190 m | The sand holds you back on takeoff. The river is off the east end. |
| Keld Sawmill | Grass | 150 m | Short, with trees at both ends. Opens once you have some standing. |
| Kell Shoulder | Grass | 130 m | On the mountain. Uphill in, downhill out, and no second try. Opens last. |

**The air.** Wind sets which way you take off and land, and how much strip that leaves you. Crosswind pushes you off the centreline. Air rises on the windward side of high ground and sinks in its lee, so the same ridge can lift a heavy aeroplane over or hold it down. The wind is light for your first few legs and builds from there.

![Short final into Harrow Quarry, with the aeroplane's shadow on the ground ahead](docs/screenshots/approach.png)

## Money

![A delivery receipt: one load perfect, one damaged, fuel and repairs deducted, the landing stamped HARD](docs/screenshots/receipt.png)

- Each load pays by its condition on arrival. A ruined load pays nothing.
- Hurried loads tip if they land inside their time.
- A landing nobody felt earns a bonus on the freight.
- Fuel is charged by the time in the air, and repairs by what the undercarriage took.
- The workshop sells three lines of upgrades: engine (shorter takeoff, better loaded climb), undercarriage (soft ground, hard arrivals) and hold (more straps).
- Deliveries build standing with the valley, and standing opens the harder strips.

A wreck costs the freight aboard, the recovery truck and the rebuild. The outfit can go into the red; deliveries pay it down. You are back on a strip in seconds. Coming to rest off the strip is cheaper: taxi back on, or pay for a tow.

![A wreck report: freight lost, recovery and rebuild charged, the outfit in the red](docs/screenshots/wreck.png)

## Controls

| | Touch | Keyboard |
| --- | --- | --- |
| Bank, nose up and down | Stick, left thumb | Arrows or WASD |
| Power, and the brake at the bottom | Lever, right thumb | E and Q |
| Pause | Pause button | Esc |

Which thumb the stick sits under, whether stick up climbs or dives, the landing assist and sound are in Settings. Progress is saved in the browser.

## Development

```
npm install
npm run dev      # local server
npm run check    # typecheck, tests, build
```

TypeScript, Vite and Three.js, with no backend and no art or sound files: every mesh is built in code and every sound is synthesised. Pushing to `main` deploys to GitHub Pages.

The rules are pure modules with tests, and the game shell wires them to the scene and the page:

| Where | What |
| --- | --- |
| `src/vehicle/plane.ts` | The flight model: lift, stall, ground roll, load effects, crashes |
| `src/freight/cargo.ts` | The hold: stowing, straps, shifting, sloshing, condition |
| `src/freight/field.ts` | Strips: which way to depart and arrive, takeoff and landing distances |
| `src/freight/weather.ts` | Wind, gusts, and rising and sinking air over terrain |
| `src/freight/jobs.ts` | The freight board: what each strip ships, to where, for how much |
| `src/freight/ledger.ts` | Receipts, landing grades, wreck bills |
| `src/freight/company.ts` | Cash, standing, upgrades, the save |
| `src/world/` | Terrain as a function over plain data, strips, props, scene |
| `src/game/FreightGame.ts` | The shell: loop, camera, HUD, board, paperwork |
| `tests/legs.test.ts` | A scripted pilot flies to every strip and back, empty and loaded, and through a dozen legs of rising wind |

Adding `?qa` to the URL exposes `window.__freight` for scripted checks in a browser.

## Where it is going

This is the first phase of three vehicle classes: planes, trucks and boats, on one cargo model, with terrain, weather and payload as the difficulty. The six-wheel flatbed is next, then the beaching landing craft. The direction, the roadmap and what each phase has to prove are in [docs/FREIGHT.md](docs/FREIGHT.md).
