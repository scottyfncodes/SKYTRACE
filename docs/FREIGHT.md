# SKYTRACE: FREIGHT

Audit of the current game and the recommended direction for turning it into a freight game. Nothing here is built yet. Status: proposed, awaiting approval of Phase 1.

## 1. What SkyTrace is today

A mobile-first browser game (TypeScript, Vite, Three.js, no backend, deployed to GitHub Pages) about aerial rescue and firefighting. About 10,000 lines of source, 176 passing tests, a 237 kB gzipped bundle and no asset files at all: every mesh is built in code and every sound is synthesised.

**Structure.** Ten handcrafted missions (five rescues, five wildfires) on a linear unlock chain. Each one runs title, Pre-Flight, launch, mission, debrief, back to title. A mission lasts three to five minutes and is essentially played once, perhaps twice for the medal.

**World.** The Varrow Basin: one 2.4 km square diorama with a snow peak (Mount Kell) and its ledges, a ridge, a sandstone canyon with a road along its floor, a river, a lake, forests, farmland, a village, an airfield with a runway, a quarry, a mine, a dock, a radio tower. Terrain is a pure function (`src/world/terrain.ts`) over plain data (`src/world/worldData.ts`), vertex coloured, no shadows.

**Vehicles.** Six flyable aircraft on one arcade flight model (`src/flight/aircraft.ts`), plus a jet boat and a trail bike that take over in two missions. The helicopter carries momentum, flares, and has a hover assist that learns the wind. Aeroplanes ease into banks and bleed speed in turns.

**The best thing in it.** The rescue hoist (`src/rescue/hoist.ts`): a real pendulum on a cable, pushed by gusting wind, dragged when taut, with a ground-contact model. It is the one place the game is physical, and it is the one place it has tension.

**What is missing for a freight game.**

| Gap | Evidence |
| --- | --- |
| Nothing accumulates | `Progress` stores stars, best times and a rescued count. No money, no upgrades, no persistent world state. |
| Nothing has mass | No weight or payload anywhere in the code. A full helicopter flies exactly like an empty one. |
| The ground is not real | Aeroplanes spawn 45 m up off the end of the runway. Every landing is a scripted glide (`startLanding`). Terrain pushes you up and warns; you cannot hit it. |
| The load never pushes back | `stepHoist` reads the helicopter's position and never changes it. The basket swings under you without tugging on you. |
| The plan is made for you | Pre-Flight preselects the best aircraft, crew and equipment. On a phone its option rows clip off screen. |
| The world is a backdrop | You are sent to one scripted spot and back. Nothing is found, chosen or changed by flying around. |
| One 2,171-line class runs everything | `src/game/RescueGame.ts` holds about sixty fields and a branch for every mode (hoisting, driving, plane, fire, hand-off, docking, landing). The boat and the bike work by pretending to be an `AircraftState`. |

**Verdict.** A well-engineered anthology of set pieces with one great physical toy inside it. It is not yet a game with a loop. The rules layer (pure, data-driven, tested) is worth keeping almost whole. The mission structure and the orchestration class are not.

## 2. The identity

**You run a one-aircraft freight outfit out of a tin hangar at Varrow Airfield, and everything the valley builds, eats and repairs arrives under, inside or out the back of your aircraft.**

Two things carry the game:

1. **The load is the opponent.** It swings, slides, sloshes, panics and breaks. Every flight is a negotiation between going fast and going gently.
2. **The cargo becomes the world.** The footbridge over the gorge exists because you flew in its beams. The hut on the ridge, the mast on the tower, the fuel cache at the lake: the map changes because of what you delivered, and each change opens new work.

The pace is Crazy Taxi (always moving, jobs chained, no menus between them). The physicality is SnowRunner (weight and terrain decide what is possible). The slowness of SnowRunner is not invited.

## 3. Where I would push back on the brief

**"Three distinct aircraft" should mean three verbs, not three sizes.** A bush plane, a cargo plane and a heavy transport in a small world are one game at three scales. Define the fleet by how the cargo travels:

| Aircraft | Verb | What it plays like |
| --- | --- | --- |
| **Dragonfly**, light sling helicopter | Carries it **under** | Hook a load on a line, fight the swing, set it down on a mark. Precision and nerve. |
| **Heron**, short-field bush plane | Carries it **inside** | Load the hold, feel the balance, get off a short strip, put it down softly on a gravel bar. Energy and judgement. |
| **Pelican**, twin cargo hauler | Throws it **out** | Never lands at the destination. Low passes, timed drops by parachute or skid. Speed and lead. |

**Helicopter first, not aeroplane first.** The existing foundation that matters is the hoist, and the hoist is a sling load. Also, the world is 2.4 km across: the current aeroplanes cross it in under thirty seconds, which leaves no room for a takeoff, a cruise and a landing. The helicopter fits the world as it is; the aeroplanes need real ground handling and a little more room. Aircraft remain the whole of the first playable, just in this order.

**Loading must never be a menu or a minigame before the fun.** "Load, balance and secure" before every flight would kill the pace on a phone. For the sling, hooking up is the loading. For the plane, loading is one five-second physical choice with a consequence you feel: where the crates sit moves the balance point, a tail-heavy plane is twitchy, a nose-heavy one needs more runway. Securing is a trade: strap it down and lose seconds on the clock, or go now and fly gently.

**"Plan" belongs in the air.** The interesting plan is which job and which way, decided by weight: a heavy load cannot climb over the Kell ridge, so it goes round by the river or through the gorge, where the air is rough. No route screen needed.

**The empire should be visible, not managed.** No fleet rosters, no dispatch tables. Money buys aircraft and upgrades. Deliveries build the valley. Reputation with a handful of named customers opens bigger work.

**Rescue and fire are not thrown away, they become freight.** People are cargo that complains; water is cargo you drop on purpose. Both return later as contract types (a medevac, a forestry water contract) using the systems already written.

## 4. What survives, what is shelved, what changes

| Keep and build on | Shelve until it has a job | Replace |
| --- | --- | --- |
| Varrow Basin terrain and data, re-dressed as freight country | Fire simulation and fire scene (returns as forestry contracts) | The mission anthology: title, Pre-Flight, debrief per job |
| Rotor flight model, momentum, hover assist, wind and gusts | Recon contacts, escape gates, search areas | `RescueGame.ts` as the place everything lives |
| Hoist pendulum, as the sling (made two-way, given mass) | Boat and bike (first non-aircraft vehicles later) | Scripted takeoffs and landings |
| Raft drop ballistics and the landing preview ring, as the air drop | Crew and equipment loadout | Floating rings, arches and glowing gates |
| Touch stick and lever, settings, chase camera, minimap, nav arrow | | The rescue-service look: red cross, emergency red, white rounded cards |
| Synthesised audio, radio and subtitles | | Stars as the only reward |
| Pure rules with tests, data-driven catalogs, the QA hook | | |

**How to change it safely.** Build Freight as a new shell (`src/freight/`) that reuses the proven modules, and leave `RescueGame.ts` untouched and reachable as "Classic" until Freight has clearly passed it. Then remove it. This avoids refactoring a 2,171-line class while also inventing a game.

The new shell needs three things the old one never had: a real `Vehicle` interface (step, mesh, camera hints, HUD needs, how it carries cargo) so ground, water and rail can slot in later without impersonating an aircraft; a `Cargo` model with mass and one behaviour trait; and persistent `World` state (what has been built, who trusts you, what you own).

## 5. The loop

**One job, 60 to 180 seconds:**

1. **Spot.** Jobs are physical: tagged loads sitting on pads, a radio offer as you fly past. No job screen.
2. **Hook up.** Hover over it and take the slack out of the line, or taxi up and load.
3. **Haul.** Weight decides the route. The clock pays tips; the load punishes haste. Wind does the rest.
4. **Set down.** The held-breath moment. The load's shadow is your aiming mark.
5. **Stamp.** An instant receipt while you are still in the air: condition, placement, time, pay, tip. Two seconds, no debrief screen.
6. **Back-haul.** There is always something to carry from where you just delivered. Chaining loaded legs builds a multiplier; flying empty resets it.

**One session, 5 to 8 minutes:** a working day from dawn to dusk. At dusk, the ledger: what you moved, what you broke, what you earned. Then spend it.

**The long game:** valley projects. Each is a list of loads (four beams, two crates of bolts), built in front of you as they arrive, and each opens a strip, a customer or a route.

**The moments that should make it hard to put down:**

- Catching a swing by flying into it, and knowing you did it on purpose.
- Fast against gentle on every single job, with the tip clock visible.
- "Never fly empty": the back-haul is right there and the multiplier is at four.
- Greed: you may lift more than the aircraft is rated for, and it will let you find out.
- The cut-loose button: drop the load to save the aircraft, and pay for it.
- Flying past a bridge you built.

**Cargo with one trait each** is where mission variety comes from, cheaply:

| Cargo | Trait |
| --- | --- |
| Crate | The baseline. |
| Timber bundle, bridge beam | Long: it weathervanes and must be set down aligned. |
| Milk or water tank | Sloshes out of phase with the swing. |
| Livestock crate | Shifts its own weight; calm it by flying smoothly. |
| Piano, glass, a wedding cake | A hard limit on jolts. |
| Sack net, hay | Cheap, heavy, and bales shake loose in a hard bank. |

## 6. The first playable

**Region.** The Varrow Basin as it stands. It is already a freight map: airfield (home), village, quarry, mine, dock, forest clearing, lake, radio tower, two ledges and a summit shelf on Mount Kell, a road through a canyon. In miniature it already contains the alpine, badlands and waterway settings in the brief. The coast comes later.

**Aircraft.** Dragonfly from the start; Heron bought with early earnings; Pelican as the first big purchase.

**Contracts.** Around a dozen templates across five kinds: standard haul, rush (tip clock), fragile, valley project (multi-load builds), and specials (seat a mast section on top of the tower; drop feed to sheep stranded on the ridge).

**Scoring.** Condition, placement and time become pay, a tip and one stamped grade.

**Progression.** Three upgrade tracks per aircraft and no more (lift, rigging or hold, one gadget). Customer reputation unlocks heavier and stranger loads.

## 7. Look and feel

**Interface: the waybill.** The paperwork of air freight is a ready-made visual language that no other game on a phone is using: stencilled crate marks, tie-on cargo tags, rubber stamps, hazard diamonds, carbon-copy ledgers. Contracts are tags. Receipts are stamped. The dusk screen is a ledger page. A stencil or condensed display face for marks and a typewriter face for manifest data, replacing the rounded system font.

**World: a printed map you can fly through.** Keep the flat-shaded, built-in-code style (it is light and it is ours) and give it a point of view: a tighter palette per area, strong banded haze, and a sun that moves through the working day so every session ends in long light. Colour means the customer, nothing else.

**Markers live in the world.** Painted pads, windsocks, smoke flares and a ground handler waving you in, instead of floating rings and arches.

**Shadows.** The single biggest upgrade, visually and mechanically: a clear shadow under the aircraft and under the load.

## 8. Roadmap

Each phase is one or two merged pull requests and leaves a playable build on the live link.

| Phase | What ships | The question it answers |
| --- | --- | --- |
| **1. The Sling** | Free flight over Varrow in the Dragonfly. Loads with mass on a two-way sling. Pick up, haul, set down, stamped receipt, cash, back-haul chain. Three cargo types, five sites. Classic stays reachable. | Is carrying a swinging load across this valley fun on a phone for sixty seconds? If not, nothing after it matters. |
| **2. A Day's Work** | Dawn-to-dusk shift, ledger, save. Tagged jobs in the world, rush and fragile, tips, six cargo types, reputation, first upgrades. The waybill interface replaces the title screen. | Do you want one more day? |
| **3. Wheels Down** | The Heron. Player-flown takeoff and landing, short strips, hold loading and balance, landing quality in the receipt. | Does a second aircraft feel like a different game? |
| **4. Out the Back** | The Pelican and air drops. Valley projects that build in the world and open new work. | Does the valley feel like yours? |
| **5. The Coast** | The world extends south to a harbour and islands. First non-aircraft vehicle (the boat exists) and one wildcard (an airship is the natural one: enormous lift, helpless in wind). Classic is retired; fire and medevac return as contracts. | Is it a transport game, not only a flying game? |

Road and rail come after that, on the road and quarry data already in the map.

## 9. Risks

- **Sling control on a touchscreen.** Mitigated by the existing hover assist and by tuning the first load to be heavy and slow to swing. This is why Phase 1 is only this.
- **Aeroplane landings on a touchscreen.** Needs a generous flare assist. Unproven until Phase 3.
- **World size.** Fine for the helicopter. The aeroplanes may need the world extended earlier than Phase 5; the terrain mesh would then need chunking for phones.
- **Scope.** The vehicle list in the brief is five games. The roadmap adds a vehicle class only when the previous one has a reason to exist.

## 10. Decisions needed

1. Approve this direction, or redirect it.
2. Helicopter-first for Phase 1 (recommended), or aeroplane-first as originally briefed.
3. Keep the rescue game reachable as "Classic" during the transition (recommended), or replace it outright from Phase 1.
