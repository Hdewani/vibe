import type { Gender, IntentDomain, OutfitSlot, StylePreference, WeatherProfile } from '../types';

// ---------------------------------------------------------------------------
// Vocabularies used by the deterministic intent parser and the ranking engine.
// Keeping these in one place means scoring and parsing agree on terminology.
// ---------------------------------------------------------------------------

export const COLORS = [
  'black','white','ivory','cream','beige','tan','brown','camel','khaki','olive','green',
  'emerald','sage','mint','blue','navy','denim','sky','teal','turquoise','purple','lavender',
  'lilac','pink','blush','fuchsia','magenta','red','maroon','burgundy','rust','orange','peach',
  'coral','yellow','mustard','gold','silver','grey','gray','charcoal','multicolor','pastel',
  'neutral','nude',
];

export const STYLES: StylePreference[] = [
  'minimal','trendy','classic','bold','streetwear','elegant','sporty',
];

export const STYLE_SYNONYMS: Record<StylePreference, string[]> = {
  minimal: ['minimal','minimalist','clean','understated','simple','basic','neutral','muted','solid','plain'],
  trendy: ['trendy','trending','fashionable','stylish','chic','instagram','viral','statement','y2k','korean'],
  classic: ['classic','timeless','traditional','formal','tailored','heritage','preppy','structured'],
  bold: ['bold','bright','vibrant','loud','colourful','colorful','print','printed','graphic','neon'],
  streetwear: ['streetwear','street','oversized','baggy','urban','skate','hoodie','cargo','relaxed'],
  elegant: ['elegant','sophisticated','refined','luxe','premium','graceful','dressy','flowy','satin'],
  sporty: ['sporty','athletic','activewear','gym','workout','training','running','performance','athleisure'],
};

export const OCCASIONS: Record<string, string[]> = {
  travel: ['travel','trip','vacation','holiday','tour','backpacking','itinerary','sightseeing'],
  wedding: ['wedding','shaadi','sangeet','mehendi','haldi','reception','bridal','baraat','guest'],
  festive: ['diwali','deepavali','navratri','durga puja','eid','christmas','holi','onam','pongal','festive','festival','raksha bandhan','rakhi','karwa chauth'],
  work: ['office','work','workwear','corporate','interview','meeting','business','professional','job'],
  party: ['party','night out','club','clubbing','cocktail','new year','nye','birthday party'],
  casual: ['casual','everyday','daily','weekend','brunch','college','hangout','chill'],
  gym: ['gym','workout','fitness','training','yoga','pilates','running','marathon','sports'],
  date: ['date','date night','anniversary','dinner date','romantic'],
  gifting: ['gift','gifting','present','birthday','anniversary gift','surprise'],
  beach: ['beach','pool','resort','goa','island','swim','vacation beach'],
};

export const GENDER_TERMS: Record<Gender, string[]> = {
  women: ['woman','women','female','girl','girls','ladies','lady','wife','girlfriend','sister','mom','mother','her','she','womens',"women's",'bride'],
  men: ['man','men','male','boy','boys','gentleman','husband','boyfriend','brother','dad','father','him','his','mens',"men's",'groom'],
  kids: ['kid','kids','child','children','toddler','baby','infant','son','daughter'],
  unisex: ['unisex','anyone','everyone'],
};

/** Category keyword → canonical slot. Ordered most-specific first at use site. */
export const SLOT_KEYWORDS: Record<OutfitSlot, string[]> = {
  outerwear: ['jacket','coat','puffer','parka','windcheater','windbreaker','overcoat','trench','blazer','shrug','cardigan','poncho','gilet','bomber'],
  top: ['top','tshirt','t-shirt','tee','shirt','blouse','sweater','sweatshirt','hoodie','pullover','jumper','kurta','kurti','crop','tank','thermal','turtleneck','camisole','knit'],
  bottom: ['jeans','trousers','pants','chinos','joggers','leggings','skirt','shorts','palazzo','culottes','track pants','cargos','dungarees','salwar','sharara'],
  dress: ['dress','gown','jumpsuit','saree','sari','lehenga','anarkali','maxi','midi','bodycon','co-ord','coord'],
  footwear: ['shoes','sneakers','boots','heels','flats','sandals','loafers','mules','trainers','running shoes','chappal','juttis','wedges'],
  accessory: ['scarf','stole','belt','watch','sunglasses','cap','hat','beanie','gloves','jewellery','jewelry','earrings','necklace','socks','muffler','tie'],
  innerwear: ['innerwear','thermals','base layer','bra','briefs','vest','shapewear'],
  bag: ['bag','backpack','handbag','tote','sling','duffel','luggage','suitcase','trolley','wallet','clutch'],
  beauty: ['skincare','serum','moisturiser','moisturizer','sunscreen','spf','cleanser','face wash','toner','lipstick','foundation','kajal','mascara','shampoo','conditioner','hair oil','perfume','fragrance','makeup','routine','acne','retinol','vitamin c','niacinamide'],
  gadget: ['headphones','earbuds','smartwatch','speaker','soundbar','powerbank','charger','tws','neckband','fitness band','camera','keyboard'],
  other: [],
};

export const DOMAIN_HINTS: Record<IntentDomain, string[]> = {
  beauty: [...SLOT_KEYWORDS.beauty, 'skin','hair','beauty','cosmetics','grooming','oily','dry skin','pigmentation'],
  footwear: SLOT_KEYWORDS.footwear,
  electronics: [...SLOT_KEYWORDS.gadget, 'gadget','tech','electronics','audio'],
  accessories: [...SLOT_KEYWORDS.accessory, ...SLOT_KEYWORDS.bag],
  gifting: OCCASIONS.gifting,
  home: ['home','decor','kitchen','bedsheet','cushion','candle','furniture','organiser','organizer'],
  fashion: [
    ...SLOT_KEYWORDS.top, ...SLOT_KEYWORDS.bottom, ...SLOT_KEYWORDS.dress,
    ...SLOT_KEYWORDS.outerwear, 'outfit','outfits','wardrobe','clothing','clothes','look','looks','ootd','edit',
  ],
  general: [],
};

// --- Climate ---------------------------------------------------------------

export const MONTHS = [
  'january','february','march','april','may','june','july','august',
  'september','october','november','december',
];

export const MONTH_ALIASES: Record<string, string> = {
  jan: 'january', feb: 'february', mar: 'march', apr: 'april', jun: 'june',
  jul: 'july', aug: 'august', sep: 'september', sept: 'september', oct: 'october',
  nov: 'november', dec: 'december',
};

type ClimateEntry = {
  match: string[];
  /** month index (0-11) → profile */
  profile: (monthIdx: number[]) => WeatherProfile;
};

const coolTemperate = (m: number[]): WeatherProfile => {
  const winter = m.some((x) => [11, 0, 1].includes(x));
  const autumnSpring = m.some((x) => [2, 3, 8, 9, 10].includes(x));
  const summer = m.some((x) => [4, 5, 6, 7].includes(x));
  if (winter) {
    return { cold: true, snowPossible: true, layeringRequired: true, rainPossible: true, tempRangeC: [-3, 6], note: 'Cold winter conditions — heavy layering and insulation needed.' };
  }
  if (autumnSpring) {
    return { cool: true, cold: true, rainPossible: true, layeringRequired: true, tempRangeC: [7, 18], note: 'Cool days with sharp evening drops and a real chance of rain — layering matters more than one heavy coat.' };
  }
  if (summer) {
    return { cool: true, rainPossible: true, layeringRequired: true, tempRangeC: [14, 26], note: 'Mild days, cool mornings and evenings, especially at altitude.' };
  }
  return { cool: true, layeringRequired: true };
};

const tropical = (m: number[]): WeatherProfile => {
  const monsoon = m.some((x) => [5, 6, 7, 8].includes(x));
  return {
    hot: true,
    humid: true,
    rainPossible: monsoon,
    layeringRequired: false,
    tempRangeC: monsoon ? [24, 32] : [22, 36],
    note: monsoon ? 'Hot and humid with monsoon rain — quick-dry, breathable fabrics.' : 'Hot and humid — light, breathable fabrics.',
  };
};

const desertContinental = (m: number[]): WeatherProfile => {
  const winter = m.some((x) => [10, 11, 0, 1].includes(x));
  if (winter) return { cold: true, layeringRequired: true, tempRangeC: [6, 20], note: 'Cold mornings and evenings, mild afternoons — layer up.' };
  return { hot: true, layeringRequired: false, tempRangeC: [25, 40], note: 'Hot and dry — loose, breathable, sun-protective clothing.' };
};

export const CLIMATE_TABLE: ClimateEntry[] = [
  { match: ['switzerland','swiss','zurich','geneva','interlaken','lucerne','zermatt','jungfrau','alps','austria','vienna','germany','munich','berlin','prague','czech','netherlands','amsterdam','belgium','paris','france','london','uk','england','scotland','edinburgh','ireland','dublin','norway','sweden','stockholm','denmark','copenhagen','finland','iceland','poland','budapest','hungary','canada','toronto','vancouver','new york','boston','chicago','seattle','japan','tokyo','kyoto','korea','seoul','nepal','kathmandu','ladakh','leh','manali','shimla','kashmir','srinagar','gulmarg','spiti','sikkim','gangtok','darjeeling','mussoorie','nainital','ooty','munnar','kodaikanal'], profile: coolTemperate },
  { match: ['goa','kerala','maldives','bali','thailand','bangkok','phuket','singapore','malaysia','vietnam','sri lanka','andaman','mumbai','chennai','kolkata','pondicherry','hawaii','philippines','indonesia','cambodia','pattaya'], profile: tropical },
  { match: ['dubai','abu dhabi','uae','qatar','doha','rajasthan','jaipur','jodhpur','udaipur','jaisalmer','egypt','cairo','saudi','oman','muscat','delhi','ncr','gurgaon','noida','ahmedabad','las vegas','arizona'], profile: desertContinental },
  { match: ['italy','rome','venice','florence','spain','barcelona','madrid','greece','athens','santorini','portugal','lisbon','turkey','istanbul','croatia'], profile: (m) => {
      const summer = m.some((x) => [5, 6, 7, 8].includes(x));
      return summer
        ? { hot: true, layeringRequired: false, tempRangeC: [22, 33], note: 'Warm Mediterranean summer — light fabrics and sun cover.' }
        : { cool: true, rainPossible: true, layeringRequired: true, tempRangeC: [10, 20], note: 'Mild Mediterranean shoulder season — a light layer is usually enough.' };
    } },
  { match: ['australia','sydney','melbourne','new zealand','auckland','argentina','chile','south africa','cape town'], profile: (m) => {
      // Southern hemisphere: invert the season.
      const inverted = m.map((x) => (x + 6) % 12);
      return coolTemperate(inverted);
    } },
];

export const SEASON_BY_MONTH_NORTH: Record<number, string> = {
  0: 'Winter', 1: 'Winter', 2: 'Spring', 3: 'Spring', 4: 'Summer', 5: 'Summer',
  6: 'Monsoon', 7: 'Monsoon', 8: 'Autumn', 9: 'Autumn', 10: 'Late autumn', 11: 'Winter',
};

/** Garment warmth on a 0..1 scale — used for weather fit scoring. */
export const WARMTH_LEXICON: { terms: string[]; warmth: number }[] = [
  { terms: ['puffer','down','parka','overcoat','woollen coat','fleece jacket','thermal','heattech','quilted','sherpa','teddy'], warmth: 1 },
  { terms: ['sweater','pullover','jumper','cardigan','sweatshirt','hoodie','knit','wool','turtleneck','fleece'], warmth: 0.85 },
  { terms: ['jacket','blazer','windcheater','windbreaker','bomber','shacket','denim jacket','trench'], warmth: 0.7 },
  { terms: ['full sleeve','long sleeve','trousers','jeans','chinos','corduroy','cargo','joggers'], warmth: 0.5 },
  { terms: ['scarf','stole','muffler','gloves','beanie','socks','boots'], warmth: 0.75 },
  { terms: ['shirt','tee','t-shirt','top','kurta','polo'], warmth: 0.35 },
  { terms: ['linen','cotton','shorts','sleeveless','tank','crop','camisole','mesh','sheer','swim','dress'], warmth: 0.15 },
];

/** Fabric/feature terms that suit hot & humid weather. */
export const BREATHABLE_TERMS = ['linen','cotton','rayon','viscose','breathable','quick dry','dri-fit','mesh','lightweight','sleeveless','shorts'];

export const WATER_RESISTANT_TERMS = ['water resistant','waterproof','rain','windcheater','windbreaker','shell','quick dry','nylon','polyester'];

// --- Budget / size ---------------------------------------------------------

export const SIZE_TOKENS = ['xxs','xs','s','m','l','xl','xxl','xxxl','2xl','3xl','free size','one size'];

export const CURRENCY_SYMBOLS: Record<string, string> = {
  '₹': 'INR', 'rs': 'INR', 'rs.': 'INR', 'inr': 'INR', 'rupees': 'INR',
  '$': 'USD', 'usd': 'USD', '£': 'GBP', '€': 'EUR',
};
