/**
 * What a friend means when they search the map (owner, 1 Dec 2026: "has to
 * work like google maps so if i search ribeye things show up", "if i type
 * water fall actuall water falls show up", "capture my intent"). The map's
 * data, OpenStreetMap through Photon, knows places by their kind ("a
 * waterfall", "a fitness centre") and their names, not by what people type,
 * so this turns the words into the kinds of place they mean, the words those
 * places carry in their names, in English and in the trip's local languages
 * (Indonesian, Thai, Vietnamese), and the tag a place found this way gets on
 * the trip's map.
 */

/** One search, read from the friend's words. */
export interface Want {
  /** What a place found this way is called on the trip's map, and its tag when added: "Waterfall". */
  label: string;
  /** How the results list counts them: "waterfalls". */
  plural: string;
  /** The words the search asks for, one request each; the first is the friend's own. */
  ask: string[];
  /** The kinds of place to keep, as Photon's osm_tag filters ("waterway:waterfall"); empty keeps any kind. */
  kinds: string[];
  /**
   * The kinds every place of which is meant, whatever its name: a gym need
   * not say "gym". Empty when the kind is wider than the want (a restaurant
   * is not a steak place), so only the words find them.
   */
  every: string[];
  /** True when the list knows none of the words, so they are a place's own name ("Tegenungan"). */
  byName: boolean;
}

type Entry = { label: string; plural: string; means: string[]; ask: string[]; kinds: string[]; every?: string[] };

const EAT = ["amenity:restaurant", "amenity:fast_food", "amenity:cafe", "amenity:food_court", "amenity:bar", "amenity:pub"];
const DRINK = ["amenity:bar", "amenity:pub", "amenity:nightclub", "amenity:restaurant", "amenity:biergarten"];

/** Every kind of place the trip asks for, most of it food, nature, nights out, getting fit and getting by. */
const ENTRIES: Entry[] = [
  // Nature and sights
  { label: "Waterfall", plural: "waterfalls", means: ["waterfall", "falls", "cascade", "air terjun", "namtok", "น้ำตก", "thac", "thác nước"], ask: ["waterfall", "air terjun", "น้ำตก", "thác"], kinds: ["waterway:waterfall", "natural:waterfall"], every: ["waterway:waterfall", "natural:waterfall"] },
  { label: "Beach", plural: "beaches", means: ["beach", "pantai", "หาด", "bai bien", "bãi biển"], ask: ["beach", "pantai", "หาด", "bãi"], kinds: ["natural:beach", "leisure:beach_resort"], every: ["natural:beach"] },
  { label: "Viewpoint", plural: "viewpoints", means: ["viewpoint", "view", "lookout", "sunset", "sunrise", "scenic", "jungle swing", "swing"], ask: ["viewpoint", "view", "sunset", "swing"], kinds: ["tourism:viewpoint", "tourism:attraction"], every: ["tourism:viewpoint"] },
  { label: "Hike", plural: "hikes and peaks", means: ["hike", "hiking", "trek", "trekking", "trail", "volcano", "mountain", "peak", "summit", "gunung", "doi", "nui"], ask: ["mount", "gunung", "volcano", "peak"], kinds: ["natural:peak", "natural:volcano", "natural:ridge"], every: ["natural:peak", "natural:volcano"] },
  { label: "Hot spring", plural: "hot springs", means: ["hot spring", "hotspring", "onsen", "air panas", "บ่อน้ำร้อน", "suoi nuoc nong"], ask: ["hot spring", "air panas", "บ่อน้ำร้อน", "spring"], kinds: ["natural:hot_spring", "natural:spring", "leisure:spa", "tourism:attraction"], every: ["natural:hot_spring"] },
  { label: "Temple", plural: "temples", means: ["temple", "pura", "wat", "วัด", "chua", "chùa", "pagoda", "shrine"], ask: ["temple", "pura", "wat", "chùa"], kinds: ["amenity:place_of_worship", "historic:temple", "tourism:attraction"] },
  { label: "Rice terrace", plural: "rice terraces", means: ["rice terrace", "rice field", "rice paddy", "sawah", "terasering"], ask: ["rice terrace", "sawah", "rice field"], kinds: [] },
  { label: "Cave", plural: "caves", means: ["cave", "goa", "gua", "tham", "ถ้ำ", "hang"], ask: ["cave", "goa", "ถ้ำ"], kinds: ["natural:cave_entrance", "tourism:attraction"], every: ["natural:cave_entrance"] },
  { label: "Lake", plural: "lakes", means: ["lake", "danau", "lagoon"], ask: ["lake", "danau", "lagoon"], kinds: ["natural:water", "water:lake", "water:lagoon"] },
  { label: "Island", plural: "islands", means: ["island", "pulau", "koh", "เกาะ"], ask: ["island", "pulau", "koh"], kinds: ["place:island", "place:islet"], every: ["place:island", "place:islet"] },
  { label: "Park", plural: "parks and gardens", means: ["park", "garden", "botanic", "taman"], ask: ["park", "garden", "taman"], kinds: ["leisure:park", "leisure:garden", "boundary:national_park", "boundary:protected_area"], every: ["leisure:park", "boundary:national_park"] },
  { label: "Museum", plural: "museums and galleries", means: ["museum", "gallery", "art"], ask: ["museum", "gallery", "art"], kinds: ["tourism:museum", "tourism:gallery", "tourism:artwork"], every: ["tourism:museum", "tourism:gallery"] },
  { label: "Market", plural: "markets", means: ["market", "night market", "pasar", "ตลาด", "cho"], ask: ["market", "pasar", "ตลาด", "chợ"], kinds: ["amenity:marketplace", "shop:mall", "tourism:attraction"], every: ["amenity:marketplace"] },
  { label: "Mall", plural: "malls", means: ["mall", "shopping", "shopping centre", "shopping center"], ask: ["mall", "shopping"], kinds: ["shop:mall", "shop:department_store"], every: ["shop:mall", "shop:department_store"] },
  // Water and sport
  { label: "Snorkelling", plural: "dive and snorkel spots", means: ["snorkel", "snorkeling", "snorkelling", "dive", "diving", "scuba", "freedive", "freediving"], ask: ["dive", "diving", "snorkel", "scuba"], kinds: [], every: ["amenity:dive_centre", "shop:scuba_diving"] },
  { label: "Surf", plural: "surf spots and schools", means: ["surf", "surfing", "surf school", "surf lesson", "selancar"], ask: ["surf", "surfing", "selancar"], kinds: [], every: ["shop:surf"] },
  { label: "Gym", plural: "gyms", means: ["gym", "fitness", "crossfit", "workout", "weights", "bodybuilding"], ask: ["gym", "fitness", "crossfit"], kinds: ["leisure:fitness_centre", "leisure:sports_centre", "leisure:sports_hall"], every: ["leisure:fitness_centre"] },
  { label: "Yoga", plural: "yoga and pilates studios", means: ["yoga", "pilates", "barre"], ask: ["yoga", "pilates"], kinds: ["leisure:fitness_centre", "leisure:sports_centre", "leisure:sports_hall", "amenity:community_centre", "tourism:hotel", "tourism:guest_house", "tourism:hostel"] },
  { label: "Muay Thai", plural: "fight gyms", means: ["muay thai", "muaythai", "boxing", "mma", "kickboxing", "bjj", "jiu jitsu"], ask: ["muay thai", "boxing", "mma"], kinds: [] },
  { label: "Climbing", plural: "climbing walls", means: ["climbing", "bouldering", "rock climbing"], ask: ["climbing", "bouldering"], kinds: [] },
  { label: "Golf", plural: "golf courses", means: ["golf"], ask: ["golf"], kinds: ["leisure:golf_course", "leisure:miniature_golf"], every: ["leisure:golf_course"] },
  { label: "Padel", plural: "padel and tennis courts", means: ["padel", "tennis", "pickleball"], ask: ["padel", "tennis", "pickleball"], kinds: [] },
  { label: "Pool", plural: "pools and water parks", means: ["pool", "swimming pool", "water park", "waterpark", "waterbom"], ask: ["pool", "water park", "waterbom"], kinds: ["leisure:swimming_pool", "leisure:water_park", "leisure:sports_centre"] },
  // Body and mind
  { label: "Healer", plural: "healers and healing", means: ["healer", "healing", "reiki", "sound bath", "sound healing", "shaman", "balian", "energy healing", "breathwork", "cacao ceremony", "ecstatic dance", "meditation", "retreat"], ask: ["healing", "reiki", "sound healing", "meditation", "breathwork"], kinds: [], every: ["healthcare:alternative"] },
  { label: "Spa", plural: "spas and massages", means: ["spa", "massage", "thai massage", "facial", "reflexology", "body treatment"], ask: ["spa", "massage"], kinds: ["leisure:spa", "shop:massage", "shop:beauty", "amenity:spa"], every: ["leisure:spa", "shop:massage", "amenity:spa"] },
  { label: "Sauna", plural: "saunas and ice baths", means: ["sauna", "ice bath", "cold plunge", "steam room"], ask: ["sauna", "ice bath", "cold plunge"], kinds: [], every: ["leisure:sauna", "amenity:sauna"] },
  { label: "Tattoo", plural: "tattoo shops", means: ["tattoo", "tattoos"], ask: ["tattoo"], kinds: ["shop:tattoo"], every: ["shop:tattoo"] },
  { label: "Barber", plural: "barbers and hairdressers", means: ["barber", "haircut", "hair", "hairdresser", "salon"], ask: ["barber", "hair", "salon"], kinds: ["shop:hairdresser", "shop:beauty"], every: ["shop:hairdresser"] },
  { label: "Nails", plural: "nail salons", means: ["nails", "nail", "manicure", "pedicure"], ask: ["nail", "nails"], kinds: ["shop:beauty", "shop:cosmetics"] },
  // Food
  { label: "Food", plural: "steak places", means: ["steak", "ribeye", "rib eye", "wagyu", "tomahawk", "sirloin", "t bone", "tbone", "steakhouse", "steak house", "bbq", "barbecue", "barbeque", "grill", "smokehouse", "ribs", "brisket"], ask: ["steak", "grill", "bbq", "wagyu"], kinds: EAT },
  { label: "Food", plural: "sushi and Japanese places", means: ["sushi", "sashimi", "ramen", "japanese", "izakaya", "udon", "omakase"], ask: ["sushi", "ramen", "japanese"], kinds: EAT },
  { label: "Food", plural: "pizza and Italian places", means: ["pizza", "pasta", "italian", "trattoria", "pizzeria"], ask: ["pizza", "italian", "pasta"], kinds: EAT },
  { label: "Food", plural: "burger places", means: ["burger", "burgers", "smash burger", "cheeseburger"], ask: ["burger"], kinds: EAT },
  { label: "Food", plural: "Mexican places", means: ["taco", "tacos", "mexican", "burrito", "quesadilla"], ask: ["taco", "mexican", "burrito"], kinds: EAT },
  { label: "Food", plural: "Indian places", means: ["indian", "curry", "biryani", "tandoori", "naan"], ask: ["indian", "curry", "tandoori"], kinds: EAT },
  { label: "Food", plural: "seafood places", means: ["seafood", "fish", "lobster", "crab", "oyster", "oysters", "prawn", "shrimp"], ask: ["seafood", "fish", "lobster"], kinds: EAT },
  { label: "Food", plural: "vegan and healthy places", means: ["vegan", "vegetarian", "plant based", "healthy", "salad", "acai", "smoothie bowl", "smoothie", "juice", "poke"], ask: ["vegan", "healthy", "salad", "smoothie"], kinds: EAT },
  { label: "Food", plural: "brunch places", means: ["brunch", "breakfast", "eggs benedict", "pancakes", "all day breakfast"], ask: ["brunch", "breakfast", "cafe"], kinds: EAT },
  { label: "Food", plural: "coffee places", means: ["coffee", "cafe", "café", "espresso", "latte", "flat white", "kopi", "ca phe", "cà phê"], ask: ["coffee", "cafe", "kopi", "cà phê"], kinds: ["amenity:cafe", "amenity:restaurant", "shop:coffee"], every: ["amenity:cafe", "shop:coffee"] },
  { label: "Food", plural: "bakeries and sweets", means: ["bakery", "bread", "croissant", "pastry", "cake", "dessert", "gelato", "ice cream", "donut", "doughnut"], ask: ["bakery", "gelato", "dessert", "croissant"], kinds: ["shop:bakery", "shop:pastry", "shop:confectionery", "amenity:ice_cream", "amenity:cafe", "amenity:restaurant"], every: ["shop:bakery", "shop:pastry", "amenity:ice_cream"] },
  { label: "Food", plural: "Thai places", means: ["thai food", "pad thai", "som tam", "tom yum", "green curry"], ask: ["thai", "pad thai"], kinds: EAT },
  { label: "Food", plural: "Vietnamese places", means: ["vietnamese", "pho", "phở", "banh mi", "bánh mì", "bun cha", "bún chả"], ask: ["pho", "vietnamese", "banh mi"], kinds: EAT },
  { label: "Food", plural: "warungs and local food", means: ["warung", "nasi goreng", "nasi campur", "babi guling", "satay", "sate", "local food", "street food", "indonesian"], ask: ["warung", "nasi", "babi guling", "sate"], kinds: EAT },
  { label: "Food", plural: "Korean and Chinese places", means: ["korean", "korean bbq", "kbbq", "chinese", "dim sum", "dumplings", "hot pot", "hotpot"], ask: ["korean", "chinese", "dim sum"], kinds: EAT },
  { label: "Food", plural: "places to eat", means: ["food", "restaurant", "restaurants", "eat", "dinner", "lunch", "fine dining"], ask: ["restaurant", "food", "warung"], kinds: EAT, every: ["amenity:restaurant", "amenity:fast_food", "amenity:food_court"] },
  // Nights out
  { label: "Bar", plural: "bars", means: ["bar", "bars", "cocktail", "cocktails", "drinks", "speakeasy", "wine", "wine bar"], ask: ["bar", "cocktail", "wine"], kinds: DRINK, every: ["amenity:bar", "amenity:pub"] },
  { label: "Bar", plural: "rooftop bars", means: ["rooftop", "sky bar", "skybar", "rooftop bar"], ask: ["rooftop", "sky bar"], kinds: DRINK },
  { label: "Bar", plural: "beer places", means: ["beer", "brewery", "craft beer", "pub", "taproom"], ask: ["beer", "brewery", "pub"], kinds: [...DRINK, "craft:brewery"], every: ["amenity:pub", "craft:brewery"] },
  { label: "Club", plural: "clubs", means: ["club", "clubs", "nightclub", "techno", "house music", "party", "rave", "dance"], ask: ["club", "nightclub"], kinds: ["amenity:nightclub", "amenity:bar", "leisure:dance"], every: ["amenity:nightclub"] },
  { label: "Beach club", plural: "beach clubs", means: ["beach club", "beachclub", "day club", "pool party"], ask: ["beach club"], kinds: [...DRINK, "leisure:beach_resort"] },
  // Getting by
  { label: "ATM", plural: "ATMs and banks", means: ["atm", "cash", "bank", "money"], ask: ["atm", "bank"], kinds: ["amenity:atm", "amenity:bank"], every: ["amenity:atm", "amenity:bank"] },
  { label: "Money exchange", plural: "money changers", means: ["money exchange", "exchange", "money changer", "currency"], ask: ["money changer", "exchange"], kinds: ["amenity:bureau_de_change", "amenity:bank"], every: ["amenity:bureau_de_change"] },
  { label: "Pharmacy", plural: "pharmacies", means: ["pharmacy", "chemist", "apotek", "drugstore", "medicine"], ask: ["pharmacy", "apotek", "guardian"], kinds: ["amenity:pharmacy", "shop:chemist", "healthcare:pharmacy"], every: ["amenity:pharmacy", "shop:chemist"] },
  { label: "Clinic", plural: "clinics and hospitals", means: ["hospital", "clinic", "doctor", "er", "emergency", "medical", "bimc", "siloam"], ask: ["hospital", "clinic", "doctor"], kinds: ["amenity:hospital", "amenity:clinic", "amenity:doctors", "healthcare:clinic", "healthcare:hospital"], every: ["amenity:hospital", "amenity:clinic", "amenity:doctors"] },
  { label: "Dentist", plural: "dentists", means: ["dentist", "dental"], ask: ["dentist", "dental"], kinds: ["amenity:dentist", "healthcare:dentist"], every: ["amenity:dentist"] },
  { label: "Supermarket", plural: "shops for groceries", means: ["supermarket", "grocery", "groceries", "convenience", "7 eleven", "7eleven", "seven eleven", "minimart", "circle k", "indomaret", "alfamart", "family mart", "familymart"], ask: ["supermarket", "mart", "7-eleven", "minimarket"], kinds: ["shop:supermarket", "shop:convenience", "shop:greengrocer"], every: ["shop:supermarket", "shop:convenience"] },
  { label: "Laundry", plural: "laundries", means: ["laundry", "laundromat", "washing", "dry cleaning"], ask: ["laundry"], kinds: ["shop:laundry", "shop:dry_cleaning"], every: ["shop:laundry", "shop:dry_cleaning"] },
  { label: "Scooter rental", plural: "scooter and bike rentals", means: ["scooter", "scooter rental", "motorbike", "motorbike rental", "moped", "bike rental", "bicycle", "rent a bike"], ask: ["scooter rental", "motorbike rental", "bike rental", "rental"], kinds: ["amenity:motorcycle_rental", "shop:motorcycle", "shop:motorcycle_rental", "amenity:bicycle_rental", "amenity:car_rental"], every: ["amenity:motorcycle_rental", "shop:motorcycle_rental", "amenity:bicycle_rental"] },
  { label: "Coworking", plural: "coworking spaces", means: ["coworking", "co working", "cowork", "work space", "workspace", "wifi", "laptop"], ask: ["coworking", "cowork"], kinds: [], every: ["amenity:coworking_space", "office:coworking"] },
  { label: "SIM card", plural: "phone and SIM shops", means: ["sim", "sim card", "esim", "phone shop", "data"], ask: ["sim", "phone", "telkomsel"], kinds: ["shop:mobile_phone", "shop:telecommunication", "shop:electronics"], every: ["shop:mobile_phone", "shop:telecommunication"] },
  { label: "Ferry", plural: "ferries and harbours", means: ["ferry", "boat", "harbour", "harbor", "pier", "fast boat", "speedboat", "pelabuhan", "ท่าเรือ"], ask: ["ferry", "harbour", "pier", "pelabuhan", "ท่าเรือ"], kinds: ["amenity:ferry_terminal", "landuse:harbour", "man_made:pier", "leisure:marina"], every: ["amenity:ferry_terminal"] },
  { label: "Fuel", plural: "petrol stations", means: ["petrol", "petrol station", "gas station", "fuel", "gas", "pertamina", "pertamini", "bensin"], ask: ["pertamina", "petrol", "fuel", "gas station"], kinds: ["amenity:fuel"], every: ["amenity:fuel"] },
  { label: "Parking", plural: "car and scooter parks", means: ["parking", "car park", "parkir"], ask: ["parking", "parkir"], kinds: ["amenity:parking", "amenity:motorcycle_parking"], every: ["amenity:parking", "amenity:motorcycle_parking"] },
  { label: "Airport", plural: "airports", means: ["airport", "flight", "flights"], ask: ["airport"], kinds: ["aeroway:aerodrome", "aeroway:terminal"], every: ["aeroway:aerodrome"] },
  { label: "Bus", plural: "bus and train stations", means: ["bus", "bus station", "train", "train station", "station", "metro", "bts", "mrt"], ask: ["bus station", "station", "bus"], kinds: ["amenity:bus_station", "railway:station", "public_transport:station", "highway:bus_stop"], every: ["amenity:bus_station", "railway:station"] },
  { label: "Hotel", plural: "places to stay", means: ["hotel", "hostel", "villa", "resort", "guesthouse", "guest house", "airbnb", "homestay"], ask: ["hotel", "hostel", "villa", "resort"], kinds: ["tourism:hotel", "tourism:hostel", "tourism:guest_house", "tourism:apartment", "tourism:motel", "tourism:chalet"], every: ["tourism:hotel", "tourism:hostel", "tourism:guest_house"] },
  { label: "Cannabis", plural: "cannabis shops", means: ["cannabis", "weed", "dispensary", "ganja"], ask: ["cannabis", "weed", "dispensary"], kinds: ["shop:cannabis", "shop:herbalist"], every: ["shop:cannabis"] },
];

/** Letters and digits only, small, without accents (so "Thác" is "thac"), in any script. */
function compact(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, (mark) => (/[฀-๿]/.test(mark) ? mark : ""))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}฀-๿]+/gu, "");
}

/** Thai letters: Thai runs its words together, so a word of the list may sit inside the search. */
const THAI = /[\u0E00-\u0E7F]/;

/** Every run of neighbouring words, joined and compacted: "tegenungan water fall" → "tegenungan", "tegenunganwater", …, "fall". */
function joinedRuns(words: string): string[] {
  const each = words.split(" ").map(compact).filter(Boolean);
  return each.flatMap((_, from) => each.slice(from).map((__, size) => each.slice(from, from + size + 1).join("")));
}

/** The words of the search a friend typed, with the characters a search address cannot carry taken out. */
function cleaned(text: string): string {
  return text.replace(/[^\p{L}\p{N}\p{M}' .&-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

/**
 * Reads what a friend means from what they typed into the map's search.
 *
 * Inputs: text — the search's words, in any case, with or without spaces.
 * Output: the Want: its label and count word, the words to ask for (the
 * friend's own first unless the entry has them in another spelling, then
 * the entry's), the kinds of place to keep, and the kinds whose every place
 * is meant. A search sends at most five requests: four words and the whole
 * kinds, or five words. A word the list does not know is searched as typed,
 * among every kind of place, by name (byName). Empty words give null.
 * Examples (each is a test in lookFor.test.ts):
 *   "water fall"   → { label: "Waterfall", plural: "waterfalls", ask: ["waterfall", "air terjun", "น้ำตก", "thác"], kinds and every: ["waterway:waterfall", "natural:waterfall"] }
 *   "Ribeye"       → label "Food", plural "steak places", ask ["Ribeye", "steak", "grill", "bbq", "wagyu"], among restaurants and bars, every: none (not every restaurant serves steak)
 *   "healers"      → label "Healer", ask ["healers", "healing", "reiki", …], any kind
 *   "Tegenungan"   → { label: "Tegenungan", plural: "places", ask: ["Tegenungan"], kinds: [], every: [], byName: true }
 *   "travel agent" → by name: "rave" inside "travel" is no club
 */
export function readWant(text: string): Want | null {
  const words = cleaned(text);
  const typed = compact(words);
  if (!typed) return null;
  // The entry whose word fits best: the whole search or its singular first, then the longest of the entry's words found
  // among the friend's words. A word inside another counts only at its start ("coffeeshop" is coffee, "parking" is not a
  // park, "travel" holds no rave), except in Thai, which runs its words together.
  const runs = joinedRuns(words);
  let best: { entry: Entry; size: number } | null = null;
  for (const entry of ENTRIES) {
    for (const mean of entry.means) {
      const word = compact(mean);
      const whole = typed === word || typed === `${word}s` || typed === `${word}es` || `${typed}s` === word;
      const part = THAI.test(mean) ? typed.includes(word) : runs.some((run) => run === word || (word.length >= 4 && run.startsWith(word)));
      const size = whole ? 1000 + word.length : part ? word.length : 0;
      if (size > (best?.size ?? 0)) best = { entry, size };
    }
  }
  if (!best) return { label: words, plural: "places", ask: [words], kinds: [], every: [], byName: true };
  const { entry } = best;
  // The friend's own words first, unless they are one of the entry's words written another way ("water fall").
  // At most five requests a search: the kinds' own request takes one.
  const every = entry.every ?? [];
  const ask = (entry.ask.some((word) => compact(word) === typed) ? entry.ask : [words, ...entry.ask]).slice(0, every.length > 0 ? 4 : 5);
  return { label: entry.label, plural: entry.plural, ask, kinds: entry.kinds, every, byName: false };
}
