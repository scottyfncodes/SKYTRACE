# SKYTRACE: FREIGHT

The direction for turning SkyTrace into a freight game, and the record of what has been built.

**Status: one of each vehicle is built and live, in the 8 km country.** The Heron flies freight between twelve strips, the six-wheel flatbed carries the same freight over eleven roads, and the scow carries it from the pool under Kell Force down the river, across the lake, through the estuary and over the sea to Skerry Light: eighteen places in five districts, in the dry and in the rain. All three work one day, from 06:00 to dusk, with the weather moving through it and a ledger at the end. Phase 4 is complete.

**Decided**

- Fire and rescue are removed, along with the helicopter and the hoist cable. Freight replaces the game outright; there is no "Classic" mode.
- Three vehicle classes: planes, trucks, boats. One of each first (bush plane, six-wheel flatbed, beaching landing craft), then variants.
- Difficulty comes from three things: the terrain, the weather and the payload.
- The design law is "nothing stops" (section 2). A delivery is a manoeuvre you commit to.
- Physics stay readable. Weight and balance must change how every vehicle handles.
- The long game is a freight network where hired crews replay the routes you proved.
- The 8 km map is not a prerequisite for proving any vehicle.

## 1. What existed before Freight, and what happened to it

This section is the audit as written before Phase 1. What was actually kept and removed is in section 8.

A mobile-first browser game (TypeScript, Vite, Three.js, no backend, GitHub Pages). About 10,000 lines, 176 passing tests, no asset files: every mesh is built in code and every sound is synthesised. Ten rescue and wildfire missions on one 2.4 km map, the Varrow Basin.

| Keep and build on | Remove |
| --- | --- |
| The fixed-wing flight model (`src/flight/aircraft.ts`): eased banking, self-levelling, speed bled in a turn | Fire simulation, fire scene, fire missions |
| The jet boat (`src/water/boat.ts`): slides, planes, rides the current, glances off banks, flies off rapids | Rescue missions, recon, escape gates, search areas, survivors |
| The river as a course with a current (`src/water/river.ts`) | The helicopter flight model, hover, hover assist |
| The trail bike (`src/land/bike.ts`): fast on the track, slow in brush, slides on loose ground, slowed by hills. The seed of the truck | The hoist and its cable |
| Drop ballistics and the landing preview ring (`src/rescue/handoff.ts`), as the air drop | Crew and equipment loadout, Pre-Flight |
| Changing vehicle mid-job (also `handoff.ts`), as trans-shipment | `src/game/RescueGame.ts`, the 2,171-line class that runs everything |
| Wind with gusts (`src/rescue/wind.ts`) and the haze that closes in | The rescue-service look |
| Terrain as a pure function over plain data, roads and river as data | |
| Touch stick and lever, chase camera, minimap, nav arrow, audio, radio | |
| Pure rules with tests, data-driven catalogs, the QA hook | |

**What the planes are missing.** They are fun to fly and nothing is at stake. They spawn already airborne, every landing is a scripted glide, the ground cannot be hit, nothing has weight, and wind is ignored for aeroplanes entirely. Freight needs all five fixed.

## 2. The design law: nothing stops

The planes are fun because they cannot stop. Every turn is a commitment, the ground is always arriving, and you are always thinking one move ahead. The helicopter and the cable were the opposite: fine adjustments at zero speed.

So that is the rule for every vehicle and every delivery in the game:

- **Every vehicle carries momentum it has to be planned around.** A loaded plane cannot out-climb a ridge it turned toward too late. A loaded truck cannot stop on a wet downhill. A loaded boat cannot turn inside the bend it entered too fast.
- **No delivery is a fiddle at a standstill.** Planes touch down, drop on a pass, or snatch a load off a line at speed. Trucks drive through a bay. Boats run the bow up a beach.

Terrain, weather and payload are the three things that change how much momentum you have and how much room you have to spend it.

## 3. The three forces

### Terrain: the map is the level design

| | Planes | Trucks | Boats |
| --- | --- | --- | --- |
| What it is | Obstacle and runway | Surface and grade | Channel and current |
| Hazards | Ridges, canyon walls, trees on the approach | Mud, rock, fords, cliff edges, switchbacks | Shallows, rapids, bends, low bridges |
| The hard places | Short, sloped, one-way-in strips; gravel bars; high strips in thin air | The steep track, the weak bridge, the ford | The rapid you can run down loaded but not up |
| The route choice | Over the ridge, or round through the pass | The long good road, or the short bad track | The deep channel, or the short one |

Strips, roads and channels are rated like ski runs so a contract's difficulty is readable at a glance: a green strip is long and flat, a black one is 140 m of sloping gravel with trees at the far end.

### Weather: one sky, three different problems

Weather is a visible, moving thing over the map, with a forecast on the day's paperwork. It is not a condition chip on a mission card. A front crosses the country during the working day; you can see the rain coming and fly round the cell.

| | Planes | Trucks | Boats |
| --- | --- | --- | --- |
| Wind | Crosswind landings; longer or shorter takeoff runs; lift on the windward side of a ridge, sink and rough air in its lee | Tall loads on exposed roads | Chop on open water; a tall load is a sail |
| Rain | Wet strips stop long; poor visibility | Mud, lost traction, fords rise | The river rises: faster current, and shallows open up |
| Low cloud, fog | Fly under it, through the valleys, or do not go | Slow | Slow |
| Dry heat | Longer takeoff runs | Fast and dusty | The river drops: loaded boats ground |
| Cold | Ice on the high strip | The pass closes | |

Two properties make this a game system and not decoration:

1. **The same weather helps one vehicle and hurts another.** Rain grounds the plane, bogs the truck and opens the river. Choosing the vehicle for today's sky is the planning step, and it needs no menu.
2. **Weather and terrain multiply.** Wind against a slope makes rising air. A heavy plane that cannot out-climb the ridge can cross it by riding the windward side. That is learnable, physical, and cheap to compute (the wind against the terrain's slope).

Later, seasons re-dress the same map: a dry summer of low rivers, a wet autumn of mud and floods, a winter where the pass is shut and trucks cross the frozen lake.

### Payload: one cargo model, three kinds of trouble

Every item has a mass, a size, a jolt limit and one trait. Each vehicle turns the same properties into its own problem.

| Cargo property | Planes | Trucks | Boats |
| --- | --- | --- | --- |
| Weight | Takeoff run, climb, stall speed, landing distance | Speed up a grade, braking distance, bogging, bridge limits | Draught (how deep it sits), stopping distance |
| Balance | Tail-heavy is twitchy; nose-heavy needs more runway | Top-heavy rolls over in a corner | Lists, and can capsize |
| Loose | Shifts in a hard manoeuvre and moves the balance | Slides in corners and under braking | Slides off the deck |
| Liquid | Sloshes into a porpoise | Pushes you on through the corner | Rolls with the swell |
| Tall or long | Does not fit; or hangs out the back | Catches wind; swings wide on a switchback | Catches wind; will not pass under the low bridge |
| Fragile | Touchdown and rough air | Every bump | Wave slams |
| Live | Panics in rough air | Panics on rough ground | Panics in chop |
| Perishable, volatile | The clock; a hard limit on impacts | The same | The same |

**Condition is one shared system.** Every vehicle reports the jolts it puts through its hold; the cargo counts what exceeds its limit. One model, one receipt, tested once.

**Loading is one shared system.** A top-down plan of the hold, the truck bed or the deck. Drag the items in, watch the balance mark move, and choose whether to spend seconds strapping it down. Five seconds, the same on every vehicle. You may overload; the vehicle will let you find out.

**Getting it wrong costs money and time, never the session.** A crash, a rollover or a grounding loses the cargo, sends a repair bill, and puts you back at the last depot in seconds.

## 4. The vehicles

One of each class first, then depth.

**Planes**

| | Role | Feel |
| --- | --- | --- |
| **Heron**, bush plane | Lands anywhere: grass, gravel bars, beaches, later floats on the lake | Low and slow, reads the terrain |
| **Pelican**, twin cargo hauler | Rear ramp. Parachute drops that drift on the wind, low skid drops along a strip, and snatching a mail bag off a line strung between two poles | Fast, wide turns, precision at speed |
| **Albatross**, heavy transport | Oversized loads, and it can carry a truck to a remote strip so you drive off the ramp | Enormous momentum, three runways in the country will take it |

**Trucks.** First a six-wheel flatbed for bad roads. Later a road semi (long, fast, jack-knifes) and a slow crawler for ground nothing else crosses.

**Boats.** First a flat-bowed landing craft that beaches to unload. Later a tug and barge (the heaviest loads, the least steering) and a hovercraft (crosses water, sandbars and mudflats alike, helpless in a crosswind).

Rail, an airship and a snowcat stay on the long list.

## 5. The world

**The Varrow Country** is 8 km square, built with the same technique as the first map (terrain as a function over plain data). The 2.4 km basin the first three phases were proved on sits in the middle of it unchanged, as the valley, and four districts lie round it:

| District | Setting | Places | Who can reach them |
| --- | --- | --- | --- |
| The valley | The basin: farms, forest, the river towns, a quarry and a mine | Ten, from the airfield to Kell Shoulder | All three: here the choice of vehicle is a real one |
| The Dale | A broad green dale under the Westmoor, the river's head | Ashby Field, Force Foot | Ashby by air or road; Force Foot by road or water |
| Kell Range | Fells and a shelf with a tarn and a dam, the falls, a high corrie | Tarn Dam, High Corrie | The dam by air or road; the corrie by air only |
| The badlands | Red ground, washes, terraces and a mesa | Redwater, Table Mesa | The smelter by air or road; the mesa by air only |
| The coast | The estuary, the harbour, the sea and the Skerries | Port Varrow, Skerry Light | The port by all three; the light by air or sea |

Geography does the gating. Some places only one vehicle can reach, so a single piece of cargo sometimes travels by truck, then boat, then plane, with its condition carried across every leg. The Phase 4 notes in section 8 say how it was built and where it differs from this plan as first written.

## 6. The loop

**One leg, 60 to 180 seconds:** take a tagged load, load it (five seconds), haul it, deliver it at speed, and get a stamped receipt without leaving the vehicle. There is always a back-haul waiting where you just delivered; chained loaded legs build a multiplier and running empty resets it.

**One session, 5 to 8 minutes:** a working day, dawn to dusk, with the weather moving through it. The forecast decides what you do first. At dusk, a ledger.

**The long game, without spreadsheets:**

- **The cargo becomes the world.** Deliver the beams and the weak bridge is replaced; now the heavy truck can cross. Deliver the gravel and the black strip becomes a blue one.
- **Prove a route and it runs itself.** Complete a route well once and a hired crew takes it over, replaying your own recorded run. You see your own trucks, boats and planes working the country, they pay you every day, and you go on to the routes nobody else can do yet.

## 7. Look and feel

- **Interface: the waybill.** Stencilled crate marks, tie-on cargo tags, rubber stamps, hazard diamonds, a ledger page at dusk. A stencil face for marks and a typewriter face for manifest data.
- **World: a printed map you can travel through.** Keep the flat-shaded, built-in-code style, with a tighter palette per district and a sun that moves through the working day.
- **Weather you can read.** Windsocks, bending trees, whitecaps, cloud shadows crossing the hills, wet roads going dark, gravel bars going under as the river rises.
- **Markers live in the world.** Painted thresholds, flares and a ground handler, in place of floating rings and arches.
- **Shadows**, under every vehicle: the cheapest way to make speed and height readable.

## 8. Roadmap

Each phase is one or two merged pull requests and leaves a playable build on the live link.

| Phase | What ships | The question it answers |
| --- | --- | --- |
| **1. First Freight** (built) | The Heron on the current map. Player-flown takeoff and landing, weight and balance, a gentle stall, wind that matters, five strips of rising difficulty, four cargo traits, loading, receipts, cash, back-hauls. Fire, rescue, the helicopter and the hoist are deleted. | Is flying a loaded plane into a short strip fun on a phone? |
| **2. Trucks** (built) | The flatbed on the existing roads. Surfaces, grades, rain and mud, rollover. Jobs that go plane then truck. | Does the same cargo feel like a different problem on wheels? |
| **3. Boats** (built) | The landing craft on the existing river and lake. Current, river level, draught, chop. Three-vehicle jobs. The working day and the dusk ledger, moved here from Phase 2. | Is choosing the vehicle a decision worth making? |
| **4. The Country** (built) | The 8 km map in four districts round the valley, opened by standing. Weather that bites hardest on high ground and open sea. Rated strips and roads, route choices, landmarks, a chart and a map that follows you. Moving fronts and the Pelican were left out on purpose (see below). | Do terrain and weather carry the difficulty on their own? |
| **5. The Network** (folded into 6, 7 and the regular runs) | Proven routes run by hired crews became the regular runs; build projects became the works (Phase 7); seasons become the winter (Phase 8). The Albatross and a second truck and boat are dropped: the game is finished with one vehicle of each class. | Do you want one more day? |
| **6. The chains** (built) | What became of Phase 5's economy: chains that fail and recover, places that show it, thriving places and their big loads, the country line and the ledger's milestones. | Is a country worth keeping running? |
| **7. The works** (built) | Build projects, as the economy makes them: six works built from big loads, each changing what its place keeps, the ship sailing again and again. | Does the freight build something? |
| **8. The winter** (built) | The late game and the ending: after the country is made, a winter the outfit's network has to carry the country through, winter stores to buy and fill, and the first spring as the end of the story. | Is there something worth doing after the country is made, and does it end? |

### Phase 1 as built

What shipped matches the row above, with these differences worth knowing before Phase 2:

- **Removed outright.** All rescue, fire, hoist, helicopter, crew and loadout code is gone. So are the jet boat and the trail bike: neither was a truck or a landing craft, and carrying them unused was worse than rebuilding them against the cargo model. The river, the roads and the lake remain as data for Phases 2 and 3.
- **Arrived early.** The waybill interface (freight board, load sheet, stamped receipts, wreck reports) was planned for Phase 3 and is in now. So are rising air on the windward side of high ground and sink in its lee, planned for Phase 4, and standing with the valley, which gates the two hardest strips.
- **The strips.** Varrow Airfield (sealed, 240 m), Harrow Quarry (gravel, 210 m), Varrow Sands (soft sand, 190 m), Keld Sawmill (grass, 150 m, trees at both ends), Kell Shoulder (grass, 130 m, one way in, on the mountain).
- **The cargo model is vehicle-agnostic.** The hold reports what it felt (jolts, shake, acceleration along and across the floor) and the cargo decides what that cost. The truck and the boat feed the same numbers.
- **Not yet.** The working day, the dusk ledger and the moving weather front were left for later phases. Weather today is a wind for each leg, with gusts, that builds as you fly more legs.
- **How it is checked.** A scripted pilot in the test suite flies from the airfield to every other strip and back, empty and with 300 kg, and flies a dozen legs of rising wind. It has to land on the strip without wrecking the aeroplane. Kell Shoulder with a strong tailwind is left out on purpose: it is the hardest strip on its worst day.

### Phase 2 as built

The six-wheel flatbed, on the roads that were already on the map, carrying the same freight as the aeroplane.

- **The roads were rebuilt, not reused.** The old roads were lines painted on the hills. A truck needs a road with a grade, so each one is now engineered from its line: a profile cut and filled to a design grade (12% on the Valley and Gorge Roads, 10% on the Haul Road, 16% on the Forest Track), the land graded to meet it, and a bridge carrying the Valley Road level over the river. Trees are felled along them. Four roads, 3.7 km in all; the longest run, airfield to mine, is 2.5 km.
- **Two new places.** Varrow Village and Blackwater Mine have a yard and no strip. Varrow Sands and Kell Shoulder have a strip and no road. The airfield, the quarry and the sawmill have both, and those three are where freight changes vehicle.
- **The truck.** Drive on the rear four wheels, grip by surface and by how much weight is over the driven axles, engine pull against the grade, weight thrown forward under brakes. It goes over when the sideways force on the centre of the truck and its load passes outside the wheels; a load raises that centre, and a load to one side moves it before the corner starts. Under about a tonne and a half it will slide before it rolls on level ground, which is deliberate: an empty truck should be forgiving.
- **The open bed.** The cargo model did not change, only what holds the freight in. A hold has walls; a bed has a headboard, straps, and later drop sides. A loose load that reaches the tail or the edge is gone, and is charged on the next receipt.
- **Rain.** Wet spells of a few legs. Every surface loses about a third of its grip, dirt becomes mud and bogs a heavy truck, the sky closes in, and a wet strip is longer to stop on. The board surveys the road before you leave: the stopping distance, the worst ground, the steepest pitch, the tightest bend at the speed it can be taken with this load today, and a plain warning when the truck will not climb it.
- **Plane then truck.** A load for a place the vehicle cannot reach is carried to the nearest place it can change over, set down there, and picked up by the other. Pay and hurry times account for both legs. Anything over 300 kg is priced and offered as truck freight.
- **The interface.** One lever serves both vehicles: power above the mark, brakes below it, with more of its travel given to the brakes on the road. The road HUD shows speed against what the bends ahead allow, the hill, the lean as a share of what puts it over, and the bed.
- **Not built: the working day and the ledger.** They were in this phase's row and are not in this build. The day needs a reason to end, and the right reason is the network: several vehicles' worth of work to plan against the light. With two vehicles and one driver it would have been a timer. It moves to Phase 3, where three-vehicle jobs give it something to ration.
- **Known limits.** Buildings and props do not stop the truck; only trees, the bridge rails, water and the edge of the map do. The hired driver exists for tests and for the future network and cannot be hired in play.
- **How it is checked.** A driver in the test suite, using the same road survey the board uses, takes the truck over nine legs covering every road, empty and with two tonnes, dry and in full rain. It has to arrive without wrecking, tipping or losing anything. Separate tests cover the climb (what stalls for want of grip and what for want of pull), the rollover threshold, loads leaving an open bed, and the relay.

### Phase 3 as built: the scow

The beaching landing craft, on the river and the lake that were already on the map, carrying the same freight as the other two.

- **The river was rebuilt, not reused.** It was a blue ribbon of even depth. A boat needs a bottom, so the bed is now cut from the river's own line: a pool on the outside of every bend, a bar on the inside, shallower crossings between bends, the Narrows (half the width, rock both sides, the fastest water), and a gravel ford right across. The lake drains to the river down the Beck, a narrow cut, so the slip at the airfield is on the same water as everything else. The Valley Road's bridge now stands on piers, and the deep water runs between them.
- **Three new places and five beaches.** Bridge Inn has a beach and a yard. Lowmoor Farm, below the ford, and Birk Camp, above the Narrows, can be reached only by water. The airfield and Varrow Sands gained a beach. Freight now changes vehicle at five places, between any two of the three: off the mountain by air and down the river by scow, or up from the farm by scow and on to the mine by truck. No pair of places on this map needs all three in a row; that waits for a bigger country.
- **The scow.** One screw, ahead or astern, and no brakes: 39 km/h empty, 34 with a full deck, and some three hundred metres of way when the engine stops. Her turning circle grows with speed and with weight, so a bend is a decision made before it. She is carried by the stream and set sideways by the wind. She draws 0.4 m empty and 1.2 m full, trims by the bow or the stern and lists with the load. Touch the bottom gently and she is aground, and can back off or be towed. Hit it hard, or a pier of the bridge, and she is a wreck. A deep boat in a chop ships water over the side until she is slowed or swamped.
- **The deck.** The cargo model did not change, only what holds the freight in: nine positions, the wheelhouse across the after end, open down both sides until bulwarks are fitted. A loose load in a hard turn slides to the low side, adds to the list, and can leave.
- **The river's level.** It follows the rain a leg or two behind: high after a wet spell, falling through the dry days, lowest just before the weather breaks. Low water takes the ford away from a loaded boat; high water gives it back, with the stream running more than twice as hard. This is the first place the design's claim about weather holds in play: the same rain that bogs the truck and lengthens the aeroplane's landing is what lets the scow carry a full deck to the farm.
- **The beaching.** The delivery is graded by how fast she touched and how far short of dry sand the ramp came down. Too gently and the freight is waded ashore; too hard and the beach stops her like a wall.
- **The board surveys the water** the way it surveys the road: the draught against the thinnest water on the way at today's level, the tightest bend at the speed this load can take it, the chop on the lake against her side, and a plain refusal when she will not float over.
- **The interface.** The same lever is an engine telegraph on the water: it stays where it is left, with stop at the mark. The HUD shows speed against what the bends ahead allow, the water under the keel, the list as a share of what puts her over, and the deck.
- **The working day and the ledger** are the other half of this phase's row. They shipped as their own pull request and are described below.
- **Known limits.** The helmsman exists for tests and for the future network and cannot be hired in play. He is not a master of every passage: with a full, unstrapped deck he cannot make the turn from the river into the Beck coming down from Birk Camp at ordinary or high water, and some of his beachings at Varrow Sands arrive at an angle. Those passages can be made by hand. Banks and bars ground the scow, and the bridge piers stop her; buildings and props on the shore do not.
- **How it is checked.** A helmsman in the test suite, using the same survey the board uses, takes the scow over seven passages covering every beach, the bridge, the Beck, the Narrows and the ford, and has to arrive afloat with her freight. Further tests take a full deck through the turn into the Beck, find the load the ford will pass at each level of the river, show that a bend entered faster than the survey allows puts a full deck aground, and sweep a loose deck clean in a hard turn while a tied one loses nothing. Separate tests cover the boat itself: way, the turning circle, the stream and the wind, draught, trim and list, swamping, grounding and backing off, holing, and the bridge.

### Phase 3 as built: the working day

The other half of the phase: a day for the three vehicles to share, and a page that adds it up.

- **The clock.** The day runs from 06:00 to 18:00. A second under way is a minute and a half of it, so dawn to dusk is eight minutes of travelling, which is the session the direction asked for. Every departure adds fifteen minutes for loading and paperwork, a tow an hour, a wreck two. The clock stands still at the board on purpose: planning is the part of the game that should not be hurried. Three to six legs fit in a day, depending on what carries them.
- **The weather moved from the leg count to the clock.** It used to be a function of how many legs the outfit had run. It is now a function of the day and the hour, so a spell of rain lasts most of a working day and comes round every three days or so. The first day is dry with the river falling, the second has rain by early afternoon, and the third opens wet with the river in flood. The kindness to a newcomer (a soft wind, and nothing wet for the first two legs) still goes by legs.
- **The forecast.** The board gives the next change before dusk, and the ledger gives tomorrow's rain, wind and river. Both are read from the same function the weather comes from, so they are never wrong. The uncertainty is in what you can get done before it, not in the forecast.
- **Dusk.** Nothing leaves after 18:00. A leg begun before then finishes in the low sun, then in failing light, and by 19:15 in the dark: the land, the water and the sky go down together and the vehicle's lamps come on. The board says when a leg would end after dark and lets you take it.
- **The ledger.** One page: freight in, fuel, repairs, freight lost, wrecks and tows, and $40 for the yard and the wages. It is stamped in the black or in the red, or as the best day yet. Every board has fresh freight the next morning, and freight still aboard stays aboard. The day can be closed early at the same $40.
- **What it does to the choice of vehicle.** The aeroplane is the quickest and carries the least; the scow carries the most and takes the most daylight; the flatbed is between them and is the one the rain hurts. With a day to ration and a forecast to read, which of them takes the first load of the morning is a decision. That is this phase's question, and it can now be put to a player.
- **Known limits.** The weather is read when a leg starts and holds for that leg: rain does not arrive halfway through one, and there is no cell to see coming or to go round. That is Phase 4's. The weather also holds through the night. The dark has no rules of its own: strips are not lit and nothing is harder to grip, it is only harder to see. Standing with the valley left the board's header to make room for the day and is given on every receipt.
- **How it is checked.** Tests cover the clock and what a leg, a tow and a wreck take off it, the weather's place in the day and its continuity from one dusk to the next dawn, the forecast and the outlook as worded, the light through the day, the day's tally as receipts, wrecks and tows add to it, the ledger's lines and its total, and saves from before the day existed waking on day 1 at dawn. In a browser, a full day was run on the scow at three screen sizes: out at dawn, a load taken late, dusk and dark on the river, the ledger, and the second morning. The aeroplane and the flatbed were each run into the dark.

### Phase 4 as built: the 8 km country

The country round the valley, for the three vehicles that already work it. No vehicle was added and no system was replaced: the clock, the weather calendar, fuel, repairs, freight carried over and the ledger all run as they did, over more ground.

- **Built, not stretched.** The valley is the old map exactly: every strip, road, bend and bar where it was, and every Phase 1 to 3 test still passing against it. The new ground is its own geography round it. The Kell Range rises to the north with a shelf for the tarn and a corrie above it. The Dale runs west under the Westmoor to Ashby. The Harrow Badlands lie east, red, cut by Redwater Wash and topped by a mesa. The coast runs along the south and east with the estuary, the harbour and the Skerries out to sea. The basin's edge is ragged, the range front wanders, and the land and the sea run on past the edge of the map rather than stopping.
- **Eight new places, each with a trade.** Ashby Field (the market town: grain, cheese, wool, lambs), Force Foot (the boatyard under the falls), Tarn Dam (the waterworks: samples, reports, a sluice gate, a turbine runner), High Corrie (the shepherds' bothy: fleeces, rams, a sheepdog for the vet, and winter hay going up), Redwater (the copper smelter: ingots, wire, sheet, acid), Table Mesa (the survey camp: drill cores, a broken theodolite, a fossil jaw in plaster), Port Varrow (the harbour: coal, tea, chandlery, mail and fish off the boats) and Skerry Light (the lighthouse: lobsters out, lamp oil and a new lens in). The old places trade with the new ones: oak crooks from the sawmill to the boatyard, machine parts from the port to the mine.
- **Seven new strips, eleven roads, three new landings.** Ashby and the Port have long easy strips; the Tarn shelf, Redwater and the mesa are gravel with something to think about; High Corrie, at 140 m uphill with one try, is the hardest strip in the country and the last to open. Seven new roads join the four from Phase 2, 16 km in all. The new landings are the pool under the falls, the quay at the Port and the beach under Skerry Light.
- **Route choices.** Two places have a long good road and a short bad one. Tarn Dam is 2.3 km up the Fell Road at 10% on gravel, or 0.8 km up the Force Track beside the falls at 12% on dirt. Redwater is round by the sealed Port and Redwater Roads through Harrow Cross, or straight over the badlands on the Mine Track. In the dry the short way is quicker. In the rain both are mud, with less grip on the steep pitches than anywhere else in the country. The Port can be reached by all three: by air in about three minutes, by the long sealed road, or down the river and the estuary with the heaviest load.
- **Weather exposure without fronts.** The plan asked for weather fronts that cross the country and can be flown round. They were not built. One sky over the whole country, read when the leg starts, is what the clock, the forecast and the ledger already rely on, and a front would have needed a second weather model running beside it. Exposure was done with the physics already there. Rising and sinking air come from the wind against the slope, so they are strongest on the steep high ground of the Kell Range and the mesa. Chop comes from the wind over open water, scaled by how exposed the water is: the river under its banks at 0.3, the lake at 1, the sea at 1.6. On a windy day the sea ships water over the side of a deep boat at speeds the lake would let her keep.
- **The Pelican was left out.** The brief for this phase asked for no unnecessary vehicles, and the country gives the three it has enough to do. Drops and snatches wait for a reason to exist.
- **Opened by standing, a district at a time.** Four deliveries make a bush pilot and open Ashby, Force Foot and the Port alongside the sawmill, the mine and the farm. Ten open the Tarn, Redwater, Birk Camp and Kell Shoulder; twenty the mesa and the light; thirty-four High Corrie. A new player meets the valley first, as before.
- **Something to steer by.** Every far place has a landmark you can see from a long way off: Ashby's church tower and mill, the dam on Kell Tarn and Kell Force falling sheer into the pool, the bothy and its fold, the smelter chimney and its slag, the survey camp on top of the mesa, the cranes on the quay, the lighthouse, the channel buoys, the smithy at Harrow Cross. Each district has its own ground colours. The haze reaches further.
- **The chart and the map.** The board has a chart of the country and of the valley, with the districts lettered and every place marked. A place's sheet gives its strip, road and water, what it sends and takes, the standing it opens at, and the distance from where you stand by each vehicle. Under way the minimap is a moving window over the whole country, painted from the same survey as the ground, with a pointer on its rim for a place off the edge.
- **The ground on a phone.** The country is kept in 400 m tiles worked out when first needed: coarse blocks from a 40 m grid across all of it, fine tiles from a 10 m grid near the camera, surveyed on a worker thread with the ground underfoot first. Trees, hedges and rocks are planted per tile from their position, so the aeroplane hits the same trees the scene draws. Every place's still pieces are merged into a few meshes per patch of ground, and the small ones are drawn only within 2 km. `?perf` shows what that costs.
- **Economy.** Pay grows with distance, so the far places are where the money is. Averaged over every pair of places, a mid-weight load earns per real second of the day: the Heron $1.43 in the valley and $1.91 in the far country, the flatbed $1.37 and $1.32, the scow $1.10 and $1.23. The aeroplane is the quickest money and the most limited lift; the truck and the scow make it up on weight. The longest truck legs take most of a working day at the pace the pricing assumes, and are honest about it: the board gives the time they should arrive, and a leg can run on past dusk with its lamps lit. Nothing was rebalanced to fit the bigger country.
- **What driving every new leg turned up.** The hired driver now takes the flatbed over every new road both ways, empty and with a full bed, dry and wet, and the helmsman takes the scow to every new landing. Three things gave way and were fixed at the root. Harrow Cross had fifteen metres of open ground in it, because the Port Road's corner is rounded when it is laid out and the Redwater Road still ended where the corner was drawn: a loaded truck coming down from Redwater went over in the dogleg. A road that ends on another now starts where that road really runs. The Force Track and the Mine Track held 16% for two hundred metres and more, longer than a run at them carries in the mud; they are built to 12% now, still the steepest long climbs in the country. And the hired driver floored it in the mud and dug in; it now eases off when the wheels spin.
- **Measured, on a proxy for a phone.** In a phone-sized browser (844 by 390 at three device pixels to the CSS pixel) with the CPU slowed four times and a phone's network, the production build is ready to play in 4.7 s. It draws 168 calls at home, 184 at the board and 118 to 271 in the air across the country, with 255,000 to 626,000 triangles, and the game's own work is 13 to 27 ms a frame at that slowdown. The JavaScript heap was 57 MB after crossing the country, with no errors. The Phase 3 build on the same harness drew 125 calls and was ready in 2.8 s, so the country costs about a third more in draw calls and about two seconds at a slow start. The browser used software rendering, so its frame rate means nothing; the real figure needs a real phone (section 10).
- **Journeys run in a browser.** On the production build, at phone size, through the real board: the flatbed from the airfield to Ashby Field with the country mail (delivered and stamped SHARP), and the scow from the slip on the lake down the Beck, up the river through the Narrows to Force Foot. Every strip in the country is flown into and out of by the scripted pilot in the test suite.
- **Known limits.** The weather is still read when a leg starts and holds for the leg. High Corrie and the mesa are reachable only by air and Skerry Light only by air or sea, on purpose. The snow on Mount Kell reads as a pale pink patch on the chart. Buildings and props still do not stop a vehicle. The hired crews remain test tools until Phase 5.
- **How it is checked.** Tests cover the twelve strips (graded, clear of trees and tall things, not crossed by a road), the landmarks (nothing on a strip, a road or the water, and the falls dropping sheer into the pool), the merge of still meshes (colours, winding, what is kept apart, what is drawn only nearby), the chart, the map and the `?perf` readout, a road that ends on another meeting it, and every new road, water leg and strip by the hired driver, helmsman and pilot. Not yet checked on a real iPhone: that is section 10, and it is the first thing to do with this build.

### Phase 5 as built: a country that lives

The same 8 km country, the same eighteen places and the same three vehicles. Nothing in the freight loop was replaced: you still pick a load off the board, carry it and get paid on the receipt.

- **What the country needs.** Every place but home lives on one thing it cannot make for itself, and keeps a few days of it. It uses a day's worth every night, and the country's own carts and boats bring some of it in. A place with under two days left is short: freight for it is stamped WANTED on the board and pays a quarter over. A place that has run out pays half over, every board that can send it something does, and it has one load fewer to send until someone gets through. A delivery in good order tops it up, and the receipt says by how many days. The ledger at dusk names who will be short in the morning. The chart shows short places with a red seal, the supply lines to the place you pick in dashed red, and your own lanes in orange, heavier the more you have worked them. A place's sheet says what it needs, where that comes from, who brought the last of it and when, and how many loads you have carried there. That is the whole of it: no prices to watch and no market screen. The player learns which places run dry and which lanes keep them going.
- **Buildings you can run into.** Every building in the country is solid now: houses, sheds, hangars, docks, the landmarks. Each is a footprint and a height worked out from the meshes the scene already draws, so what you see is what you hit, and nothing has an invisible wall round it. A group of parts that stands upright and fits within 40 m is one building (an open-sided shed is a building, not four posts). Fences, posts, drums, crates and anything under 2 m are not. Heaps of spoil and rounded hills are ground, not walls. The flatbed meets a building the way it already met a tree: a knock and a stop at a crawl, a wreck above 9 m/s, with the bed's full width taken into account. The aeroplane crashes into one as it would into the trees. The scow was left alone on purpose: banks ground her well before any building.
- **Nothing in the way.** Tests check that no building stands within a metre of a road, within 11 m of a yard's middle, within 20 m of a landing, on a strip or its 4 m margins and 60 m approach lanes, or in water. Three things failed that check and were moved: the quarry crusher stood 3.4 m over the Gorge Road, and the docks at Ashby and the mine reached onto the Riverside Road and the Mine Track. A dock now turns round its yard until it is 3 m clear of every road. The hired driver and the scripted pilot meet every building on every leg they run, and every leg still gets through.

- **The chart.** Mount Kell's snow read as a pale pink patch: the chart's own colour ramp ran from green to a warm salmon with height. The chart now follows the same stops as the ground itself: green low ground, olive upland, grey crest, then snow at the same snowline, lower on the basin's own Kell than on the range's tops. The district colours were checked again at both scales: the rust of the badlands, the tawny fell of the Kell Range and the heather of the Westmoor each read as their own ground, and every label keeps its halo over them.
- **Getting ready for a phone.** The checklist in section 10 still has to be done on a real iPhone, and none of it has been. What could be done without one was to find where the frame goes and cut what was plainly wasteful. A census of every draw call over the quarry found the aeroplane drawing itself in 35 calls in every frame of every flight, and the flatbed and the scow in about 50 each. Their still parts are now merged as the places' are: 11 calls for the Heron, 11 for the flatbed and 6 for the scow, with the wheels, the propeller, the ramp, the drop sides and the lamps kept apart because they move or light up. Each place builder also merged its own pieces separately, so one patch of ground could hold a strip's mesh, a yard's, a road's and a farm's of the same kind. They are now merged once more across the builders, on 1 km patches: the whole of it is about 50,000 triangles, so drawing a little off screen costs a phone less than another call.
- **What that bought, on the same proxy** (844 by 390 at three device pixels, CPU slowed four times, a phone's network, software rendering): 136 calls at home where there were 168, 148 at the board where there were 184, and 92 to 219 in the air where there were 118 to 271 (213 over the quarry, 219 over the port). Geometries in memory after crossing the country fell from 331 to 248. Triangles barely moved, because the vehicles and places were never where the triangles were: the ground and the trees are. Ready to play was 4.0 to 4.4 s across runs, as before: the boot is split between building the country (about 2 s of script at that slowdown) and the browser compiling and uploading it. The frame rate on that harness is the software renderer's and means nothing.
- **What was looked at and left.** The ground, the water over it and the trees are the largest share now, about 100 calls over the quarry, and are already drawn in tiles and instanced groves; merging them further would cost culling and memory for a gain that only a real phone can show is needed. The board already draws the scene behind it a sixth as often. A lost WebGL context, which Safari can cause when the game is left in the background, was simulated in a desktop browser: the game carried on drawing when it came back. Whether Safari does the same on an iPhone is on the checklist.

### Phase 6 as built (1 of 3): the chains are real

The trade already described a network: ore from the mine to Redwater, copper from Redwater to the port, coke back from the port, pit props from the sawmill to the mine, lamp oil out to Skerry Light. But a place's own supply never changed what it sent, and the country's own carts brought freight from anywhere, so every place ran on its own. And left alone for forty days the country stayed at ten to fourteen places of seventeen working, with nobody carrying anything: it did not need the outfit. One rule changes that, and nothing new was added to save or to show.

- **A place that has run out stops sending what others run on.** A product is any load that keeps another place going. A stopped place's board still has its empties, returns and repairs, and the last of what it made, one load at most; the rest of its products come back when it is supplied.
- **The country's carts only carry from a place that is working, and never from the airfield.** The airfield is the outfit's own: what comes in through it moves only if the outfit carries it. When every supplier of a place has stopped, a little still gets through now and then (a day and a half, one night in eight), so nothing is lost for good, but it is not on the record as anyone's.
- **A delivery is worth more.** A load now brings a day plus a day for every 400 kg, up to five days for a tonne and a half, where it brought half a day plus a day for 500 kg. One delivery has to matter for one outfit to matter to seventeen places.
- **The balance, as a test.** A headless run of the whole country open for sixty days, with an outfit carrying staple loads to the worst-off place it can supply, gives (places working, after the first twenty days): 64% with nobody carrying, 72% at two loads a day, 80% at three, 95% at four, all of them at six. A working day is three to five legs, so three loads of what places need is a steady outfit and six a good one. The tests hold the bands: left alone it runs down, a steady outfit keeps more than three quarters going, a good one keeps everything, and every place that stops starts again.
- **What you see.** The chart's sheet marks a supplier that has stopped ("Blackwater Mine (stopped)") and says what a stopped place is no longer sending ("No more copper ingots, copper wire and 3 more until it is supplied"). The ledger at dusk adds it to the shortage: "Redwater is out of ore and fuel for the furnace and has stopped sending copper ingots."
- **Early in a game** only the open places use anything, so a new outfit in the valley has fewer places to keep than the sixty-day test. Places not yet open keep their stock and count as working.

### Phase 6 as built (2 of 3): you can see it

The chains were real but only on paper: the chart's seals and the ledger's lines. Now each place shows its own state in the world, from one number and nothing else: its stock.

- **Vigour, from stock only.** A place's vigour is 1 when the chart calls it stocked, 0 when it calls it out, and 0.3 to 0.7 when short, by how many days it has left. A place the outfit cannot reach yet shows 1, as the chart does not judge it. Every effect below reads the same number, so the world never shows a shortage the economy does not have: the tests check that every effect is exactly as it always was at every stocked level, strictly between its stocked and out looks when short, and never better for a place that is worse.
- **Skerry Light, the showcase.** The lantern burns warm by day and night and the beam sweeps (faint by day, plain after dusk). Short of oil, the lamp burns lower and gutters, dipping and recovering, deeper the lower it is. Out of oil, the lantern is dark glass and there is no beam. The light lives on what the port sends it, so when the port fails the light follows a few nights later.
- **Redwater.** The smelter's nine puffs of smoke go out in an order spread round the column as it runs down, so a thin plume is still a plume; the furnace mouth cools with them. Out, there is no smoke and no glow.
- **Port Varrow.** The two quay cranes, which were baked into the place, now slew between the hold and the quay, slower when short, parked where they stand when out. Each has a cable and a hook. Both jibs are one instanced mesh.
- **Blackwater Mine.** The generator's exhaust thins and stops with the mine.
- **Windows, everywhere.** Every house in the country has windows on its long walls (258 of them, one instanced mesh). After dark, three quarters of a working place's windows are lit, fewer as it runs down, a quarter when it has stopped: people still live there. Each window has its own turn to go dark, so a town dims one window at a time. One place running out never darkens another: each place reads only its own stock.
- **Transitions.** What shows eases to what is so over about a second and a half, so a change is watched rather than cut: Working to Short to Out to Working was filmed in the production build, and the tests run the same sequence at 60 frames a second (no overshoot, still visibly moving a quarter of a second in, settled within six seconds), and count the lit windows in Ashby going down one step at a time and back up the same way.
- **What it costs.** Two draw calls: the windows and the jibs. The lantern replaces the lamp it had; the smoke, the furnace and the beam were already there, and they stop being drawn when they have nothing to show. On the #40 harness (the production build at 844 by 390, CPU slowed four times), against main on the same machine: title 147 to 148, board 148 to 149, home 136 to 137, the quarry 217 to 218, Ashby 119 to 120, Table Mesa 199 to 200, the Port 219 to 221, Skerry Light 110 to 111. High Corrie read 91 to 95 on one pass and 94 to 94 on another, where the tree tiles had loaded differently. The ceiling is 10.
- **Clearance.** Nothing new is something to run into: the jibs are in the air (the lowest thing on one is the hook, eight metres up), the windows are on walls, the lantern is drawn over the glass it always had. Every building's footprint and height is identical to before, checked by listing all 113 before and after. The tests hold the jibs' whole sweep clear of every strip and its lanes, every road and the port's beach; and every window on a building, off every road and strip, on dry ground.
- **Still to do on a real phone.** Whether the faint daytime beam and the lit windows read on an iPhone screen outdoors is in Section 10.

### Phase 6 as built (3 of 3): worth keeping running

Keeping a place going was its own reward only in the negative: nothing went wrong. This part gives recovery and steady work something to show for themselves, without a new currency, a new screen or a change to what the country's own carts carry. One count is new in the save: how many mornings in a row each place has woken stocked.

- **Brought back.** A delivery that puts a place that had run out back to work is said first on the receipt, in the paper's stencil: "The light at Skerry is lit again." then what it sends again. The ledger at dusk names who was brought back that day. In the world, what shows rises more slowly than it falls (2.6 s against 1.4 s to get most of the way), so a recovery is there to be watched: the lamp gutters while it catches, the furnace warms, the windows come on one at a time.
- **Thriving.** Three stocked mornings running, counted at the close of the day after the night's use and the country's carts; one morning short and the count starts again. A thriving place has one more load on its board. In the world it reads as a little more than working, from the same one number: vigour 1.2, so nine in ten of its windows lit where a working place has three in four, and the cranes slewing faster. Nothing else goes past its working look: smoke, furnace and beam are capped at 1, and the tests check that. The chart gives it a green seal, in the corner where a short place has its red one, and its sheet says Thriving.
- **Big loads.** Eleven places have one (the port two): a season's worth of what another place lives on, 1.5 to 2.4 tonnes, so the flatbed or the scow and never the Heron. A place offers it only while it is thriving and every place that sends it what it runs on is working, so the big load is what a whole chain earns, not a timer. It goes to whichever of its places is lowest, comes first on the board stamped BIG LOAD, and pays half again. It is a staple of where it goes, so it supplies that place as any delivery does. It is not in the trade, so the overnight carts never carry it and the balance measured in part 1 is untouched. The sheet says what a place's big load is and what it waits for: more mornings, a stopped place behind it ("once Skerry Light is working again"), or more standing.
- **The country line.** The chart's heading is one sentence and one bar: "15 of 17 places working, 5 thriving, 1 short", and a bar in green, paper, red outline and red for thriving, working, short and out, each as wide as its count. Only the places open to the outfit are counted.
- **Milestones.** Five, each a state of the country rather than a tally: the first place brought back, the first thriving, the copper road (mine, Redwater and port all thriving at once), half the open places thriving with at least eight open, and every place in the country open and stocked. Each takes the ledger's stamp the day it is first true, with one line under it, and is kept in the save so it is never stamped again. At most one a day: the paper has room for one, and the next is still true tomorrow.
- **What it costs.** No new meshes. On the #40 harness against main on the same machine, with every place open, stocked and thriving: title 148 and 148, board 149 and 149, home 137 and 137, the quarry 218 and 218, Ashby 120 and 120, the Port 221 and 221, Skerry Light 111 and 111; High Corrie 95 and 92 and the mesa 200 and 198, where the tree tiles loaded differently. The heap after the run was 57 MB against 68. Every building's footprint and height is as it was: nothing in the world was moved or added.
- **How it is checked.** Tests count mornings and reset them, sort the country line, gate each big load on thriving, the chain behind it and standing, put it first on the board at half again, hold every big load to more than the Heron lifts, reachable by road or water from where it starts, and a staple of where it goes, mark a place brought back only when it was out and is working after, stamp each milestone once and one a day, and hold thriving's look within its bounds. In the production build at 844 by 390: a big load taken at the quarry and driven to a village that had run out, the receipt saying so, and the ledger stamped BROUGHT BACK.
- **Still outstanding.** The real-iPhone outdoor readability pass from part 2 is still in Section 10 and still undone; this part adds nothing to it and closes nothing in it.

### Phase 7 as built: the works

Phase 6 gave a place that is kept running its best work to send, and the big loads were already named for something: stone for the new school, props for a new level, copper for the ship. Phase 7 builds those things. It is the roadmap's "build projects that change the map", made out of the economy rather than out of new geometry: no new mesh, no new collision, no new freight, one new thing in the save.

- **Six works,** each at one place and each made of that place's big loads: the new school at the village (three loads of stone), the new level at the mine (three of props), a new coble at the fish camp (one), the keel at Force Foot (two of oak), the full blast at Redwater (two of rich ore and a season's coke) and the ship at the port (copper, harvest grain, the wool clip and kelp ash, one of each, from four places across the country).
- **How a load counts.** A big load handed over in good order counts toward the work where it lands, before it supplies the place. A ruined one counts for nothing. A load the work no longer wants still supplies the place, as any staple does, and counts toward nothing. The receipt says how far it has got ("The new school: 2 of 3 loads in.").
- **What a work buys.** A place with its work built keeps nine days of what it needs instead of six: the delivery that finishes it, the overnight carts and the trickle all fill it to nine. A deeper store rides out the nights nobody comes, so the place stays thriving and its own big load comes round more often, and that load is what the next work is made of. That is the whole progression: the mine's new level keeps the ore going to Redwater, Redwater on full blast keeps the copper going to the port, and the ship sails.
- **Done is done, except the ship.** A built work's big load is not offered again (the chart says "None now: the new school at Varrow Village is done"), though a thriving place still has its extra load. Where a place has two big loads (the port: coke for Redwater and winter oil for Skerry), the one still wanted is sent. The ship comes round again: when the fourth part of her cargo is in she sails, her hold is emptied and the next ship starts loading. Her sailings are counted.
- **What you see.** The receipt says the work is done in the paper's stencil. The ledger stamps BUILT, or SAILED FULL the first time the ship goes, through the milestone system, so it is one stamp a day at most; later sailings are a line. Each place's chart sheet says how its work stands, and the chart's heading counts the works built and the ship's sailings once the first load for one is in. In the world, Redwater on full blast puts up a plume 1.8 times the size and half as dense again, with a hotter furnace mouth, for as long as it is stocked; it eases away as the smelter runs short. The full blast and the ship (see below) are visible from the air; the others are not things a pilot would see at a glance.
- **The balance.** Nothing changes for a country where nothing is built: the same nights, to the day, as the tests check. With every work built, a steady outfit's country is at least as well off as before, and left alone it still runs down. The tests hold both.
- **How it is checked.** Every work is made of big loads that really go there and are staples there; each place has one work at most; loads count in, the last builds it, a ruined one does not count, a built work wants no more and its big load stops while the ship's do not; the bigger store fills from the delivery, the carts and the trickle and from nothing else; a save is read back and a bad one cannot claim a work or more stock than a place keeps; the receipt, the ledger (once, then a line), the chart rows and the heading say what is so; and the full blast shows only while it is built and stocked. In the production build at 844 by 390: the last load of stone driven from the quarry to the village, the receipt and the ledger saying the school is built, and the chart counting it.
- **The country made.** The game's ending, and the one thing added after the works themselves. The night the last work is built, the ledger is stamped THE COUNTRY MADE, with the day and the loads delivered, through the same milestone system and ahead of any other mark; no work is stamped on its own after it, and the last work's own news is still a line under it. The title page then says "The country made on day N." Play goes on: the ship keeps sailing, the country keeps running down without freight, and a new outfit starts from the first morning. A milestone's stamp is a phrase, not a word, so stamps of more than thirteen letters are cut at 18 px: "The country made", "Country running" and "The copper road" now clear the day's total beside them at 844 by 390, where before the longest ran into it.
- **Still outstanding.** The real-iPhone outdoor readability pass is still in Section 10, unchanged and undone.

### The ship at Port Varrow

The ship was the one work that was only words: the coast loaded her, the receipt said she sailed, and the quay stood empty. Now she is there.

- **At the quay.** A 46 m steamer lies alongside the quay's sea face, bow down the estuary, under the two cranes, whose hooks swing over her hatches. Riding light she shows a red boot-topping above the water. Each of her four cargoes stands on its own hatch as it comes aboard, in its own colour: copper, grain, the wool clip, kelp ash. She settles 0.375 m with each, so with the fourth aboard the red is under water. A player at the port can read how far she has got without opening the chart.
- **Sailing.** The load that completes her casts her off then and there. She gathers way over her first few lengths, follows the deep water down the estuary past the harbour light, then bears away east into open water, clear of the islands off the mouth, and is gone about four minutes later. If the game is reloaded that day the quay is simply empty. The next ship is alongside at the next dawn, empty, and the receipt's "The next ship is loading" is now literally true.
- **What it costs.** Two meshes: her hull with everything fixed to it, and her four cargoes as one instanced mesh. Nothing is solid and no collision changes: she is clear of every way in and out by water by more than 12 m and of the port's beach by more than 40 m, and the tests hold both. Her funnel and masts stand under the cranes' hooks even at the river's highest.
- **How it is checked.** She lies afloat and off the quay's face; she is clear of the beach and of every passage to and from the port; she stands under the hooks; she settles with each cargo until the boot-topping is under; her deck shows exactly the cargoes aboard, in four distinct colours; her way out is in water the whole way and runs far enough to be gone; she gathers way without a jump; and she is shown at the quay, sailing, and not at all once gone. In the production build at 844 by 390 she was photographed riding light, with two and three cargoes aboard, and at 20, 70 and 150 seconds out.

### A whole game, played by script: the pacing run

The works were checked load by load; nobody had played the game through. So a script did: from the first morning, with the real boards, rules, nights, standing and leg times, a player who takes the best-paying loads from wherever they are, runs each leg at 0.65, 0.8 or 1.0 of a fair run, flies, drives and sails cleanly, and closes each day at dusk. 120 days each time. What it found, and what was done:

- **The sawmill could never thrive.** It was the only place in the country supplied by the airfield alone, and the country's own carts never carry from the airfield, so nothing reached it overnight: every night it used a day of stock that only the outfit could replace, a few light loads at a time. In 120 days it never woke stocked three mornings running, so its big load never came and **the new level at the mine could never be built**, which meant the country could never be made. When it ran dry, the props stopped for the mine, the larch for Force Foot and the port, and the timber for the village. Fixed at the root: the bread and pies the village already sends the sawmill now count as something it runs on, so it has a supplier the carts come from, and the diesel tank the airfield sends the mine and the quarry now goes to the sawmill as well, a load worth a flatbed run. A test now holds every place to having a supplier other than the airfield.
- **Big loads were ready, but nobody knew.** On most days some place had a big load ready for a work still being built, but a big load shows only on its own place's board. A player taking the best work in front of them (as the script did) found one by luck: the first on day 6 to 21, and in 120 days they built one or two works, never all six. Now every board names the nearest big load ready elsewhere that a work still wants, with what it is, and tapping it opens the chart at that place. The load's own tag says which of its work's loads it is ("Load 2 of 3"). A big load for nothing (the sands' fish meal, the port's winter oil) is not named.
- **After the fix.** The same script, following the board's note: the first work built on day 6 or 7, all six by day 34 to 50 (depending on pace), and the ship sailing full every week or so after that. At about three or four legs a day, a game day is roughly ten minutes of play, so the first work comes in the first hour or so and the country is made in about six to nine hours.
- **Found and left alone, then fixed.** The money stopped mattering early. A steady outfit cleared every upgrade (about $13,700 in all) within the first week, and cash only climbed after that. Fixed next, by regular runs (below).
- **Not measured.** The script never wrecks, never spills a load and never gets lost, so a real player's days are slower than these; how much slower needs real hands.

### Regular runs: money that matters

The pacing run found that money stopped mattering in the first week. What pays was not changed; what was missing was something worth spending on. So the outfit can now put its own lorries on the runs it knows.

- **Knowing a run.** Every load carried between two places counts on that lane, either way. Once three have been carried between a place and one of its suppliers, the place's sheet on the chart offers a regular run from that supplier, with the staple it would bring. Before that, the sheet says how many more loads it takes and between where. If several suppliers are known, the run comes from the one you have carried most for, the nearer on a tie, and brings the heaviest staple that place sends.
- **What it does.** Every night its supplier is working, the run brings the place a day and a half of stock, after the night's use and the country's own carts, and never past what the place keeps (six days, nine with its work built). It does not run from a place that has stopped, and the sheet says "Waiting on" that place. The place's "last in" says it came on your regular run. A run is the steady way to keep a place thriving, and so to keep its big loads coming.
- **What it costs.** The vehicle up front, $3,000 plus $3 a metre of the straight-line distance, to the nearest $500; and its crew every night, $40 plus $1 for every 40 m, to the nearest $5. The wages are one line on the ledger, "Regular runs", with the crews by what they are ("2 drivers", "1 skipper", "3 crews" when they are mixed). One run to a place. Stopping one is a confirm, pays the crew off and sells the vehicle for nothing. A run is bought only with the cash in hand, and the button says how much is short.
- **The numbers.** All seventeen runs together: $131,000 and $1,345 a night. The cheapest is the village's cement or the mine's pit props, $4,500 and $50 a night; the dearest is Ashby's copper wire from Redwater, $19,500 and $180.
- **What the pacing run says now.** The same script at 0.8 of a fair run, following the board's note and buying the cheapest run it knows whenever it can keep $3,000 and three nights' wages in hand: it bought its first run on day 4 and its sixteenth on day 51, and its cash stayed between about $3,000 and $28,000 until about day 60 (without runs it held $35,000 by day 10 and $110,000 by day 30). All six works were built by day 25 instead of day 34. At 0.65 it bought 14 runs, the last on day 33; at 1.0 all 17, the last on day 79.
- **Honestly.** Once every run is on, money gathers again; that is the late game, after the country is made. The script buys no upgrades, which would hold cash down a little longer. Runs make the works come sooner, which was wanted. And a player who never opens a place's sheet never meets them; the sheet is where a run is offered.
- **How it is checked.** Every place that lives on something can have a run, from a place that really sends it, with what it lives on; only between places open to you; from the supplier carried for most; dearer the further it goes; refused until known, while short, or twice; stopped with nothing back; brings a day and a half when its supplier works and nothing when it has stopped, the driver paid either way; never past what a place keeps; with no runs the ledger is unchanged; kept in a save, and a bad save cannot claim a run that does not exist; and the sheet's three states say what is so. In the production build at 844 by 390 and 667 by 375: the sheet before the run is known, short of cash, offered, the confirm over the chart, and running.

### On the roads: the country's traffic

The runs were a ledger line, the same mistake the ship had been. Now they are on the roads, and the country has traffic of its own.

- **Your runs.** A run goes the way it can: by road if a road joins the two places, else by water, else the quickest way there is. So the village's cement comes by lorry, Skerry Light's coal by boat, and Kell's smoked fish by aeroplane; the sawmill's fence posts go to Lowmoor by lorry to the inn and on by boat. The chart, the confirm and the ledger name what goes on it ("an aeroplane of your own", "A boat and a skipper bring", "1 skipper"). Each vehicle is the outfit's own model in its own cream and red, going back and forth: loaded, with its freight sheeted down, going out; empty coming back; a stand at each end. While its supplier has stopped it waits at that end, empty, which is the "Waiting on" the chart shows.
- **The country's.** For every place open to you that lives on something, one lorry or boat runs to it from its nearest supplier that is working and that a lorry or a boat can come straight from, never the airfield: the same rule as the carts overnight. A supplier that stops takes its traffic off the road, so a place in trouble is a quiet road as well as a dark window. They are the same makes as the outfit's, in working colours (a green, a slate, a brown, a grey, a plum), never cream and red.
- **Manners.** Nothing is solid and no collision changes. A lorry or a boat stops short of yours when you are where it is about to be, and goes on when you have gone; it keeps to the left of the road; on the ground and the water it comes round to a new heading at a turning pace rather than snapping round. An aeroplane leaves its shed, takes off out of a one-way strip downhill and lands into one uphill, comes in on the strip's line, clears every hill between by a margin, banks into its turns, and does not leave its shed while you are on either strip.
- **The board.** When a run becomes known and you have not looked at it, the board says so where the big-load note goes (the big load comes first): "Run to Varrow Village known. Put a lorry of your own on it." Tapping it opens the chart there, and once a place's sheet has been seen it is not news again.
- **What it costs.** Three instanced meshes, lorries, boats and aeroplanes, each drawn only when one is within sight (1.5 km for lorries, 1.8 km for boats, 3.2 km for aeroplanes) and culled as one. In the production build at 844 by 390 with every place open, against `main`: no more than two extra draws anywhere on the perf run, and about 5,000 more triangles.
- **How it is checked.** One country vehicle to a place at most, from a working supplier that really sends it, never the airfield, never by air; a stopped place sends nobody and a closed one sees nobody; every run there could be has a way; a lorry goes yard to yard by road, a boat stays on the water beach to beach, an aeroplane takes off and lands on the strips (uphill into a one-way one) and clears the ground between; a vehicle shuttles with a stand at each end, stops for you and goes on, and a run that is not running comes home and waits; the country does not all set out at once; the words name the right vehicle and crew; and the board's note goes once its place has been seen. In the production build: lorries in the outfit's livery loaded and empty on the valley road and the forest track, country scows on the river, and an aeroplane over the forest on its way to Kell.

### The people who sign for it

The country had places and stock and works, and nobody in it. Now every place has someone at the end of the leg.

- **Who.** Eighteen people, one at each place, each with a name, what they do, four ordinary lines, and for every place that lives on something a line for when it is still short and one for when the load brought it back to work; for every place with a work, a line for the day it is finished. Edie Marsh at the airfield desk, Owen Pryce the quarry foreman, Ruth Gale at the fish camp, Sam Ellery the sawyer, Nils Bergen the hut warden on Kell, Agnes Moss the schoolmistress, Jack Hollin the pit deputy, Peg Barrow at the Bridge Inn, Will Lowther at Lowmoor, Callum Rae at Birk Camp, Ivo Penhale the boatbuilder at Force Foot, Harriet Shaw the market clerk at Ashby, Gwen Ellis the dam keeper, Hob Dent the shepherd at High Corrie, Frank Alder at the furnace, Iris Vane the surveyor on the mesa, Lew Kerrow the harbourmaster, and Annie Cole at the light.
- **Where.** On the receipt, under the total: their words, typed in italic with a rule beside them, and "Signed for by" their name. On the chart, each place's sheet says who to ask for. Nobody signs when nothing was handed over, and a wreck report has nobody's words on it.
- **What they say.** Never at random. The first of these that is so: the load finished the work there ("A school with a roof and a stove. They start on Monday."); it brought the place back to work; the arrival was hard (in anybody's words, by vehicle: "You came in hot. The yard's still shaking."); the place is still short after it; a landing nobody felt, remarked on every other time; or their ordinary lines, in turn, so the same person rarely says the same thing twice running.
- **The slip.** On a phone held sideways, the slip is now up to 600 px wide instead of 430, so the words cost no height: a receipt for two loads with a line of news fits on the screen at 844 by 390 and 667 by 375 with the button showing, as before.
- **How it is checked.** Someone at every place, no two sharing a name; four different ordinary lines each, a short line and a back line wherever a place lives on something, a finished line wherever there is a work; no em dashes, straight quotes or line over 70 characters; nobody signs for nothing; the order of what happened; the ordinary lines in turn; the greaser not every time. In the production build at 844 by 390 and 667 by 375: a receipt from the quarry with Owen Pryce's words, and the busiest receipt's height.

### What a place sounds like

Away from the engine, the country was silent. Now the place you stand at, at the board and on the paperwork, is heard; on a trip only the rain is added, since the engine says the rest.

- **The layers.** The air (more on the tops: Kell, the tarn, High Corrie, the mesa, the skerry; and more on a windy day), water against the beach or the quay where there is water, the rain as hard as it falls, and the work: a machine's low note (the crusher, the pit's winding engine, the furnace, the harbour cranes, the dam's sluice, the light's generator at night), knocks now and then (a hammer, a wagon's buffers, a chain), and a saw going through a log at the mills. Gulls call at the coast and the river's mouth, less in the rain and the dark; small birds call inland by day, and not at all in the dark.
- **The work tells you how the place is.** It is heard only once a place is more than ticking over, louder the better it is kept, and gone once it has stopped. A place that has run out is quiet as well as dark: its air and water go on, its work does not.
- **The day's last notes.** As the ledger comes up, a few soft notes on a reed with a low string under the first and last, in a small room: a good day climbs and comes home; a poor one steps down and stops short of home; the day the country is made goes the long way round and comes home. Under four seconds, the last under six; after the stamp, under the till.
- **Levels.** Everything is synthesised (no audio files) and goes through the one master, so the sound setting silences it with the rest. Measured in the production build: a place's sound sits between 0.004 and 0.017 RMS, the day's notes about 0.02, well under the engine and never clipping.
- **How it is checked.** Every place has a setting; every working place a sound of its work; a stopped place has no work in its sound and keeps its air; the work rises with how well a place is kept; water only where there is water; gulls by the sea; birds by day and quieter in the rain; more air high and windy; every level within 0..1; the good and made phrases end on the home note and the poor one does not, each within its length. In the browser, levels measured at nine places and states and for the three phrases, with no errors.

### Phase 8 as built: the winter

**The problem, measured.** The pacing script makes the country on day 25 to 50. After that every work is built, a careful outfit has all seventeen runs by about day 50 to 80, every place stays working with nobody carrying for it, and cash climbs from about $10,000 to $240,000 by day 150 with nothing to spend it on. THE COUNTRY MADE was a stamp on a ledger, and the next morning was the same as the one before. The country no longer needed the player, and the game never said it was over.

**Ideas weighed and dropped.**

- *A bigger aeroplane, a second lorry, an upgrade tier.* Something expensive to buy, with no decision in it: the money goes, and nothing about the country changes.
- *A seventh work, or a railway.* More of what the player has just finished, with new geometry to build, and still no ending.
- *Contracts that never end.* Keeps the money moving and has no conclusion.
- *Snow closing the high roads.* Tried against the map: the highest road in the country tops out at 101 m. A snowline that closes anything closes the port road and with it half the trade. The geography doesn't support it.
- *A winter the player wins by flying.* Measured: one leg moves a day or two of stock to one place, against seventeen places using a day and a half a night. Hand-carrying cannot carry a country through a winter. Whatever wins it has to be built beforehand.
- *Short winter days.* Dawn and dusk are fixed in thirty-odd places (the light, the ledger, the clock, the traffic); moving them for a season was a lot of risk for a feeling the snow already gives.

**The idea.** The country has been made in a working summer. Then the winter comes, and it tests the network the player has built: the runs, the works' deeper stores, and how full every place is when the snow comes. It is the original roadmap's "seasons", and it uses only what was already there: the stock and the nights, the runs, the weather the country already has, the three vehicles.

**The loop.**

1. *The warning.* The evening the country is made, the ledger says the first snow is due in ten days. From then the board's note counts down and names the place least ready for it (the least in hand, weighed by how exposed its run is), and the chart carries a line on the winter.
2. *Getting ready (10 days).* Two things to spend on, and one thing to do. Regular runs as before. A **winter store** at any place that lives on something: it lets the place keep seven more days of what it needs, for good, and costs $2,000 plus a dollar a metre from the airfield, to the nearest $500 ($2,500 at the village to $7,000 at Skerry Light). It is bought from the place's sheet on the chart, which also says how that place is kept going in winter. A store is only room: it fills with freight, the outfit's own and the runs', like any other stock. Seven days because a full store then sees any place through the winter on its own, with a day to spare (a place with no work keeps 6 + 7 = 13 days; the winter uses 12). And the thing to do: get every place full before the snow.
3. *The winter (8 nights).* Every place uses a day and a half a night. The country's own carts get through half as often. On a night of gales the boats stay in; on a night of snow nothing flies to the high strips; so a run by water or by air does not come that night. Lorries keep going. The weather is the country's own, read at dusk (a gale about one night in five, snow about one in three), and the board says what tonight will be. The ledger says each evening which night it was, what the weather did, which runs stayed in and who ran out. Snow lies on the fells and the high strips and falls where it would have rained; the rain's hiss and the small birds go quiet.
4. *Spring.* The first morning after the eighth night the ledger is stamped: THE WINTER KEPT if not one place ran out, and otherwise SPRING, naming the places that did. The next winter is due twenty days later, with the same ten days' warning.

**The decisions it makes.** Which places a run cannot protect: High Corrie and Table Mesa are only reached by air, and their runs stop in snow; Skerry Light, Birk and Lowmoor are reached by water and stop in gales. Whether to buy a run (dear, and works all year) or a store (cheaper, and only good if you fill it). Where to spend the last ten days' flying: a store at Corrie is filled four hundred kilograms at a time.

**The numbers, from the pacing script** (`STORE` 7, `COLD` 1.5, `CARTS` 0.5, ten days' warning, eight nights, twenty days' rest). Three scripted players at 0.65, 0.8 and 1.0 of a fair run, from the first morning: a plain one, a careful one that carries to the neediest place, and one that also buys stores once its runs are bought. Places that ran out in winters one, two and three:

| Pace | Plain | Careful | Careful, with stores |
|---|---|---|---|
| 0.65 | 3, 3, 3 | 3, 0, 0 | 2, 1, 1 |
| 0.8 | 3, 0, 0 | 3, 0, 0 | 3, 0, 0 |
| 1.0 | 5, 5, 0 | 5, 0, 0 | 5, 0, 0 |

The first winter is lost by every script, nearly always at places with no run or a run by air (Corrie, Mesa, Ashby, Tarn, Birk). The one store bought before a first snow kept its place. Money is tight in the run-up: between about $6,000 and $21,000 in hand at the first snow, against $12,000 to $20,500 for each missing run. The scripts are weak planners (they only take what is on the board in front of them, and never carry for the winter on purpose), so these are a floor for a player reading the chart, not a forecast. A player who fills the exposed places in the ten days should keep the first.

**How it ends.** The first spring is the end of the story, kept or not: after its ledger, a last page, the outfit's book: the day the country was made, the loads it carried, the ship's sailings, its runs and stores, how the first winter went and what it earned. Then "Carry on". The title page says how the outfit's winters have gone ("The winter kept", or "Winters kept: 2 of 3"), and so does the chart. The game goes on afterwards: THE WINTER KEPT is there to be won as often as the player cares to, and that is the long-term objective: a clean winter, and then another.

**Trying it on a phone.** `?try=winter` opens an outfit a month in, the country made on day 26, thirteen runs, $14,500 in hand and the first snow two nights away, with the high strips and Lowmoor left without a run. It is built in memory and never saved: the outfit on the phone is left as it was, and the title says so.

**What it keeps.** Nothing changes before the country is made: the early and middle game, the balance the tests hold, and the pacing are untouched, and stores cannot be bought before the warning. An outfit saved after the country was made gets its ten days' warning from the next time it is opened.

**How it is built.** No new meshes. `src/freight/winter.ts` holds the rules, pure and tested (`tests/winter.test.ts`); the night takes a winter's use and carts and skips the runs the weather keeps in. Snow on the ground is a colour change in the terrain's and the trees' shaders (above a ragged snowline at 58 m, on what faces the sky), and snowfall is a points layer beside the rain's streaks.

**What is honestly still open.** After two or three winters an outfit has every run and every store it wants, and cash gathers again. By then the story has ended and the winter has been kept. I'd rather the game end cleanly than invent a sink for money nobody needs. The tuning is by script; the first real winters played on a phone are what will say whether ten days is enough warning.

## 9. Risks

- **Landing a plane on a touchscreen.** Phase 1 has a landing assist (on by default, in Settings), a ground shadow and a beam on the threshold. It has been flown by script and in a desktop browser with touch emulation; it still needs hands on real phones to tune.
- **Driving on a touchscreen.** The flatbed has been driven by script, by keyboard and with touch emulation in a desktop browser. Like the landing, the stick and the lever need hands on real phones to tune.
- **Helming on a touchscreen.** The scow has been sailed by script, by keyboard and with touch emulation in a desktop browser. The beaching in particular, judged by eye over the bow, needs hands on real phones to tune.
- **The 8 km map on a phone.** The ground is drawn in tiles with less detail far away and the places are merged into a few meshes, and on a slowed-down desktop browser it holds up. Whether it holds 60 frames a second, stays cool and keeps its memory on a real iPhone has not been measured. Section 10 is the list.
- **Scope.** Three vehicle classes is three games' worth of handling. The roadmap ships one vehicle per class before any class gets a second.

## 10. On a real iPhone

Everything above was checked by script, by keyboard and in a desktop browser at phone size, with touch emulated and the CPU slowed. That is a proxy, and nothing in this section is ticked on the strength of it. It does not tell you how a thumb finds the lever, how hot the phone gets, how Safari's toolbars eat the screen, how the sound carries through a phone's speaker, or how fast a real GPU draws the country. Whether the game is any good in real hands is a separate question, for [the play-test sheet](PLAYTEST.md); this list is whether it works. These are the checks to make on an iPhone, in Safari, with the live link, and with `?perf` added to it for the numbers.

**Before you start.** Note the model and iOS version. Do one run with Low Power Mode off and one with it on. Hold the phone in landscape; check portrait on the board and the chart too. Take the ringer switch off silent: on an iPhone it silences the game too.

**Controls and touch targets**

- [ ] Every button on the title, board, load sheet, chart, receipt, wreck report, workshop, settings and ledger can be hit first time with a thumb, without zooming, and nothing fires twice.
- [ ] The stick and the lever answer from the first touch, track a thumb that slides off them, and let go cleanly. Two thumbs at once never swap roles.
- [ ] The lever's mark (power above, brakes or astern below) can be found by feel in the flatbed and the scow.
- [ ] A long press, a double tap or a pinch never zooms the page, selects text or opens the share sheet.
- [ ] The safe areas: nothing under the notch or the Dynamic Island, nothing under the home bar, in either landscape direction.

**Camera and navigation**

- [ ] The camera behind each vehicle shows the strip, the bend or the beach ahead in time to act on it.
- [ ] A landing at Kell Shoulder and at High Corrie can be judged from the screen: the threshold, the slope, the shadow.
- [ ] The scow's beaching at Force Foot and at Skerry Light can be judged over the bow.
- [ ] The beacon over the destination and the minimap's pointer are enough to find Ashby, Redwater, the Port and the Tarn without opening the chart.
- [ ] Skerry Light: by day, from the Port's approach, the lantern and the faint beam can be told from a dark light without being told to look; after dusk, the beam and the lit windows of a town read at arm's length. A light short of oil looks unsteady rather than broken.

**HUD and map readability**

- [ ] Every HUD number and label can be read at arm's length in daylight, and after dusk.
- [ ] The minimap: roads, water and your own arrow are clear; the surface label under it is readable.
- [ ] The chart: every place name can be read at full size in landscape and portrait, and a place can be picked by touch without picking its neighbour (the valley's cluster especially, on the valley chart).
- [ ] The load sheet's numbers (the run, the stopping distance, the water under the keel) can be read without squinting.

**Performance and loading** (with `?perf`)

- [ ] Time from tapping the link to a playable title, on Wi-Fi and on mobile data. `ready` in the readout.
- [ ] Frame rate and the slowest frame at the board, at home, over the badlands, over the coast and on the river. Write down `fps` and `worst`.
- [ ] Draw calls and triangles over the coast and over the quarry, the heaviest views: the proxy figures, last measured with the traffic in, are about 222 at the port and 216 at the quarry.
- [ ] Ten minutes of play: does the phone get hot, does the frame rate fall, does memory keep climbing, does Safari reload the page?
- [ ] Leave the game for the home screen and come back: it should be where you left it, not a blank screen or a reload. Do it once mid-flight and once after a few minutes away, when Safari is likelier to have dropped the WebGL context.

**Sound, through the phone's own speaker**

- [ ] The engine of each vehicle can be heard and changes with the throttle, without being harsh at full power.
- [ ] Standing at the port, the quarry and Redwater, the place's own sound (water and gulls, the crusher, the furnace) is there but under the engine and the paperwork chimes. At a place that has run out, its work is quiet.
- [ ] The few notes at the dusk ledger are heard, and are not cut off by the stamp or the till.
- [ ] The sound setting silences everything at once, and the game's sound stops when the phone is locked or Safari is left.
- [ ] Rain is a soft hiss, not a harsh one.

**Complete journeys**

- [ ] The Heron: the airfield to Ashby Field and back with a load, then a far strip such as Redwater or Tarn Dam, then High Corrie once it is open.
- [ ] The flatbed: the airfield to Ashby Field on the Dale Road; then up to Tarn Dam by the Force Track, in the rain if the day allows.
- [ ] The scow: the slip on the lake to Force Foot, and the Port to Skerry Light across the sea on a windy day.
- [ ] A relay: freight that changes vehicle, carried to its end.
- [ ] A full day, dawn to the ledger, and the next morning.

Write the results into the pull request that follows, with the phone's model, and treat anything that fails here as a bug in the build, not in the player.
