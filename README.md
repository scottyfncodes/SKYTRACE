# SKYTRACE: FREIGHT

A freight game for the phone browser. You run a one-aeroplane, one-truck outfit in the Varrow Basin: a bush plane for the strips, a six-wheel flatbed for the roads, and the same freight on both. You get paid for what arrives in one piece.

**Play it:** https://scottyfncodes.github.io/SKYTRACE/

![The freight board on the flatbed: two loads on the bed, the balance mark, the stopping distance and the road ahead](docs/screenshots/bed.png)

## How a leg goes

1. **Take freight off the board.** Every place has loads waiting for the others. Each has a weight, a destination and a kind: crated, liquid, livestock or fragile.
2. **Choose what carries it.** Where there is both a strip and a yard, either vehicle can be brought round. Some places have only a strip, some only a road, and the heavy freight is the truck's: the aeroplane lifts 400 kg, the flatbed 2,400. A load for a place this vehicle cannot reach says so on its tag, and goes as far as the place where it can change over.
3. **Load it.** The sheet shows where the weight sits and what that will cost: the takeoff run against the strip you have, or the stopping distance and the worst of the road ahead. Strap down the load that worries you, or go overweight and find out.
4. **Fly it or drive it.** The takeoff, the route, the bends and the stop are yours. There is no auto-land and nothing that steers for you.
5. **Hand it over.** The receipt is written from what the wheels and the freight felt: each load is paid by its condition, the arrival is graded and stamped, fuel and repairs come off.
6. **Take the back-haul.** There is always freight waiting where you just delivered. Loaded legs in a row build a bonus; going empty ends it.

![Climbing the forest track to Keld Sawmill with a winding engine on the bed](docs/screenshots/track.png)

## The flatbed

It carries 2,400 kg on an open bed, eight positions, two abreast and four deep. Nothing holds the freight on but the headboard, the straps and how you drive.

- **Weight** takes the speed off it on a hill and adds to every stop. The speed bar marks how fast the bends ahead can be taken with what is aboard.
- **Height and balance** decide when it goes over. A heavy load raises the centre of the truck; weight to one side leans it that way before the corner starts. The lean gauge reads 100 at the point the inside wheels lift.
- **A loose load** slides back under power, forward under brakes and sideways in a bend, and on an open bed it can leave: over the tail or over the side. What falls off is charged on the next receipt.
- **Liquid** carries on through the corner after you have turned. **Livestock** shift when the ride is rough. **Fragile** freight counts every bump of a bad road.

![Going over: 1,400 kg to one side of the bed and the wheel thrown the wrong way](docs/screenshots/over.png)

## The aeroplane

Weight lengthens the takeoff run, flattens the climb, raises the stall speed and lengthens the landing roll. Balance changes the handling: tail-heavy is twitchy in pitch, nose-heavy needs more runway to lift off, and weight to one side leans the aeroplane that way for the whole flight. A loose load slides under power and braking and takes the balance with it.

![The load sheet for the aeroplane: three loads aboard, the balance mark and the takeoff run](docs/screenshots/board.png)

![Short final into Harrow Quarry, with the aeroplane's shadow on the ground ahead](docs/screenshots/approach.png)

## The ground

Seven places, rated like ski runs.

| Place | By air | By road | What it asks |
| --- | --- | --- | --- |
| Varrow Airfield | Sealed, 240 m | Valley Road | Long and flat. Home. |
| Varrow Village | | Valley Road | On the sealed road, west of the bridge. |
| Harrow Quarry | Gravel, 210 m | Valley Road, 12% up from the bridge | Drops away to the west, high ground to the east. |
| Varrow Sands | Soft sand, 190 m | | The sand holds you back on takeoff. The river is off the east end. |
| Keld Sawmill | Grass, 150 m | Haul Road or the Forest Track | Short, with trees at both ends. Opens once you have some standing. |
| Blackwater Mine | | Gorge Road | Gravel down the floor of Harrow Gorge. Opens with the sawmill. |
| Kell Shoulder | Grass, 130 m | | On the mountain. Uphill in, downhill out, and no second try. Opens last. |

Four roads. The Valley Road is sealed and crosses the river on the bridge. The Gorge Road and the Haul Road are gravel: less grip, and a rougher ride for anything fragile. The Forest Track is the short way to the sawmill, a narrow dirt track at 16%.

## The weather

**Wind** sets which way you take off and land, and how much strip that leaves you. Crosswind pushes you off the centreline. Air rises on the windward side of high ground and sinks in its lee. The wind is light for your first few legs and builds from there.

**Rain** comes in spells of a few legs. A wet road has two thirds of its grip, so everything stops longer and slides sooner. Dirt turns to mud: a light truck spins its wheels on the steepest pitch of the Forest Track unless it arrives with some speed, and the board says so before you leave. Weight over the back axles or mud tyres cure it. The same rain lengthens the landing roll on a wet strip.

![Wet sealed road on the way down to the airfield](docs/screenshots/rain.png)

## Money

![A delivery receipt: one load perfect, one damaged, fuel and repairs deducted, the landing stamped HARD](docs/screenshots/receipt.png)

- Each load pays by its condition on arrival, and heavy freight pays for its weight. A ruined load pays nothing.
- Hurried loads tip if they arrive inside their time.
- A landing nobody felt, or a truck eased to a stop on the mark, earns a bonus on the freight.
- Fuel is charged by the time on the way, and repairs by what the undercarriage took.
- The workshop sells three lines of upgrades for each vehicle. The aeroplane: engine, undercarriage, hold straps. The flatbed: engine (speed up a hill with a load), running gear (mud tyres, then air brakes) and bed (more straps, then drop sides).
- Deliveries build standing with the valley, and standing opens the harder places.

A wreck costs the freight aboard, the recovery and the repairs. The outfit can go into the red; deliveries pay it down. You are back at a yard or a strip in seconds. Coming to rest somewhere you cannot get out of is cheaper: pay for a tow.

![A wreck report for the flatbed: freight lost, winched out, cab, bed and springs](docs/screenshots/road-wreck.png)

## Controls

| | Touch | Keyboard |
| --- | --- | --- |
| Aeroplane: bank, nose up and down | Stick, left thumb | Arrows or WASD |
| Aeroplane: power, and the brake at the bottom | Lever, right thumb | E and Q |
| Flatbed: steer | Stick, left thumb | A and D, or left and right |
| Flatbed: power above the mark, brakes below it | Lever, right thumb | W and S, or up and down |
| Flatbed: reverse | Once stopped, pull the stick back and bring the power up | Let go of S once stopped, then hold it |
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
| `src/vehicle/truck.ts` | The flatbed: drive, grip by surface, grades, weight transfer, rollover, how fast a bend can be taken |
| `src/freight/cargo.ts` | The hold and the open bed: stowing, straps, shifting, sloshing, loads lost over the side, condition |
| `src/freight/field.ts` | Strips and footing: which way to depart and arrive, distances, grip on each surface wet and dry |
| `src/freight/weather.ts` | Wind, gusts, rising and sinking air over terrain, spells of rain |
| `src/freight/route.ts` | The road ahead: its stretches, its worst grade and tightest bend, and the hired driver the tests use |
| `src/world/roads.ts` | The road network: engineered profiles, the bridge, routes and distances by road |
| `src/freight/jobs.ts` | The freight board: what each place ships, to where, by which vehicle, for how much |
| `src/freight/ledger.ts` | Receipts, landing and stopping grades, lost loads, wreck bills |
| `src/freight/company.ts` | Cash, standing, both vehicles and their upgrades, freight set down to change over, the save |
| `src/world/` | Terrain as a function over plain data, strips, engineered roads and the bridge, props, scene |
| `src/game/FreightGame.ts` | The shell: loop, camera, HUD, board, paperwork |
| `tests/legs.test.ts` | A scripted pilot flies to every strip and back, empty and loaded, and through a dozen legs of rising wind |
| `tests/roads.test.ts` | A hired driver takes the flatbed over every road, empty and with two tonnes, dry and in the rain |

Adding `?qa` to the URL exposes `window.__freight` for scripted checks in a browser.

## Where it is going

Three vehicle classes: planes, trucks and boats, on one cargo model, with terrain, weather and payload as the difficulty. The bush plane and the six-wheel flatbed are in. The beaching landing craft is next. The direction, the roadmap and what each phase has to prove are in [docs/FREIGHT.md](docs/FREIGHT.md).
