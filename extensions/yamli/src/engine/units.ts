/*
 * What is written right after a number: units, currencies and counts. Every word is in a
 * set once, as a pattern in which a unit matches in two ways takes exponential time where
 * it repeats (2mx2mx2mx).
 */

/** The words of `lists`; s? is a plural. */
const wordsOf = (...lists: string[]): Set<string> =>
  new Set(
    lists
      .flatMap((list) => list.trim().split(/\s+/))
      .flatMap((word) => (word.endsWith("s?") ? [word.slice(0, -2), word.slice(0, -1)] : [word])),
  );

/** Every one of `prefixes` before every one of `units`. */
const each = (prefixes: string, units: string): string =>
  prefixes
    .split(" ")
    .flatMap((prefix) => units.split(" ").map((unit) => prefix + unit))
    .join(" ");

/** Lengths, areas, volumes and weights. */
const SIZES =
  "km cm mm m2 m3 km2 km3 cm2 cm3 mm2 mm3 dm2 dm3 kms cms mms acres? areas? cc cl dl feet foot ft ft2 gal gallons? " +
  "gms? gr grams? ha hectares? in in2 inch inches kgs? kilo kilos kilograms? lbs? lit liters? litres? ltr meters? metres? " +
  "mg mi miles? mls? nm oz pts? sqft sqkm sqm tbsp tonnes? tons? tsp yards? yd";
/** Power, data, physics and page units; ma is milliamps. */
const SCIENCE =
  "kb mb gb tb hz khz mhz ghz kbps mbps gbps amps? atm bar bits? bytes? cal cals calories cd db degrees? dpi em fps hp iu " +
  "pa kpa kcal kj kmh kmph kph kv kw kwh lm ma mah mcg mol mph mv mwh ppi ppm psi px rpm ug vh volts? watts? wh";
const TIME =
  "am apr april aug days? dec feb hours? hrs? jan jul july jun june mar march may min mins minutes? mo " +
  "months? mos? ms nov oct pm sec seconds? secs sep sept weeks? wks? years? yo yrs?";
/** Codes and names; le is the Egyptian pound, kr a krona or krone. */
const CURRENCIES =
  "aed aud bd bhd btc cad cents? chf cny dh dhs dkk dollars? dzd egp eth eur euros? gbp huf idr ils inr iqd " +
  "dinars? dirhams? jod jpy kd kr kwd lbp ld le liras? lyd myr nok nzd omr pounds? qar qr quid riyals? ron " +
  "rs rub rupees? sar sdg sek sr syp thb tl tnd try uah usd won yen yer yuan zar";
/** How many, and of what; also ordinals and the sizes of clothes. */
const COUNTS =
  "billion bn caps? crore cups? doz dozen items? kids lakhs? men mil million millions mln mn nights pages? " +
  "pcs? pct people percent persons pkts? points? pp st nd rd th tabs? thousand times trillion units? users " +
  "women xl xxl xxxl xs";
/** Arabizi counted after a number: a year, a day, a pound, an hour, a minute. */
const ARABIC = "ayam da2ay2 da2i2a de2i2a geneeh geneh gneh marra milli sa3a sa3at sana yom youm";
/** English that follows a count, as in 25odd and 33more, and what else is a word after one digit. */
const AFTER_TWO = "alf all and ish less more odd off or rad rem to tv up";

/** Symbols in the case they are written in. */
const SYMBOLS: ReadonlySet<string> = wordsOf(
  each("p n u m k M G T", "W V F H N J Hz Pa eV"),
  each("p n u m k", "A S C T"),
  each("k M G T P", "B b bit bps Hz Wh Bq"),
  each("Ki Mi Gi Ti Pi", "B b bit"),
  each("h d", "Pa L l g"),
  each("p n u m", "s m g l L M U IU Eq Osm Ci Bq"),
  each("u m c k", "Sv Gy K P St G bar lm lx cd"),
  each("m k M G", "Wh VA VAr var Ah Wp ohm t Da bp pc"),
  each("V mV kV", "dc ac pp rms DC AC"),
  "A F J N Hz Pa eV lx Bq Sv Gy Wb Ci VA VAr Ah Wp Nm kNm mNm MNm Nmm Ncm mAs MP Mpx mmHg cmHg inHg mmH2O cmH2O inH2O dB " +
    "dBm dBA dBi dBV dBc dBu dBFS BTU Btu kBtu MBtu MMBtu kBTU BHP IU IOPS FLOPS MFLOPS GFLOPS TFLOPS PFLOPS MPG " +
    "RPM PSI DPI PPI FPS MPH KPH GSM QPS TPS RPS vCPU vCPUs CPUs GPUs CPU GPU LED LEDs BR cP cSt pH MT GT kgf lbf",
);

/** Names of units, and what may come before them. */
const NAMES =
  "meters? metres? grams? grammes? liters? litres? seconds? amps? amperes? kelvins? moles molar hertz newtons? pascals? " +
  "joules? watts? coulombs? volts? farads? ohms? siemens webers? teslas? henry henries lumens? lux becquerels? grays " +
  "sieverts? bits bytes? bars calories tons? tonnes? pixels? flops electronvolts? parsecs? bels";
const PREFIXES = "pico nano micro milli centi deci deca hecto kilo mega giga tera peta exa kibi mebi gibi tebi";
const PREFIXED = wordsOf(each(PREFIXES, [...wordsOf(NAMES)].join(" ")));

/** Units and counts in spellings that no Arabizi has. */
const OTHERS =
  "candelas? celsius centigrade fahrenheit torr knots? kts fathoms? furlongs? angstroms? microns? floz quarts? qts pints? bushels? " +
  "barrels? bbls carats? karats? ft3 mi2 yd2 yd3 in3 sqmi sqyd sqin cuft radians? arcmin arcsec turns? revs dynes? ergs kips " +
  "psig lbft ftlb therms? gauss poise curies? decibels? octaves? cfm cfs gpm lpm pmol nmol umol mmol kmol kbit mbit gbit tbit " +
  "ounces? tablespoons? teaspoons? pieces? eggs? tokens? followers? downloads? mpg sccm slpm deg degs mpx picas twips rems vmin vmax dots columns? cols rows cores threads? quarters? decades? century centuries " +
  "fortnights? mths yrs ppb ppt bps pips bpm wpm tn trn hundred hundreds thousands billions trillions pairs stars rooms? beds " +
  "bedrooms? bathrooms? guests? players? slots? seats? tickets? reps sets laps steps? floors? episodes? chapters? seasons? " +
  "vols volumes? lessons? questions? adults? boxes packs? packets? bottles? cans bags sheets? slices? servings? tablets? " +
  "capsules? pills drops doses sessions? rounds goals votes? likes views files photos? videos words lines levels?";
/** More of them, which also spell words: 3bed is عبد, and 7fl حفل. */
const ALSO_WORDS =
  "y bel bar bit gray mole rad kn kt ly nmi fl qt ct cts bbl cuin cbm rev dyn erg kip ksi psia gph pica rem vw vh dot col row " +
  "core wk mth pip bil pair star bed rep set lap vol can bag pill drop dose round goal like view file video word line";

/** Letters that are units alone; not b and d, as 2b is أب and 8d قد more often than billions and days. */
const LETTERS = "c g h k l m p s t v w x";
/** What follows the number of a price, as in $5bn and $5each. */
const SCALES = "k m b t bn mn mln mil million millions billion trillion thousand each ea mm tn trn bil";
/** Codes before a price; after these one digit is enough, as they end no word. */
const CODES = "usd eur gbp egp aed kwd cad aud rs";

/** What makes even one digit before it a number, but for a few words without their vowels. */
export const UNITS: ReadonlySet<string> = new Set([
  ...wordsOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS, ARABIC, LETTERS, NAMES, OTHERS),
  ...PREFIXED,
]);
/** Units that two digits are enough for, or a decimal: these also read as words. */
export const MEASURES: ReadonlySet<string> = wordsOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS, ARABIC, AFTER_TWO);
/** Units after one digit unless a lexicon knows the word: 5kn is an amount, but 2kl is أكل. */
export const RARE_UNITS: ReadonlySet<string> = new Set(
  [...SYMBOLS, ...wordsOf(ALSO_WORDS)].map((word) => word.toLowerCase()).filter((word) => !UNITS.has(word)),
);

/** Whether `word` is a symbol in its own case, which no word is written in: MPa, kN, mmHg. */
export const isSymbol = (word: string): boolean => SYMBOLS.has(word) && word !== word.toLowerCase();

/** A pattern for one of the words, each of which it matches in one way only. */
const oneOf = (words: Iterable<string>): string => `(?:${[...new Set(words)].join("|")})`;

export const CODE_PATTERN = oneOf(wordsOf(CODES));
export const SCALE_PATTERN = oneOf(wordsOf(SCALES, CODES));
export const MEASURE_PATTERN = oneOf(MEASURES);
/** Any unit or scale, where another number or a rate around it leaves no doubt. */
export const AMOUNT_PATTERN = oneOf([
  ...[...UNITS, ...RARE_UNITS, ...wordsOf(SCALES, CODES, "b d a f j n u")].filter((word) => !PREFIXED.has(word)),
  // Written short, as the pattern is long to compile.
  oneOf(wordsOf(PREFIXES)) + oneOf(wordsOf(NAMES)),
]);
/** What a rate is counted by, as in $5/month; not Arabizi, as the yom of 20/yom is read. */
export const RATE_PATTERN = oneOf([
  ...wordsOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS),
  ..."abcdefghijklmnopqrstuvwxyz",
  ...wordsOf("s2 nights? person users? seat unit piece kwh bbl barrel share person head capita dose"),
]);
