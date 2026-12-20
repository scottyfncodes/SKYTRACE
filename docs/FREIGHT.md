# SKYTRACE: FREIGHT

The direction for turning SkyTrace into a freight game, and the record of what has been built.

**Status: one of each vehicle is built and live.** The Heron flies freight between five strips on the Varrow Basin map, the six-wheel flatbed carries the same freight over four roads, and the scow carries it down 3.3 km of river and across the lake to five beaches: ten places in all, in the dry and in the rain. All three work one day, from 06:00 to dusk, with the weather moving through it and a ledger at the end. Phase 3 is complete.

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

The current map is 2.4 km across. A plane crosses it in under thirty seconds, the road network is about 1.5 km and the river about 3 km. It is big enough to prove each vehicle and too small to be the game.

**The Varrow Country**, about 8 km square, built with the same technique (terrain as a function over plain data), in four districts down one river:

| District | Setting | Who can reach it |
| --- | --- | --- |
| Kell Range | Alpine: high strips, a pass, a glacier lake | Planes; trucks when the pass is open |
| Harrow Badlands | Canyons, mesas, a mine | Trucks on the Gorge Road; planes onto the mesa |
| Varrow Lowlands | Farms, forest, river towns | All three: here the choice of vehicle is a real one |
| Port Varrow and the Skerries | Harbour, industry, islands | Boats; planes onto short island strips |

Geography does the gating. Some places only one vehicle can reach, so a single piece of cargo sometimes travels by truck, then boat, then plane, with its condition carried across every leg.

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
| **4. The Country** | The 8 km map in four districts. Moving weather fronts, rising and sinking air on the ridges, rated strips and roads. The Pelican, with drops and snatches. | Do terrain and weather carry the difficulty on their own? |
| **5. The Network** | Proven routes run by hired crews. Build projects that change the map. The Albatross carrying a truck. A second truck and a second boat. Seasons. | Do you want one more day? |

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

## 9. Risks

- **Landing a plane on a touchscreen.** Phase 1 has a landing assist (on by default, in Settings), a ground shadow and a beam on the threshold. It has been flown by script and in a desktop browser with touch emulation; it still needs hands on real phones to tune.
- **Driving on a touchscreen.** The flatbed has been driven by script, by keyboard and with touch emulation in a desktop browser. Like the landing, the stick and the lever need hands on real phones to tune.
- **Helming on a touchscreen.** The scow has been sailed by script, by keyboard and with touch emulation in a desktop browser. The beaching in particular, judged by eye over the bow, needs hands on real phones to tune.
- **The 8 km map on a phone.** The terrain is one mesh today and will need to be drawn in chunks with less detail far away.
- **Scope.** Three vehicle classes is three games' worth of handling. The roadmap ships one vehicle per class before any class gets a second.

