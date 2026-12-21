/**
 * The people at the end of every leg. Each place has someone who signs for
 * what you bring, and says a word when they do: what the load means to them,
 * how the place is getting on, what they thought of your arrival. What they
 * say comes from what happened, never at random: a work finished, a place
 * brought back to work, a hard arrival or a gentle one, a place still short,
 * or one of their ordinary lines, taken in turn.
 */
import type { PlaceId } from '../world/worldData';
import type { Vehicle } from './jobs';
import type { Grade } from './ledger';
import { SHORT } from './stock';
import type { WorkId } from './works';

export interface Person {
  name: string;
  /** What they are, after their name on the receipt: "Signed for by Owen Pryce, quarry foreman". */
  role: string;
  /** Their ordinary lines, said in turn. */
  usual: readonly string[];
  /** When the place is still short after the load. */
  short?: string;
  /** When the load brought the place back to work. */
  back?: string;
  /** When the load finished the work there. */
  built?: string;
}

export const PEOPLE: Record<PlaceId, Person> = {
  airfield: {
    name: 'Edie Marsh',
    role: 'at the desk',
    usual: ['Signed, stamped and on the shelf. Kettle’s on if you want it.', 'Another one in. The board’s filling up again.', 'Mind the windsock, it’s been swinging all morning.', 'That’s the post sorted. Off you go.'],
  },
  quarry: {
    name: 'Owen Pryce',
    role: 'quarry foreman',
    usual: ['Good. The crusher’s been eating steel all week.', 'Set it by the shed, we’ll have it in by noon.', 'That keeps the drills turning another week.', 'The lads will be glad of that. Stone doesn’t cut itself.'],
    short: 'Half the face is idle for want of fuel. Bring another soon.',
    back: 'Hear that? The crusher’s running again.',
  },
  sands: {
    name: 'Ruth Gale',
    role: 'at the fish camp',
    usual: ['Leave it above the wrack line, the river’s up.', 'The nets go out tonight, thanks to you.', 'Mind the gulls. They’ll have anything not tied down.', 'Ice before the tide turns. You’ve done us proud.'],
    short: 'Fish don’t wait. We’ll need more before the end of the week.',
    back: 'The boats are going out again. First time in days.',
    built: 'She’s a beauty. We launch her on the morning tide.',
  },
  sawmill: {
    name: 'Sam Ellery',
    role: 'sawyer',
    usual: ['Fresh blades. The big saw sings with those.', 'Under the lean-to with it, it’ll rain by dark.', 'Pies. Nobody touch them till the saw stops.', 'There’s sawdust in everything up here. Sign where you can.'],
    short: 'We’re cutting slow. Another load would see us right.',
    back: 'The saw’s turning again. You can hear it from the road.',
  },
  kell: {
    name: 'Nils Bergen',
    role: 'hut warden',
    usual: ['Nobody else lands up here. Nobody else would.', 'Food for the hut. The walkers will eat well tonight.', 'Watch the drop on the way out. It comes sooner than you think.', 'Cloud’s coming down. Don’t stay for tea.'],
    short: 'We’re on short rations. Come back soon.',
    back: 'The lamps are lit at the hut again.',
  },
  village: {
    name: 'Agnes Moss',
    role: 'schoolmistress',
    usual: ['The children watched you come in. They’ll talk of nothing else.', 'That sees the roofs right before winter.', 'Leave it by the green. Somebody will fetch it.', 'The whole street came out for that load.'],
    short: 'Half the village is waiting on materials. Bring more.',
    back: 'The builders are back at work. Thank you.',
    built: 'A school with a roof and a stove. They start on Monday.',
  },
  mine: {
    name: 'Jack Hollin',
    role: 'pit deputy',
    usual: ['Props in, men down. That’s the way of it.', 'Diesel for the winding engine. Good.', 'Stand clear of the headframe while we unload.', 'Every prop you bring is a shift underground.'],
    short: 'We’re working a shift short. More, if you can.',
    back: 'The cage is running. We’re back underground.',
    built: 'The new level’s open. Ten years of coal down there.',
  },
  inn: {
    name: 'Peg Barrow',
    role: 'landlady',
    usual: ['The cellar’s full again. First one’s on the house.', 'By the back door with it, and mind the step.', 'Trout for the fishermen, pies for everybody else.', 'Busy night ahead. You’ve saved my bacon.'],
    short: 'I’m watering the cider to make it last. Don’t tell anyone.',
    back: 'The fire is lit and the bar’s open again.',
  },
  lowmoor: {
    name: 'Will Lowther',
    role: 'farmer',
    usual: ['Leave it by the gate. Shut it after you.', 'That sees the top field right.', 'The dog likes you. That’s rare.', 'Fence is half up already. The rest by Friday.'],
    short: 'The ground’s waiting on seed. Every day counts.',
    back: 'We’re back in the fields. About time.',
  },
  birk: {
    name: 'Callum Rae',
    role: 'camp boss',
    usual: ['Mail. Half the camp will be reading by lantern tonight.', 'Stores for the week. The cook will be civil for once.', 'Tie off on the stage, the beck’s lively.', 'Good timber country, this. Shame about the midges.'],
    short: 'We’re eating porridge three times a day. More stores, please.',
    back: 'The saws are going again up the valley.',
  },
  forcefoot: {
    name: 'Ivo Penhale',
    role: 'boatbuilder',
    usual: ['Good larch. I’ll have planks off that by the end of the week.', 'Bring her in gentle, the pool’s deep and cold.', 'Oak like this is getting hard to find.', 'Every boat on this river started in this shed.'],
    short: 'The slip’s empty. I can’t build without timber.',
    back: 'Shavings on the floor again. That’s how it should be.',
    built: 'The keel’s down. A boat starts with that, and so does a yard.',
  },
  ashby: {
    name: 'Harriet Shaw',
    role: 'market clerk',
    usual: ['Weighed, signed and in the book. Market’s Thursday.', 'Tea chests. The whole town will be grateful.', 'Mind the stalls on your way out.', 'Coal for the market hall. It’s been cold in there.'],
    short: 'Half the stalls are bare. Bring more if you’re coming back.',
    back: 'The market’s open again. Thursday as usual.',
  },
  tarn: {
    name: 'Gwen Ellis',
    role: 'dam keeper',
    usual: ['The sluices thank you. So do I.', 'Steady with that gear, it’s older than both of us.', 'The water’s high behind the dam. Good for the valley.', 'Cheese and eggs. We eat well up here.'],
    short: 'We’re patching with wire. Spares, when you can.',
    back: 'The sluices are working. The valley will have water.',
  },
  corrie: {
    name: 'Hob Dent',
    role: 'shepherd',
    usual: ['Hay. The ewes will see the winter through.', 'Not many make this strip. You did.', 'Stay for a brew? No? Fair enough, the weather’s turning.', 'Letters from the Dale. First post in a month.'],
    short: 'The flock’s on thin rations. More hay before the snow.',
    back: 'Smoke from the bothy chimney again.',
  },
  redwater: {
    name: 'Frank Alder',
    role: 'furnace manager',
    usual: ['Coke for the furnace. She’s hungry today.', 'Unload by the charging floor. Mind the heat.', 'Every sack of this is copper for the ship.', 'The town runs on that fire. Thank you for keeping it in.'],
    short: 'We’re banking the fire to make it last. Bring more.',
    back: 'The furnace is lit. Redwater’s working again.',
    built: 'Full blast. You can see the glow from the coast.',
  },
  mesa: {
    name: 'Iris Vane',
    role: 'surveyor',
    usual: ['Post at last. We had started talking to the rocks.', 'Careful with that case. It’s the theodolite.', 'Nobody comes up the mesa unless they mean it.', 'Every load here puts another line on the map.'],
    short: 'We can’t survey without supplies. Soon, please.',
    back: 'The instruments are out again. The map’s growing.',
  },
  port: {
    name: 'Lew Kerrow',
    role: 'harbourmaster',
    usual: ['Into the shed with it. She sails when she’s full.', 'Mind the crane on your way in.', 'The mate’s been asking after that.', 'Good. The tide’s right for loading this afternoon.'],
    short: 'The hold is half empty. She can’t sail like that.',
    back: 'The cranes are swinging again. The quay’s alive.',
    built: 'She’s full and away on the tide. The next one’s due at dawn.',
  },
  skerry: {
    name: 'Annie Cole',
    role: 'lighthouse keeper',
    usual: ['Oil for the lamp. Ships will see us tonight.', 'Mind the rocks off the end. They don’t move.', 'Tea. You don’t know what that means out here.', 'The gulls and I thank you.'],
    short: 'I’m trimming the wick to make the oil last. More, soon.',
    back: 'The light’s lit. Every ship off the coast can see it.',
  },
};

/** How you arrived, in anybody’s words: the hard arrival, and the one nobody felt. */
const ROUGH: Record<Vehicle, string> = {
  heron: 'That landing woke the whole place.',
  truck: "You came in hot. The yard’s still shaking.",
  scow: 'You hit that beach like you meant it.',
};
const GENTLE: Record<Vehicle, string> = {
  heron: "Didn’t even hear you land.",
  truck: 'Stopped on the mark. Tidy.',
  scow: 'Gentle as you like.',
};

/** What happened on a delivery that someone would remark on. */
export interface Occasion {
  place: PlaceId;
  vehicle: Vehicle;
  grade: Grade | null;
  delivered: number;
  restored?: boolean;
  /** Days of what it needs the place has now (absent: the load was nothing it needs). */
  days?: number;
  /** Works finished here with this load. */
  built?: readonly WorkId[];
  /** Loads delivered by the outfit so far, to take the ordinary lines in turn. */
  count: number;
}

/**
 * What the person who signs says, and who they are. Null when nothing was
 * handed over (nobody signs for nothing).
 */
export function saying(o: Occasion): { line: string; by: string } | null {
  if (!o.delivered) return null;
  const p = PEOPLE[o.place];
  const by = `${p.name}, ${p.role}`;
  const said = (line: string): { line: string; by: string } => ({ line, by });
  if (o.built?.length && p.built) return said(p.built);
  if (o.restored && p.back) return said(p.back);
  if (o.grade === 'hard') return said(ROUGH[o.vehicle]);
  if (o.days !== undefined && o.days < SHORT && p.short) return said(p.short);
  // a greaser is remarked on every other time: it is a pleasure, not a routine
  if (o.grade === 'greaser' && o.count % 2 === 0) return said(GENTLE[o.vehicle]);
  return said(p.usual[o.count % p.usual.length]);
}
