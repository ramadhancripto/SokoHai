/* ============================================================================
 * 137-taxonomy-automatch.js — [TAXONOMY AUTO-MATCH 2026-12-07]
 * ----------------------------------------------------------------------------
 * Bilingual (SW + EN) live auto-match engine & inline lower-level Quick-Specs
 * panel across ALL SokoHai posting & request forms:
 *   1) Product Create (#sellerForm):
 *      - Visible #prodTaxonomyTypeSelect synced with hidden ID/label fields
 *      - Live typing auto-match on #prodName & upgraded #prodTaxonomySearch
 *      - Smart title spec extractor (brand, weight/volume+unit, storage, RAM,
 *        wattage, dosage, size, year, condition)
 *      - Inline #skhQuickSpecsPanel (units, option selectors, attributes,
 *        highlight features) synced directly into window.skhProductBuilder
 *   2) Product Edit (#editModal): non-intrusive auto-match suggestion pill
 *   3) Service Create/Edit (#serviceForm): live auto-match across all 36
 *      service categories & 240+ subcategories with quick-pick filter chips
 *   4) Service Request (#serviceRequestModal): dynamic full service category +
 *      subcategory selects + live auto-match on #svcReqTitle
 *   5) Driver / Vehicle Registry (#deliveryForm): live auto-match on #delTitle
 *   6) Transport Request (#rideRequestModal): live auto-match across all 8
 *      transport scopes on #rideAutoMatchInput and #cargoName
 *
 * Strictly display-localized to the single active language (SW or EN).
 * Never imports full taxonomy projection statically (lazy-loads on demand).
 * ========================================================================== */
import { skh } from './00-bootstrap.js';
import {
  getSellerCategoryOptions,
  getSellerSubcategories,
  getProductTypeOptions,
  getProductSuggestions,
  ensureTaxonomyDefinitions,
  taxonomyDefinitionsLoaded
} from '../../shared/product-taxonomy-bridge.mjs';

(function () {
  'use strict';
  if (window.__skhTaxonomyAutoMatch) return;
  window.__skhTaxonomyAutoMatch = true;

  const $ = id => document.getElementById(id);
  const lang = () => {
    try { return (window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en') ? 'en' : 'sw'; }
    catch { return 'sw'; }
  };
  const L = (sw, en) => (lang() === 'en' ? en : sw);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const norm = v => String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const taxL = (canonical, lg) => {
    try {
      if (window.skhTaxLabel) return window.skhTaxLabel(canonical, lg || lang()) || canonical;
    } catch {}
    return canonical;
  };
  const i18nBoth = canonical => {
    const sw = taxL(canonical, 'sw');
    const en = taxL(canonical, 'en');
    return canonical + (sw !== canonical ? ' ' + sw : '') + (en !== canonical ? ' ' + en : '');
  };

  /* ---------- Curated Tanzania / East Africa + Global keyword & brand aliases ---------- */
  const PRODUCT_RULES = [
    // CAT-12 Phones & Comms
    { rx: /\b(iphone|samsung galaxy|tecno|infinix|redmi|xiaomi|oppo|vivo|realme|oneplus|pixel|huawei|itel|camon|spark|hot \d|note \d|smartphone|simu janja)\b/i, cat: 'CAT-12', leaf: 'Smartphones', typeHint: 'Smartphone' },
    { rx: /\b(ipad|galaxy tab|tablet|kindle|e-?reader)\b/i, cat: 'CAT-12', leaf: 'Tablets & Mobile Computing' },
    { rx: /\b(kitochi|nokia 105|nokia 106|feature phone|simu ya batani|keypad phone)\b/i, cat: 'CAT-12', leaf: 'Simu za Kawaida / Feature Phones' },
    { rx: /\b(airpods|earbuds|earphones|headphones|bluetooth speaker|neckband|headset|spika ya bluetooth)\b/i, cat: 'CAT-12', leaf: 'Headphones, Earbuds & Bluetooth Audio' },
    { rx: /\b(power\s?bank|pawa benki|fast charger|type-?c cable|lightning cable|chaja ya simu|usb-?c)\b/i, cat: 'CAT-12', leaf: 'Power Banks & Charging Cables' },
    { rx: /\b(tempered glass|screen protector|phone case|kava la simu|kioo cha simu)\b/i, cat: 'CAT-12', leaf: 'Screen Protectors & Phone Cases' },
    { rx: /\b(apple watch|smart\s?watch|galaxy watch|fitness band|mi band)\b/i, cat: 'CAT-12', leaf: 'Smartwatches & Fitness Bands' },
    { rx: /\b(mifi|router|ruta|modem|wifi extender|access point|starlink)\b/i, cat: 'CAT-12', leaf: 'Network Equipment' },

    // CAT-13 Computers & IT
    { rx: /\b(macbook|thinkpad|elitebook|probook|latitude|inspiron|pavilion|ideapad|vivobook|zenbook|chromebook|laptop|laptap|kompyuta mpakato)\b/i, cat: 'CAT-13', leaf: 'Laptops' },
    { rx: /\b(imac|all[- ]in[- ]one pc)\b/i, cat: 'CAT-13', leaf: 'All-in-One Computers' },
    { rx: /\b(desktop pc|desktop computer|kompyuta ya mezani)\b/i, cat: 'CAT-13', leaf: 'Desktop Computers' },
    { rx: /\b(gaming pc|rtx|geforce|radeon|esports)\b/i, cat: 'CAT-13', leaf: 'Gaming PCs & Esports Gear' },
    { rx: /\b(ssd|nvme|hard\s?disk|hdd|flash drive|memory card|sd card)\b/i, cat: 'CAT-13', leaf: 'External Drives & Flash Storage' },
    { rx: /\b(printer|printa|epson|laserjet|ink tank|toner|cartridge|thermal printer|barcode printer)\b/i, cat: 'CAT-13', leaf: 'Printers' },
    { rx: /\b(monitor|display screen|ips monitor|kioo cha kompyuta)\b/i, cat: 'CAT-13', leaf: 'Monitors & Displays' },
    { rx: /\b(keyboard|mouse|kipanya)\b/i, cat: 'CAT-13', leaf: 'Keyboards & Mice' },
    { rx: /\b(projector|projekta)\b/i, cat: 'CAT-13', leaf: 'Projectors & Presentation' },
    { rx: /\b(ups\b|apc ups|surge protector)\b/i, cat: 'CAT-13', leaf: 'UPS & Computer Power' },

    // CAT-11 Electronics & Appliances
    { rx: /\b(qled|oled|smart tv|led tv|android tv|television|hisense tv|tcl tv|lg tv|sony bravia|runinga|tv inchi)\b/i, cat: 'CAT-11', leaf: 'TVs & Home Entertainment' },
    { rx: /\b(fridge|friji|jokofu|majokofu|refrigerator|freezer|friza|chest freezer|display chiller)\b/i, cat: 'CAT-11', leaf: 'Refrigerators & Freezers' },
    { rx: /\b(washing machine|mashine ya kufulia|dryer)\b/i, cat: 'CAT-11', leaf: 'Washing & Laundry' },
    { rx: /\b(blender|microwave|air fryer|rice cooker|jiko la umeme|oven|toaster|pressure cooker|sandwich maker|cooker)\b/i, cat: 'CAT-11', leaf: 'Kitchen Appliances' },
    { rx: /\b(water dispenser|kettle|birika la umeme|flask|thermos)\b/i, cat: 'CAT-11', leaf: 'Water Dispensers & Kettles' },
    { rx: /\b(playstation|ps5|ps4|xbox|nintendo switch|gamepad|controller)\b/i, cat: 'CAT-11', leaf: 'Gaming Consoles & Accessories' },
    { rx: /\b(guitar|gitaa|kinanda|keyboard piano|drums|mixer|subwoofer|woofer|soundbar|home theatre|pa speaker)\b/i, cat: 'CAT-11', leaf: 'Musical Instruments & Pro Audio' },
    { rx: /\b(drone|dji|gopro|action camera|gimbal)\b/i, cat: 'CAT-11', leaf: 'Drones & Action Cameras' },
    { rx: /\b(feni|fan|air conditioner|split ac|kipoza hewa|heater)\b/i, cat: 'CAT-11', leaf: 'Cooling & Heating' },

    // CAT-01 Food & Drinks
    { rx: /\b(mchele|basmati|kyela|mbeya rice|rice|unga wa sembe|sembe|dona|unga wa ngano|maharage|beans|dengu|mbaazi|kunde|choroko|njugu|mahindi|maize flour|oatmeal|oats)\b/i, cat: 'CAT-01', leaf: 'Nafaka, Unga & Mikunde' },
    { rx: /\b(nyanya|vitunguu|spinachi|mchicha|kabichi|karoti|hoho|bilinganya|mboga|tomato|onion|cabbage|carrot|cucumber|broccoli|spinach)\b/i, cat: 'CAT-01', leaf: 'Mboga & Fresh Produce' },
    { rx: /\b(maembe|embe|ndizi|parachichi|avocado|tikiti|nanasi|machungwa|limao|ndimu|apple|tufaha|zabibu|matunda|mango|banana|pineapple|watermelon|orange)\b/i, cat: 'CAT-01', leaf: 'Matunda' },
    { rx: /\b(viazi|mihogo|magimbi|potato|cassava|sweet potato|yam)\b/i, cat: 'CAT-01', leaf: 'Mizizi & Viazi' },
    { rx: /\b(nyama|beef|mbuzi meat|mutton|kuku wa kuchinja|chicken meat|sausage|salami|pork|minced)\b/i, cat: 'CAT-01', leaf: 'Nyama' },
    { rx: /\b(mayai|trei ya mayai|tray of eggs|eggs)\b/i, cat: 'CAT-01', leaf: 'Mayai' },
    { rx: /\b(maziwa|mtindi|yoghurt|yogurt|cheese|jibini|siagi|butter|samli|ghee|milk)\b/i, cat: 'CAT-01', leaf: 'Maziwa & Dairy' },
    { rx: /\b(mafuta ya kupikia|korie|alizeti oil|sunflower oil|olive oil|cooking oil|sukari|sugar|chumvi|salt|siki|vinegar)\b/i, cat: 'CAT-01', leaf: 'Mafuta & Cooking Ingredients' },
    { rx: /\b(pilau masala|viungo|karafuu|mdalasini|iliki|pilipili|binzari|tangawizi|spices|royco|curry powder|garlic powder)\b/i, cat: 'CAT-01', leaf: 'Viungo' },
    { rx: /\b(mkate|bread|keki|cake|mandazi|chapati|donati|croissant|buns|muffin|cookies|biscuit|scone)\b/i, cat: 'CAT-01', leaf: 'Bakery' },
    { rx: /\b(juisi|juice|soda|maji ya kunywa|kilimanjaro water|uhai|azam|energy drink|red bull|mo faya|coca cola|pepsi|fanta|sprite|bia|beer|wine|mvinyo|vinywaji)\b/i, cat: 'CAT-01', leaf: 'Vinywaji' },
    { rx: /\b(kahawa|coffee|majani ya chai|chai|tea bags|green tea|cocoa|milo|drinking chocolate)\b/i, cat: 'CAT-01', leaf: 'Coffee, Tea & Cocoa' },
    { rx: /\b(asali|honey|jam|peanut butter|siagi ya karanga|nutella|mayonnaise)\b/i, cat: 'CAT-01', leaf: 'Honey, Jams & Spreads' },
    { rx: /\b(ice cream|aiskrimu|frozen chicken|frozen chips|frozen fish)\b/i, cat: 'CAT-01', leaf: 'Frozen Foods & Ice Cream' },
    { rx: /\b(unga wa lishe|cerelac|nan formula|lactogen|infant formula|baby cereal)\b/i, cat: 'CAT-01', leaf: 'Baby & Toddler Food' },
    { rx: /\b(tomato paste|canned tuna|canned beans|achari|pickles)\b/i, cat: 'CAT-01', leaf: 'Canned & Preserved Foods' },

    // CAT-02 Agriculture Inputs
    { rx: /\b(mbegu|hybrid seed|seeds)\b/i, cat: 'CAT-02', leaf: 'Mbegu' },
    { rx: /\b(mbolea|dap|urea|can\b|npk|fertilizer|booster ya mimea)\b/i, cat: 'CAT-02', leaf: 'Mbolea' },
    { rx: /\b(dawa ya wadudu|dawa ya magugu|pesticide|herbicide|fungicide|insecticide|roundup)\b/i, cat: 'CAT-02', leaf: 'Dawa za Mimea & Crop Protection' },
    { rx: /\b(jembe|panga|shoka|fyekeo|reki|wheelbarrow|toroli la shamba|sprayer|knapsack)\b/i, cat: 'CAT-02', leaf: 'Zana za Kilimo' },
    { rx: /\b(greenhouse|nyumba kitalu|drip irrigation|umwagiliaji)\b/i, cat: 'CAT-02', leaf: 'Greenhouse & Controlled Farming' },
    { rx: /\b(mzinga wa nyuki|beehive|bee suit|langstroth)\b/i, cat: 'CAT-02', leaf: 'Beekeeping & Apiary Inputs' },

    // CAT-04 Livestock
    { rx: /\b(ng'ombe|ngombe|ndama|fresian|ayrshire|boran|cow|cattle|bull|heifer)\b/i, cat: 'CAT-04', leaf: "Ng'ombe" },
    { rx: /\b(mbuzi|boer goat|goat|mbuzi wa maziwa)\b/i, cat: 'CAT-04', leaf: 'Mbuzi' },
    { rx: /\b(kondoo|sheep|ram|lamb)\b/i, cat: 'CAT-04', leaf: 'Kondoo' },
    { rx: /\b(nguruwe|pig|piglet)\b/i, cat: 'CAT-04', leaf: 'Nguruwe' },
    { rx: /\b(kuku wa kienyeji|sasso|kroiler|broiler|layers|vifaranga|chicks|jogoo)\b/i, cat: 'CAT-04', leaf: 'Kuku' },
    { rx: /\b(incubator|mashine ya kutotolesha|brooder|poultry drinker|feeder|cage ya kuku)\b/i, cat: 'CAT-04', leaf: 'Incubators & Poultry Equipment' },
    { rx: /\b(chakula cha kuku|mash|pellets|pumba|mashudu|livestock feed)\b/i, cat: 'CAT-04', leaf: 'Livestock Feed' },

    // CAT-05 Fish & Marine
    { rx: /\b(dagaa|sardines|mwanza dagaa|kigoma dagaa)\b/i, cat: 'CAT-05', leaf: 'Dagaa & Small Fish' },
    { rx: /\b(sato|sangara|kambale|tilapia|nile perch|catfish|samaki wa maji safi)\b/i, cat: 'CAT-05', leaf: 'Samaki wa Maji Safi' },
    { rx: /\b(changu|nguru|jodari|tuna|kingfish|kolekole|samaki wa bahari)\b/i, cat: 'CAT-05', leaf: 'Samaki wa Bahari' },
    { rx: /\b(kamba|prawns|shrimp|lobster|kamba koche|kaa|crab)\b/i, cat: 'CAT-05', leaf: 'Kamba & Crustaceans' },
    { rx: /\b(pweza|ngisi|chaza|octopus|squid|calamari|oyster)\b/i, cat: 'CAT-05', leaf: 'Pweza, Chaza & Shellfish' },

    // CAT-06 Forestry & Timber
    { rx: /\b(mbao|mninga|mkongo|cypress|pine timber|hardwood|timber|magogo)\b/i, cat: 'CAT-06', leaf: 'Mbao / Sawn Timber' },
    { rx: /\b(mkaa|charcoal|briquettes|kuni|firewood)\b/i, cat: 'CAT-06', leaf: 'Charcoal & Biomass Fuel' },

    // CAT-07 Clothing & Fashion
    { rx: /\b(khanga|kanga|kitenge|vitenge|wax print|batik|doti)\b/i, cat: 'CAT-07', leaf: 'Kitenge & Khanga' },
    { rx: /\b(viatu|raba|sneakers|nike|adidas|jordan|boots|sandals|ndala|heels|loafers|moccasin|shoes|kiatu)\b/i, cat: 'CAT-07', leaf: 'Viatu' },
    { rx: /\b(mitumba|mtumba|second hand clothes|bale ya mitumba)\b/i, cat: 'CAT-07', leaf: 'Second-hand / Mitumba' },
    { rx: /\b(hijab|abaya|buibui|baibui|mtandio|khimar|niqab|jubbah)\b/i, cat: 'CAT-07', leaf: 'Hijab & Modest Wear' },
    { rx: /\b(kanzu|dera|kilemba|dashiki|nguo za jadi)\b/i, cat: 'CAT-07', leaf: 'Nguo za Jadi & Kitamaduni' },
    { rx: /\b(saa ya mkononi|wristwatch|rolex|casio|seiko|watch)\b/i, cat: 'CAT-07', leaf: 'Watches & Timepieces' },
    { rx: /\b(mkufu|hereni|pete|bangili|cheni|necklace|earrings|bracelet|jewellery|jewelry)\b/i, cat: 'CAT-07', leaf: 'Jewellery & Bijouterie' },
    { rx: /\b(miwani|sunglasses|eyewear)\b/i, cat: 'CAT-07', leaf: 'Eyewear & Sunglasses' },
    { rx: /\b(sanduku|suitcase|luggage|begi la safari|trolley bag)\b/i, cat: 'CAT-07', leaf: 'Luggage & Travel Bags' },
    { rx: /\b(handbag|mkoba|pochi|wallet|belt|mkanda|backpack)\b/i, cat: 'CAT-07', leaf: 'Mifuko & Fashion Accessories' },
    { rx: /\b(shati|t-?shirt|suruali|jeans|suti|suit|trouser|kaptula|boxer|polo shirt|jacket|koti)\b/i, cat: 'CAT-07', leaf: 'Nguo za Kiume' },
    { rx: /\b(gauni|sketi|blauzi|dress|skirt|blouse|jumpsuit|leggings|palazzo)\b/i, cat: 'CAT-07', leaf: 'Nguo za Kike' },
    { rx: /\b(jezi|jersey|tracksuit|gym wear|sportswear)\b/i, cat: 'CAT-07', leaf: 'Sportswear & Activewear' },

    // CAT-08 Beauty & Personal Care
    { rx: /\b(perfume|pafyumu|marashi|cologne|body mist|oud|fragrance|deodorant)\b/i, cat: 'CAT-08', leaf: 'Fragrance & Perfume' },
    { rx: /\b(lotion|losheni|cream|serum|moisturizer|sunscreen|vaseline|nivea|dove|sabuni ya ngozi|cleanser|toner|skincare)\b/i, cat: 'CAT-08', leaf: 'Skincare' },
    { rx: /\b(wig|wigi|weaving|braids|rasta|frontal|closure|human hair|hair extension)\b/i, cat: 'CAT-08', leaf: 'Hair Extensions & Wigs' },
    { rx: /\b(shampoo|conditioner|mafuta ya nywele|hair oil|castor oil|shea butter|relaxer|kantuu|cantu)\b/i, cat: 'CAT-08', leaf: 'Haircare' },
    { rx: /\b(lipstick|foundation|mascara|eyeshadow|powder|concealer|lip gloss|makeup)\b/i, cat: 'CAT-08', leaf: 'Makeup & Cosmetics' },
    { rx: /\b(salon chair|barber chair|mashine ya kunyolea|hair clipper|wahl|kemei|dryer ya saluni|nail lamp)\b/i, cat: 'CAT-08', leaf: 'Salon & Barber Equipment' },

    // CAT-09 Home & Furniture
    { rx: /\b(sofa|kochi|coffee table|meza ya sebule|tv stand|showcase|recliner)\b/i, cat: 'CAT-09', leaf: 'Living Room' },
    { rx: /\b(kitanda|kabati la nguo|wardrobe|dressing table|bedside|bed frame)\b/i, cat: 'CAT-09', leaf: 'Bedroom' },
    { rx: /\b(godoro|mattress|shuka|bedsheet|duvet|blanket|mto|pillow|chandarua|mosquito net|qfl|vitafoam|dodoma godoro|banco)\b/i, cat: 'CAT-09', leaf: 'Mattresses & Bedding' },
    { rx: /\b(pazia|curtain|blinds|sheer)\b/i, cat: 'CAT-09', leaf: 'Curtains & Window Coverings' },
    { rx: /\b(zulia|carpet|kapeti|rug|doormat)\b/i, cat: 'CAT-09', leaf: 'Rugs, Carpets & Mats' },
    { rx: /\b(sufuria|sahani|kikombe|bakuli|vijiko|visu|hotpot|chupa ya chai|frying pan|non-?stick|kitchenware|vyombo vya jikoni)\b/i, cat: 'CAT-09', leaf: 'Kitchenware & Tableware' },
    { rx: /\b(ndoo|beseni|karai|dumu|plastic chair|kiti cha plastiki|dish rack)\b/i, cat: 'CAT-09', leaf: 'Plasticware & Household Containers' },
    { rx: /\b(office chair|office desk|meza ya ofisi|kiti cha ofisi)\b/i, cat: 'CAT-09', leaf: 'Office & Home Office' },

    // CAT-10 Construction & Hardware
    { rx: /\b(saruji|simiti|cement|twiga cement|dangote|simba cement|tembo|tanga cement|nyati|chokaa|lime)\b/i, cat: 'CAT-10', leaf: 'Cement, Lime & Binders' },
    { rx: /\b(nondo|rebar|chuma cha ujenzi|brc|binding wire|mm steel)\b/i, cat: 'CAT-10', leaf: 'Steel & Reinforcement' },
    { rx: /\b(bati|mabati|alaf|kiboko mabati|simba mabati|migongo mipana|versatile|msouth|roofing sheet|decra)\b/i, cat: 'CAT-10', leaf: 'Roofing Materials' },
    { rx: /\b(rangi ya nyumba|coral paint|goldstar|sadolin|plascon|inaco|emulsion|weatherguard|varnish|primer|paint)\b/i, cat: 'CAT-10', leaf: 'Paints, Coatings & Finishes' },
    { rx: /\b(tiles|vigae|marumaru|porcelain|ceramic tile|grout|skimming)\b/i, cat: 'CAT-10', leaf: 'Flooring & Wall Finishes' },
    { rx: /\b(matofali|tofali|block|brick|paving block)\b/i, cat: 'CAT-10', leaf: 'Bricks, Blocks & Masonry' },
    { rx: /\b(gypsum|ceiling board|bodi ya dari|pvc ceiling)\b/i, cat: 'CAT-10', leaf: 'Insulation & Ceiling Systems' },
    { rx: /\b(drill|grinder|bosch|makita|dewalt|saw|jigsaw|welding machine|compressor)\b/i, cat: 'CAT-10', leaf: 'Power Tools' },
    { rx: /\b(nyundo|spana|bisibisi|koleo|tape measure|hammer|wrench|screwdriver|pliers|mbao za ujenzi|misumari|nails)\b/i, cat: 'CAT-10', leaf: 'Hand Tools' },
    { rx: /\b(bomba la maji|ppr|pvc pipe|sink|choo|toilet bowl|wc|shower mixer|tap|koki)\b/i, cat: 'CAT-10', leaf: 'Plumbing & Water Systems' },
    { rx: /\b(ngazi|ladder|step ladder)\b/i, cat: 'CAT-10', leaf: 'Ladders & Access Equipment' },

    // CAT-15 Spare Parts (MUST precede CAT-14 so "Brake pad Toyota Hilux" or "Tairi za IST" matches parts, not whole vehicles!)
    { rx: /\b(tairi|tyre|tire|bridgestone|michelin|dunlop|linglong|rims|alloy rim)\b/i, cat: 'CAT-15', leaf: 'Wheels & Tyres' },
    { rx: /\b(brake pad|brake shoe|breki|brake disc|brake rotor|caliper|shock absorber|shokapu|ball joint|tie rod|bush|bearing|suspension)\b/i, cat: 'CAT-15', leaf: 'Braking System' },
    { rx: /\b(engine oil|oil ya gari|castrol|total quartz|shell helix|5w-?30|15w-?40|atf|coolant|brake fluid|gear oil)\b/i, cat: 'CAT-15', leaf: 'Oils, Fluids & Coolants' },
    { rx: /\b(betri ya gari|car battery|chloride exide|amaron|yuasa|jump starter)\b/i, cat: 'CAT-15', leaf: 'Car Batteries & Jump Starters' },
    { rx: /\b(oil filter|air filter|fuel filter|cabin filter|chujio la gari)\b/i, cat: 'CAT-15', leaf: 'Filters' },
    { rx: /\b(dashcam|android stereo|car radio|reverse camera|spika ya gari)\b/i, cat: 'CAT-15', leaf: 'Car Audio, GPS & Dashcams' },
    { rx: /\b(spark plug|plagi|alternator|starter motor|radiator|piston|gasket|timing belt|clutch|gearbox|bumper|headlight|windscreen|wiper blade|side mirror|kipuri|vipuri|spea|spare part)\b/i, cat: 'CAT-15', leaf: 'Engine Parts' },

    // CAT-14 Vehicles
    { rx: /\b(toyota ist|vitz|passo|runx|allex|corolla|fielder|probox|succeed|premio|allion|crown|mark x|spacio|raum|honda fit|mazda demio|suzuki swift|subaru impreza|nissan tiida|nissan note|sedan|hatchback|gari ndogo)\b/i, cat: 'CAT-14', leaf: 'Magari Madogo' },
    { rx: /\b(rav4|harrier|prado|land cruiser|kluger|vanguard|x-?trail|dual[il]s|cx-?5|forester|pajero|range rover|discovery|cr-?v|fortuner|escudo|suv|4x4)\b/i, cat: 'CAT-14', leaf: 'SUVs & 4x4' },
    { rx: /\b(hilux|double cabin|single cabin|pickup|navara|ranger|d-?max|kirikuu|suzuki carry|hijet)\b/i, cat: 'CAT-14', leaf: 'Pickups' },
    { rx: /\b(noah|voxy|alphard|vellfire|wish|hiace|daladala|townace|liteace|minibus)\b/i, cat: 'CAT-14', leaf: 'Vans & Minibuses' },
    { rx: /\b(coaster|yutong|zhongtong|marcopolo|scania bus|basi)\b/i, cat: 'CAT-14', leaf: 'Buses' },
    { rx: /\b(fuso|canter|dyna|howo|sinotruk|tipper|tipa|lori|scania truck|actros|shacman|tanker)\b/i, cat: 'CAT-14', leaf: 'Trucks' },
    { rx: /\b(pikipiki|bodaboda|boxer|sanlg|tvs|feykon|haojue|honda motorcycle|yamaha|motorcycle|motorbike)\b/i, cat: 'CAT-14', leaf: 'Motorcycles' },
    { rx: /\b(bajaji|bajaj re|tvs king|guta|tricycle|tuktuk)\b/i, cat: 'CAT-14', leaf: 'Tricycles' },
    { rx: /\b(baiskeli|bicycle|mountain bike|e-?bike|phoenix bike)\b/i, cat: 'CAT-14', leaf: 'Bicycles & E-Bikes' },
    { rx: /\b(trekta|tractor|massey ferguson|new holland|power tiller)\b/i, cat: 'CAT-14', leaf: 'Agricultural Vehicles' },
    { rx: /\b(excavator|bulldozer|grader|wheel loader|forklift|crane)\b/i, cat: 'CAT-14', leaf: 'Construction & Special Vehicles' },
    { rx: /\b(boti|boat|jahazi|dhow|speed boat|ferry)\b/i, cat: 'CAT-14', leaf: 'Boats & Watercraft' },

    // CAT-16 Transport & Logistics Equipment
    { rx: /\b(shipping carton|cardboard box|katoni|moving box|boksi la mizigo|corrugated box)\b/i, cat: 'CAT-16', leaf: 'Shipping Cartons & Packaging Boxes' },
    { rx: /\b(pallet|paleti|euro pallet|cargo crate|kreti la mizigo)\b/i, cat: 'CAT-16', leaf: 'Pallets, Crates & Skids' },
    { rx: /\b(turubai|tarpaulin|cargo cover)\b/i, cat: 'CAT-16', leaf: 'Tarpaulins & Cargo Covers' },
    { rx: /\b(ratchet strap|mkanda wa kufunga mizigo|kamba ya lori|tie-?down|cargo net)\b/i, cat: 'CAT-16', leaf: 'Ratchet Straps, Ropes & Tie-Downs' },
    { rx: /\b(courier bag|poly mailer|bubble envelope|mfuko wa vifurushi)\b/i, cat: 'CAT-16', leaf: 'Courier Bags, Mailers & Pouches' },
    { rx: /\b(cooler box|ice pack|vaccine carrier|cold chain box|boksi la barafu)\b/i, cat: 'CAT-16', leaf: 'Cold-Chain Boxes & Ice Packs' },
    { rx: /\b(gps tracker|fleet tracker|speed limiter)\b/i, cat: 'CAT-16', leaf: 'GPS Trackers & Fleet Telematics' },
    { rx: /\b(pallet jack|hand truck|trolley|toroli la mizigo|sack truck)\b/i, cat: 'CAT-16', leaf: 'Hand Trucks, Trolleys & Pallet Jacks' },
    { rx: /\b(mizani|weighing scale|platform scale|crane scale)\b/i, cat: 'CAT-16', leaf: 'Cargo Weighing Scales & Meters' },
    { rx: /\b(kontena|shipping container|20ft container|40ft container|reefer container)\b/i, cat: 'CAT-16', leaf: 'Shipping Containers & Storage Units' },
    { rx: /\b(delivery box|helmet|kofia ngumu ya bodaboda|rider bag)\b/i, cat: 'CAT-16', leaf: 'Delivery Boxes & Rider Gear' },
    { rx: /\b(bolt seal|security seal|container seal)\b/i, cat: 'CAT-16', leaf: 'Security Seals, Tags & Padlocks' },

    // CAT-19 Health & Medical Products
    { rx: /\b(panadol|paracetamol|ibuprofen|amoxicillin|diclofenac|cetirizine|omeprazole|azithromycin|alu|coartem|flagyl|metronidazole|aspirin|syrup|tablet|capsule|dawa ya|antibiotic|painkiller|antacid)\b/i, cat: 'CAT-19', leaf: 'Dawa na Medicinal Products' },
    { rx: /\b(bp monitor|blood pressure|glucometer|oximeter|thermometer|stethoscope|nebulizer|wheelchair|crutches|ultrasound|oxygen concentrator)\b/i, cat: 'CAT-19', leaf: 'Medical Devices' },
    { rx: /\b(surgical mask|face mask|barakoa|gloves|glovu|syringe|sindano|bandage|gauze|cotton wool|pamba ya hospitali|sanitizer|spirit|plaster|cannula|iv set)\b/i, cat: 'CAT-19', leaf: 'Medical Consumables' },
    { rx: /\b(first aid kit|huduma ya kwanza)\b/i, cat: 'CAT-19', leaf: 'First Aid & Emergency Products' },
    { rx: /\b(vitamin|multivitamin|zinc|calcium|omega|supplement|protein powder|collagen|iron syrup|folic acid)\b/i, cat: 'CAT-19', leaf: 'Health Supplements & Nutrition Products' },
    { rx: /\b(microscope|centrifuge|test tube|reagent|mrdt|pregnancy test|lab equipment)\b/i, cat: 'CAT-19', leaf: 'Laboratory Products & Equipment' },
    { rx: /\b(hospital bed|kitanda cha hospitali|autoclave|examination table|dental chair)\b/i, cat: 'CAT-19', leaf: 'Hospital & Clinical Equipment' },
    { rx: /\b(condom|kondomu|sanitary pad|always|tampon|maternity pad)\b/i, cat: 'CAT-19', leaf: 'Maternal & Reproductive Health Products' },

    // CAT-30 Baby & Family
    { rx: /\b(pampers|diaper|nepi|huggies|molfix|baby wipes|nipple|chupa ya mtoto)\b/i, cat: 'CAT-30', leaf: 'Baby Diapers' },
    { rx: /\b(stroller|pram|kigari cha mtoto|baby carrier|car seat|baby cot|kitanda cha mtoto)\b/i, cat: 'CAT-30', leaf: 'Strollers & Prams' },

    // CAT-31 Pets
    { rx: /\b(dog food|chakula cha mbwa|puppy food|pedigree|cat food|chakula cha paka|whiskas|pet collar|kennel|aquarium)\b/i, cat: 'CAT-31', leaf: 'Pet Food' },

    // CAT-32 Office & Stationery
    { rx: /\b(daftari|counter book|exercise book|notebook|diary|planner)\b/i, cat: 'CAT-32', leaf: 'Notebooks & Exercise Books' },
    { rx: /\b(rim paper|ream paper|a4 paper|karatasi za print|double a)\b/i, cat: 'CAT-32', leaf: 'Paper & Paper Products' },
    { rx: /\b(kalamu|pen|bic|marker|penseli|pencil|highlighter)\b/i, cat: 'CAT-32', leaf: 'Writing Instruments' },
    { rx: /\b(stapler|staple pins|whiteboard|ubao mweupe|calculator|kikokotoo|casio fx|math set|oxford set|laminator|binding machine|money counter|shredder)\b/i, cat: 'CAT-32', leaf: 'Calculators & Electronic Organizers' },

    // CAT-33 Industrial Machinery
    { rx: /\b(mashine ya kusaga|maize mill|posho mill|oil expeller|kamua mafuta|rice huller|mashine ya matofali|block machine|cold room|bottling machine|packing machine|sewing machine|cherehani|lathe|cnc)\b/i, cat: 'CAT-33', leaf: 'Industrial Machinery' },

    // CAT-34 Energy & Solar
    { rx: /\b(solar panel|sola|pv module|monocrystalline|polycrystalline|jinko|longi|canadian solar)\b/i, cat: 'CAT-34', leaf: 'Solar PV Modules' },
    { rx: /\b(solar kit|seti ya sola|sunking|d\.?light|zola)\b/i, cat: 'CAT-34', leaf: 'Solar Kits' },
    { rx: /\b(inverter|invetta|hybrid inverter|mppt|charge controller)\b/i, cat: 'CAT-34', leaf: 'Inverters & Backup Power' },
    { rx: /\b(deep cycle|lithium battery|lifepo4|gel battery|tubular battery|betri ya sola|betri 100ah|betri 200ah)\b/i, cat: 'CAT-34', leaf: 'Solar Batteries & Energy Storage' },
    { rx: /\b(jenereta|generator|kva|stabilizer|fridge guard|tv guard|luku|sub-?meter)\b/i, cat: 'CAT-34', leaf: 'Generators' },
    { rx: /\b(solar light|taa ya sola|street light|floodlight|led bulb|balbu)\b/i, cat: 'CAT-34', leaf: 'Street & Security Solar Lights' },
    { rx: /\b(mtungi wa gesi|oryx|mihan|taifa gas|lake gas|manjis|lpg|jiko la gesi|biogas|jiko banifu)\b/i, cat: 'CAT-34', leaf: 'Biogas & Clean Cooking Stoves' },

    // CAT-35 Water & Environment
    { rx: /\b(simtank|tanki la maji|water tank|polytank|kiboko tank|plasco)\b/i, cat: 'CAT-35', leaf: 'Water Tanks' },
    { rx: /\b(water pump|pampu ya maji|borehole pump|submersible pump|booster pump|davis|pedrollo|solar pump)\b/i, cat: 'CAT-35', leaf: 'Water Pumps' },
    { rx: /\b(water filter|chujio la maji|reverse osmosis|purifier)\b/i, cat: 'CAT-35', leaf: 'Water Treatment Products' },

    // CAT-36 Security
    { rx: /\b(cctv|hikvision|dahua|security camera|kamera ya ulinzi|nvr|dvr|ptz camera|solar camera)\b/i, cat: 'CAT-36', leaf: 'CCTV & Video Surveillance' },
    { rx: /\b(kufuli|padlock|tri-?circle|yale|smart lock|fingerprint lock|kitasa|door lock)\b/i, cat: 'CAT-36', leaf: 'Physical Locks' },
    { rx: /\b(fire extinguisher|kizima moto|smoke detector|electric fence|uzio wa umeme|metal detector|safe box|kasiki)\b/i, cat: 'CAT-36', leaf: 'Fire Extinguishers & Fire Fighting Gear' },

    // CAT-37 Marketing & Branding
    { rx: /\b(business card|kadi ya biashara|flyer|brochure|roll[- ]?up banner|bango|signboard|neon sign|sticker|stika|lanyard|wristband|heat press|sublimation)\b/i, cat: 'CAT-37', leaf: 'Business Cards' },

    // CAT-38 Digital Products
    { rx: /\b(ebook|e-?book|kitabu cha pdf|pdf guide|online course|kozi|windows key|office license|antivirus|kaspersky|canva pro|netflix|spotify|domain|hosting|pos software|saas|template|spreadsheet|vocha|airtime)\b/i, cat: 'CAT-38', leaf: 'Software License' },

    // CAT-29 Wedding & Party
    { rx: /\b(shela|wedding dress|wedding gown|send-?off|kitchen party|puto|balloon|kadi ya harusi|hema la sherehe|gazebo|marquee|bouquet)\b/i, cat: 'CAT-29', leaf: 'Wedding Dresses & Bridal Wear' },

    // CAT-28 Traditional & Culture
    { rx: /\b(shuka ya kimasai|maasai|kikoi|mkeka|kawa|chungu|ubuyu|ukwaju|liwa|singa|udi|chetezo|msala|tasbih|rozari)\b/i, cat: 'CAT-28', leaf: 'Kikoi, Shuka & Maasai Crafts' },

    // CAT-27 Art
    { rx: /\b(tingatinga|mchoro|painting|canvas art|sculpture|kinyago|makonde|wood carving|fremu ya picha)\b/i, cat: 'CAT-27', leaf: 'Michoro & Paintings' },

    // CAT-42 Real Estate & Property
    { rx: /\b(kiwanja|viwanja|plot|sqm|hati miliki|title deed|beach plot)\b/i, cat: 'CAT-42', leaf: 'Viwanja' },
    { rx: /\b(shamba|eka|ekari|hektari|acre|hectare|farmland|ardhi ya kilimo)\b/i, cat: 'CAT-42', leaf: 'Ardhi ya Kilimo' },
    { rx: /\b(nyumba inauzwa|nyumba inapangishwa|house for sale|house for rent|vyumba \d|bungalow|maisonette|villa)\b/i, cat: 'CAT-42', leaf: 'Nyumba' },
    { rx: /\b(apartment|apartimenti|studio apartment|penthouse|duplex)\b/i, cat: 'CAT-42', leaf: 'Apartments' },
    { rx: /\b(airbnb|serviced apartment|short stay)\b/i, cat: 'CAT-42', leaf: 'Serviced Apartments & Short Stays' },
    { rx: /\b(chumba|master bedroom|self[- ]contained|sebule|hostel|chumba kinapangishwa)\b/i, cat: 'CAT-42', leaf: 'Vyumba / Rooms' },
    { rx: /\b(fremu|frame ya duka|duka linapangishwa|shop space|retail space)\b/i, cat: 'CAT-42', leaf: 'Shops / Retail Spaces' },
    { rx: /\b(ofisi inapangishwa|office space|commercial building)\b/i, cat: 'CAT-42', leaf: 'Offices' },
    { rx: /\b(godown|ghala|warehouse|yard)\b/i, cat: 'CAT-42', leaf: 'Warehouses' },

    // CAT-43 Minerals & Resources
    { rx: /\b(tanzanite|ruby|rubi|sapphire|emerald|zamaradi|spinel|garnet|tsavorite|almasi|diamond|tourmaline|amethyst|vito|gemstone)\b/i, cat: 'CAT-43', leaf: 'Tanzanite & Coloured Gemstones' },
    { rx: /\b(dhahabu|gold|fedha|silver|shaba|copper|madini|ore|mineral concentrate)\b/i, cat: 'CAT-43', leaf: 'Precious Metals' },
    { rx: /\b(kokoto|mchanga|moram|mawe ya msingi|ballast|quarry dust|gravel|aggregate|granite|marble|terrazzo)\b/i, cat: 'CAT-43', leaf: 'Aggregates & Stone Materials' },
    { rx: /\b(makaa ya mawe|coal|graphite|gypsum rock|kaolin|limestone)\b/i, cat: 'CAT-43', leaf: 'Coal, Peat & Graphite' }
  ];

  /* ---------- Known Brands for Smart Title Extraction ---------- */
  const KNOWN_BRANDS = [
    'Apple', 'Samsung', 'Tecno', 'Infinix', 'Xiaomi', 'Redmi', 'Oppo', 'Vivo', 'Realme', 'Nokia', 'Huawei', 'Itel', 'OnePlus', 'Google',
    'HP', 'Dell', 'Lenovo', 'Asus', 'Acer', 'Microsoft', 'Toshiba', 'MSI', 'Epson', 'Canon', 'Brother',
    'Sony', 'LG', 'Hisense', 'TCL', 'Philips', 'Panasonic', 'Bruhm', 'Von', 'Ramtons', 'Haier', 'Midea', 'Binatone', 'Bosch', 'Makita', 'DeWalt', 'Total', 'Ingco',
    'Toyota', 'Honda', 'Nissan', 'Suzuki', 'Mazda', 'Subaru', 'Mitsubishi', 'Isuzu', 'Mercedes', 'BMW', 'Audi', 'Volkswagen', 'Ford', 'Land Rover', 'Scania', 'Howo', 'Sinotruk', 'Boxer', 'TVS', 'Bajaj', 'Yamaha', 'Sanlg',
    'Twiga', 'Dangote', 'Simba', 'Tembo', 'Nyati', 'ALAF', 'Kiboko', 'Coral', 'Sadolin', 'Plascon', 'Goldstar', 'Simtank', 'Plasco',
    'Azam', 'Bakhresa', 'Mo', 'Korie', 'Kilimanjaro', 'Uhai', 'Coca-Cola', 'Pepsi', 'Nivea', 'Dove', 'Vaseline', 'Dettol', 'Pampers', 'Huggies', 'Molfix', 'Panadol', 'Castrol', 'Shell',
    'Nike', 'Adidas', 'Puma', 'Reebok', 'New Balance', 'Vans', 'Converse', 'Gucci', 'Zara', 'Casio', 'Seiko',
    'Hikvision', 'Dahua', 'Jinko', 'Longi', 'SunKing', 'Starlink', 'TP-Link', 'MikroTik', 'Ubiquiti', 'Cisco', 'APC', 'DJI', 'GoPro', 'JBL', 'Pedrollo', 'Amaron', 'Exide'
  ];

  /* ---------- Smart Title Spec Extraction ---------- */
  function extractSpecsFromTitle(raw) {
    const s = String(raw || '').trim();
    if (s.length < 3) return null;
    const out = {};

    // Brand (including iPhone/iPad/MacBook → Apple, Galaxy → Samsung)
    if (/\b(iphone|ipad|macbook|imac|airpods|apple watch)\b/i.test(s)) out.brand = 'Apple';
    else if (/\bgalaxy\b/i.test(s)) out.brand = 'Samsung';
    else if (/\b(playstation|ps[45]|bravia)\b/i.test(s)) out.brand = 'Sony';
    else if (/\bthinkpad\b/i.test(s)) out.brand = 'Lenovo';
    else if (/\b(elitebook|probook|pavilion)\b/i.test(s)) out.brand = 'HP';
    else if (/\b(ist|vitz|passo|rav4|harrier|prado|land cruiser|hilux|noah|alphard|hiace|fielder|probox|corolla|wish|crown|coaster)\b/i.test(s)) out.brand = 'Toyota';
    else {
      for (const b of KNOWN_BRANDS) {
        if (new RegExp('\\b' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(s)) {
          out.brand = b; break;
        }
      }
    }

    // Weight / Volume + Unit
    const wm = s.match(/\b(\d+(?:\.\d+)?)\s*(kg|kilo|g|gm|gram|grams|mg|l|lt|ltr|litre|litres|liter|liters|ml|ton|tons|tani|m|meter|metre|cm|mm|sqm|m2|acre|acres|eka|ekari|ha|hectare)\b/i);
    if (wm) {
      const val = wm[1], u = wm[2].toLowerCase();
      if (u === 'kg' || u === 'kilo') { out.weight = `${val}kg`; out.unit = 'Kg'; }
      else if (['g', 'gm', 'gram', 'grams'].includes(u)) { out.weight = `${val}g`; out.unit = 'Gram'; }
      else if (u === 'mg') { out.dosage = `${val}mg`; }
      else if (['l', 'lt', 'ltr', 'litre', 'litres', 'liter', 'liters'].includes(u)) { out.weight = `${val}L`; out.unit = 'Litre'; }
      else if (u === 'ml') { out.weight = `${val}ml`; out.unit = 'Ml'; }
      else if (['ton', 'tons', 'tani'].includes(u)) { out.weight = `${val} Ton`; }
      else if (['m', 'meter', 'metre'].includes(u)) { out.size = `${val}m`; out.unit = 'Meter'; }
      else if (['sqm', 'm2'].includes(u)) { out.area = `${val} m²`; }
      else if (['acre', 'acres', 'eka', 'ekari'].includes(u)) { out.area = `${val} acre`; }
      else if (['ha', 'hectare'].includes(u)) { out.area = `${val} ha`; }
    }

    // Storage & RAM
    const ramM = s.match(/\b(2|3|4|6|8|12|16|24|32|64)\s*gb\s*ram\b/i);
    if (ramM) out.ram = `${ramM[1]}GB`;
    const stoM = s.match(/\b(16|32|64|128|256|512)\s*gb(?!\s*ram)\b/i) || s.match(/\b(1|2|4|5|8)\s*tb\b/i);
    if (stoM) out.storage = stoM[0].toUpperCase().replace(/\s+/g, '');

    // Power / Wattage / kVA
    const pwrM = s.match(/\b(\d+(?:\.\d+)?)\s*(w|watt|watts|kw|kva|ah|mah)\b/i);
    if (pwrM) out.power = `${pwrM[1]}${pwrM[2].toUpperCase().replace(/WATTS?/, 'W').replace('MAH', 'mAh').replace('AH', 'Ah')}`;

    // Screen size
    const scrM = s.match(/\b(1[1-7]|2[0-9]|32|40|42|43|49|50|55|58|60|65|70|75|85)\s*(?:"|''|inch|inches|inchi)\b/i);
    if (scrM) out.screen = `${scrM[1]}"`;

    // Clothing / Shoe size
    const szM = s.match(/\b(?:size|saizi)\s*(xxxs|xxs|xs|s|m|l|xl|xxl|xxxl|\d{2})\b/i);
    if (szM) out.size = szM[1].toUpperCase();

    // Year (1990–2027)
    const yrM = s.match(/\b(199\d|20[0-2]\d)\b/);
    if (yrM) out.year = yrM[1];

    // Condition
    if (/\b(used|imetumika|mtumba|mitumba|second[- ]?hand|ex-?japan|ex-?uk|ex-?usa)\b/i.test(s)) out.condition = 'used';
    else if (/\b(refurbished|imekarabatiwa|reconditioned|renewed)\b/i.test(s)) out.condition = 'refurbished';
    else if (/\b(brand new|mpya kabisa|mpya|sealed|box packed)\b/i.test(s)) out.condition = 'new';

    // Color (SW & EN)
    const colMap = {
      nyeusi: 'Black', black: 'Black', nyeupe: 'White', white: 'White', bluu: 'Blue', blue: 'Blue',
      nyekundu: 'Red', red: 'Red', kijani: 'Green', green: 'Green', njano: 'Yellow', yellow: 'Yellow',
      kahawia: 'Brown', brown: 'Brown', kijivu: 'Grey', grey: 'Grey', gray: 'Grey',
      zambarau: 'Purple', purple: 'Purple', machungwa: 'Orange', orange: 'Orange',
      beji: 'Beige', beige: 'Beige', krimu: 'Cream', cream: 'Cream', grafiti: 'Graphite', graphite: 'Graphite',
      silver: 'Silver', fedha: 'Silver', gold: 'Gold', dhahabu: 'Gold', pink: 'Pink', pinki: 'Pink', waridi: 'Pink'
    };
    for (const [kw, canonicalCol] of Object.entries(colMap)) {
      if (new RegExp('\\b' + kw + '\\b', 'i').test(s)) { out.color = canonicalCol; break; }
    }

    return Object.keys(out).length ? out : null;
  }

  /* ---------- Product Taxonomy Bilingual Index ---------- */
  let prodIndex = null;
  let prodIndexLangReady = false;

  function buildProdIndex() {
    const out = [];
    const cats = getSellerCategoryOptions(skh.advancedCategories || {});
    for (const c of cats) {
      const catText = norm(i18nBoth(c.label) + ' ' + c.value);
      out.push({ kind: 'cat', cat: c.value, catLabel: c.label, leaf: '', typeId: '', typeLabel: '', exact: norm(i18nBoth(c.label)), text: catText });
      const subs = getSellerSubcategories(c.value, skh.advancedCategories || {});
      for (const leaf of subs) {
        const leafBoth = norm(i18nBoth(leaf));
        out.push({ kind: 'leaf', cat: c.value, catLabel: c.label, leaf, typeId: '', typeLabel: '', exact: leafBoth, text: leafBoth + ' ' + catText });
        const pts = getProductTypeOptions(c.value, leaf);
        for (const pt of pts) {
          const ptBoth = norm(i18nBoth(pt.label));
          out.push({ kind: 'type', cat: c.value, catLabel: c.label, leaf, typeId: pt.id, typeLabel: pt.label, exact: ptBoth, text: ptBoth + ' ' + leafBoth + ' ' + catText });
        }
      }
    }
    return out;
  }

  function getProdIndex() {
    const defsReady = taxonomyDefinitionsLoaded();
    const i18nReady = !!(window.skhTaxonomyI18n && window.skhTaxonomyI18n.ready && window.skhTaxonomyI18n.ready());
    if (prodIndex && defsReady && prodIndexLangReady === i18nReady) return prodIndex;
    const built = buildProdIndex();
    if (defsReady) { prodIndex = built; prodIndexLangReady = i18nReady; }
    return built;
  }

  const STOPWORDS = new Set(['ya', 'wa', 'za', 'la', 'na', 'kwa', 'ni', 'cha', 'vya', 'the', 'and', 'for', 'with', 'in', 'of', 'new', 'mpya', 'orig', 'original', 'best', 'good', 'bei', 'poa', 'sana']);

  function matchProducts(query, limit = 6) {
    const qRaw = String(query || '').trim();
    const qn = norm(qRaw);
    if (qn.length < 2) return [];
    const idx = getProdIndex();
    const results = [];
    const seenKey = new Set();
    const push = (item, score, via) => {
      const k = `${item.cat}|${item.leaf}|${item.typeLabel || ''}`;
      if (seenKey.has(k)) return;
      seenKey.add(k);
      results.push({ ...item, score, via });
    };

    // 1. High-precision curated rules first (brands + Swahili market words)
    const catsMap = new Map(getSellerCategoryOptions(skh.advancedCategories || {}).map(c => [c.value, c.label]));
    for (const r of PRODUCT_RULES) {
      if (r.rx.test(qRaw)) {
        const subs = getSellerSubcategories(r.cat, skh.advancedCategories || {});
        if (!subs.includes(r.leaf)) continue;
        const pts = getProductTypeOptions(r.cat, r.leaf);
        // Try to pick the best product type inside the matched leaf
        const tokens = qn.split(/\s+/).filter(w => w.length >= 2 && !STOPWORDS.has(w));
        let bestPt = null, bestPtScore = 0;
        for (const pt of pts) {
          const ptn = norm(i18nBoth(pt.label));
          let sc = 0;
          if (ptn.includes(qn)) sc += 25;
          for (const tk of tokens) {
            if (new RegExp('\\b' + tk).test(ptn)) sc += 10;
            else if (ptn.includes(tk)) sc += 4;
          }
          if (sc > bestPtScore) { bestPtScore = sc; bestPt = pt; }
        }
        push({
          cat: r.cat,
          catLabel: catsMap.get(r.cat) || r.cat,
          leaf: r.leaf,
          typeId: bestPt ? bestPt.id : '',
          typeLabel: bestPt ? bestPt.label : '',
          confidence: 'high'
        }, 200 + bestPtScore, 'alias');
        if (results.length >= 3) break;
      }
    }

    // 2. Bilingual token search across categories, subcategories & all ~7,954 product types
    const tokens = qn.split(/\s+/).filter(w => w.length >= 2 && !STOPWORDS.has(w) && !/^\d+(kg|g|mg|ml|l|gb|tb|w|kw|kva|mm|cm|m|inch|inchi|sqm)?$/.test(w));
    const activeTokens = tokens.length ? tokens : qn.split(/\s+/).filter(Boolean);
    if (activeTokens.length) {
      const scored = [];
      for (const item of idx) {
        let matched = 0, score = 0;
        for (const tk of activeTokens) {
          if (item.exact === tk) { matched++; score += 60; }
          else if (item.exact.includes(tk)) {
            matched++;
            score += (item.exact.startsWith(tk) || item.exact.includes(' ' + tk)) ? 32 : 16;
          } else if (item.text.includes(tk)) {
            matched++;
            score += 8;
          }
        }
        if (!matched) continue;
        if (activeTokens.length > 1 && matched === activeTokens.length) score += 35;
        else if (activeTokens.length >= 3 && matched < 2) continue;
        if (item.exact === qn) score += 90;
        else if (item.exact.includes(qn) && qn.length >= 3) score += 45;
        if (item.kind === 'type') score += 6;
        else if (item.kind === 'leaf') score += 4;
        if (score >= 22) scored.push({ item, score });
      }
      scored.sort((a, b) => b.score - a.score);
      for (const s of scored.slice(0, 20)) {
        push({
          cat: s.item.cat,
          catLabel: s.item.catLabel,
          leaf: s.item.leaf,
          typeId: s.item.typeId,
          typeLabel: s.item.typeLabel,
          confidence: s.score >= 70 ? 'high' : 'medium'
        }, s.score, 'index');
        if (results.length >= limit) break;
      }
    }

    return results.slice(0, limit);
  }

  /* ---------- Visible Product Type Select + Inline Quick-Specs Panel ---------- */
  let showAllQuickAttrs = false;

  function populateProductTypeSelect(cat, leaf, selectedId, selectedLabel) {
    const wrap = $('prodTypeSelectContainer');
    const sel = $('prodTaxonomyTypeSelect');
    const hidId = $('prodTaxonomyProductTypeId');
    const hidLbl = $('prodTaxonomyProductTypeLabel');
    if (!wrap || !sel) return;
    if (!cat || !leaf) {
      wrap.style.display = 'none';
      sel.innerHTML = '';
      return;
    }
    const pts = getProductTypeOptions(cat, leaf);
    if (!pts.length) {
      wrap.style.display = 'none';
      sel.innerHTML = '';
      if (!taxonomyDefinitionsLoaded()) {
        ensureTaxonomyDefinitions().then(() => {
          if ($('prodCategory')?.value === cat && $('prodSubCategory')?.value === leaf) {
            populateProductTypeSelect(cat, leaf, hidId?.value, hidLbl?.value);
            renderQuickSpecs(cat, leaf);
          }
        }).catch(() => {});
      }
      return;
    }
    const wantId = selectedId != null ? selectedId : (hidId?.value || '');
    const wantLbl = selectedLabel != null ? selectedLabel : (hidLbl?.value || '');
    sel.innerHTML = `<option value="">${esc(L('-- Chagua aina halisi (hiari) --', '-- Choose exact product type (optional) --'))}</option>`
      + pts.map(p => `<option value="${esc(p.id)}" data-label="${esc(p.label)}">${esc(taxL(p.label))}</option>`).join('');
    let matched = false;
    if (wantId && pts.some(p => p.id === wantId)) { sel.value = wantId; matched = true; }
    else if (wantLbl) {
      const hit = pts.find(p => norm(p.label) === norm(wantLbl));
      if (hit) { sel.value = hit.id; matched = true; }
    }
    if (!matched) sel.value = '';
    wrap.style.display = 'block';
  }

  function renderQuickSpecs(cat, leaf) {
    const panel = $('skhQuickSpecsPanel');
    if (!panel) return;
    if (!cat || !leaf) { panel.hidden = true; panel.innerHTML = ''; return; }
    if (!taxonomyDefinitionsLoaded()) {
      ensureTaxonomyDefinitions().then(() => {
        if ($('prodCategory')?.value === cat && $('prodSubCategory')?.value === leaf) renderQuickSpecs(cat, leaf);
      }).catch(() => {});
      return;
    }
    const schema = getProductSuggestions(cat, leaf, (skh.advancedCategories || {})[cat]);
    if (!schema || schema.completionState === 'NOT_PRODUCT') {
      panel.hidden = true; panel.innerHTML = ''; return;
    }
    const units = schema.suggestedUnits || [];
    const options = schema.options || {};
    const optEntries = Object.entries(options).filter(([, vals]) => Array.isArray(vals) && vals.length);
    const attrs = (schema.attributes || []).filter(a => !Object.hasOwn(options, a));
    const features = schema.features || [];
    if (!units.length && !optEntries.length && !attrs.length && !features.length) {
      panel.hidden = true; panel.innerHTML = ''; return;
    }

    const curState = (window.skhProductBuilder && window.skhProductBuilder.getQuickState)
      ? window.skhProductBuilder.getQuickState()
      : { attributes: [], options: [], features: [] };
    const activeAttrVal = name => {
      const hit = (curState.attributes || []).find(a => norm(a.name) === norm(name));
      return hit ? String(hit.value || '') : '';
    };
    const isOptOn = (group, val) => {
      const o = (curState.options || []).find(x => norm(x.name) === norm(group));
      return !!(o && (o.values || []).some(v => norm(v.label || v.value || v) === norm(val)));
    };
    const isFeatOn = feat => (curState.features || []).some(f => norm(f.name || f.label || f) === norm(feat));
    const curBaseUnit = norm($('prodBaseUnit')?.value || '');

    const filledCount = (curState.attributes?.length || 0)
      + (curState.options?.reduce((n, o) => n + (o.values?.length || 0), 0) || 0)
      + (curState.features?.length || 0);

    let html = `<div class="skh-qs-head">
      <p class="skh-qs-title">${esc(L('Vipengele & Sifa za', 'Specs & Features for'))} <span style="color:#0f6e55;">${esc(taxL(leaf))}</span></p>
      <span class="skh-qs-count">${filledCount > 0 ? esc(L(`Zimejazwa: ${filledCount}`, `Filled: ${filledCount}`)) : esc(L('Gusa kujaza haraka', 'Tap to quick-fill'))}</span>
    </div>`;

    if (units.length) {
      html += `<div class="skh-qs-group">
        <span class="skh-qs-label">${esc(L('Vipimo vinavyopendekezwa', 'Suggested selling units'))}</span>
        <div class="skh-qs-chips">${units.slice(0, 8).map(u => {
          const on = curBaseUnit && curBaseUnit === norm(u);
          return `<button type="button" class="skh-qs-chip${on ? ' is-on' : ''}" data-qs-unit="${esc(u)}">${esc(taxL(u))}</button>`;
        }).join('')}</div>
      </div>`;
    }

    for (const [grp, vals] of optEntries.slice(0, 3)) {
      html += `<div class="skh-qs-group">
        <span class="skh-qs-label">${esc(taxL(grp))} <small style="font-weight:500;text-transform:none;color:#64748b;">(${esc(L('chaguo', 'selector / variant'))})</small></span>
        <div class="skh-qs-chips">${vals.slice(0, 12).map(v => {
          const on = isOptOn(grp, v);
          return `<button type="button" class="skh-qs-chip${on ? ' is-on' : ''}" data-qs-opt="${esc(grp)}" data-qs-val="${esc(v)}">${esc(taxL(v))}</button>`;
        }).join('')}</div>
      </div>`;
    }

    if (attrs.length) {
      const visibleAttrs = showAllQuickAttrs ? attrs : attrs.slice(0, 6);
      const optValsMap = schema.attributeValues || {};
      html += `<div class="skh-qs-group">
        <span class="skh-qs-label">${esc(L('Sifa muhimu za bidhaa', 'Key product attributes'))}</span>
        <div class="skh-qs-attr-grid">${visibleAttrs.map((a, i) => {
          const label = taxL(a);
          const v = activeAttrVal(a);
          const dlVals = optValsMap[a] || [];
          const dlId = dlVals.length ? `skhQsDl_${i}` : '';
          const inputType = /expiry|manufacture|harvest|date/i.test(a) ? 'date' : 'text';
          return `<div class="skh-qs-attr">
            <label for="skhQsAttr_${i}">${esc(label)}</label>
            <input id="skhQsAttr_${i}" type="${inputType}" data-qs-attr="${esc(a)}" ${dlId ? `list="${dlId}"` : ''} value="${esc(v)}" placeholder="${esc(L('Andika ' + label + '...', 'Enter ' + label + '...'))}">
            ${dlId ? `<datalist id="${dlId}">${dlVals.map(dv => `<option value="${esc(taxL(dv))}"></option>`).join('')}</datalist>` : ''}
          </div>`;
        }).join('')}</div>
        ${attrs.length > 6 ? `<button type="button" class="skh-qs-more-btn" id="skhQsToggleMore">${esc(showAllQuickAttrs ? L('Onyesha chache', 'Show fewer attributes') : L(`Onyesha sifa zote (+${attrs.length - 6})`, `Show all attributes (+${attrs.length - 6})`))}</button>` : ''}
      </div>`;
    }

    if (features.length) {
      html += `<div class="skh-qs-group">
        <span class="skh-qs-label">${esc(L('Vipengele vya ziada', 'Highlight features'))}</span>
        <div class="skh-qs-chips">${features.slice(0, 10).map(f => {
          const on = isFeatOn(f);
          return `<button type="button" class="skh-qs-chip${on ? ' is-on' : ''}" data-qs-feat="${esc(f)}">${on ? '✓ ' : '+ '}${esc(taxL(f))}</button>`;
        }).join('')}</div>
      </div>`;
    }

    panel.innerHTML = html;
    panel.hidden = false;

    panel.querySelectorAll('[data-qs-unit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const u = btn.dataset.qsUnit;
        const unitSel = $('prodBaseUnit');
        if (unitSel) {
          const opt = [...unitSel.options].find(o => norm(o.value) === norm(u) || norm(o.textContent).includes(norm(u)));
          if (opt) { unitSel.value = opt.value; unitSel.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        panel.querySelectorAll('[data-qs-unit]').forEach(b => b.classList.toggle('is-on', b === btn));
      });
    });

    panel.querySelectorAll('[data-qs-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!window.skhProductBuilder?.toggleQuickOptionValue) return;
        const on = window.skhProductBuilder.toggleQuickOptionValue(btn.dataset.qsOpt, btn.dataset.qsVal);
        btn.classList.toggle('is-on', on);
        updateQuickSpecsCount(panel);
      });
    });

    panel.querySelectorAll('[data-qs-feat]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!window.skhProductBuilder?.toggleQuickFeature) return;
        const on = window.skhProductBuilder.toggleQuickFeature(btn.dataset.qsFeat);
        btn.classList.toggle('is-on', on);
        btn.textContent = (on ? '✓ ' : '+ ') + taxL(btn.dataset.qsFeat);
        updateQuickSpecsCount(panel);
      });
    });

    panel.querySelectorAll('[data-qs-attr]').forEach(inp => {
      const handler = () => {
        if (!window.skhProductBuilder?.setQuickAttribute) return;
        window.skhProductBuilder.setQuickAttribute(inp.dataset.qsAttr, inp.value, true);
        updateQuickSpecsCount(panel);
      };
      inp.addEventListener('change', handler);
      inp.addEventListener('blur', handler);
    });

    $('skhQsToggleMore')?.addEventListener('click', () => {
      showAllQuickAttrs = !showAllQuickAttrs;
      renderQuickSpecs(cat, leaf);
    });
  }

  function updateQuickSpecsCount(panel) {
    const badge = panel?.querySelector('.skh-qs-count');
    if (!badge || !window.skhProductBuilder?.getQuickState) return;
    const s = window.skhProductBuilder.getQuickState();
    const n = (s.attributes?.length || 0) + (s.options?.reduce((a, o) => a + (o.values?.length || 0), 0) || 0) + (s.features?.length || 0);
    badge.textContent = n > 0 ? L(`Zimejazwa: ${n}`, `Filled: ${n}`) : L('Gusa kujaza haraka', 'Tap to quick-fill');
  }

  /* ---------- Apply Product Match + Extracted Specs ---------- */
  let sellerManualCategoryLock = false;
  let applyingAutoMatch = false;
  let lastProdMatches = [];
  let lastProdExtracted = null;
  let lastProdAutoApplied = false;

  function applyProductMatch(hit, extracted, auto) {
    const catSel = $('prodCategory');
    const subSel = $('prodSubCategory');
    if (!catSel || !hit) return;
    applyingAutoMatch = true;
    try {
      if (catSel.value !== hit.cat) {
        catSel.value = hit.cat;
        if (typeof window.updateFormSubcats === 'function') window.updateFormSubcats();
        catSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (hit.leaf && subSel) {
        if (![...subSel.options].some(o => o.value === hit.leaf)) {
          subSel.add(new Option(taxL(hit.leaf), hit.leaf));
        }
        subSel.value = hit.leaf;
        const sc = $('subCategoryContainer'); if (sc) sc.style.display = 'block';
        subSel.disabled = false;
        if (typeof window.generateSellerFilters === 'function') window.generateSellerFilters();
        subSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const hidId = $('prodTaxonomyProductTypeId');
      const hidLbl = $('prodTaxonomyProductTypeLabel');
      if (hidId) hidId.value = hit.typeId || '';
      if (hidLbl) hidLbl.value = hit.typeLabel || '';
      populateProductTypeSelect(hit.cat, hit.leaf, hit.typeId || '', hit.typeLabel || '');

      // Auto-apply extracted specs into Product Builder & base unit / condition
      if (extracted) applyExtractedSpecs(hit.cat, hit.leaf, extracted);
      renderQuickSpecs(hit.cat, hit.leaf);
      if (typeof window.skhSellerFormProgress === 'function') window.skhSellerFormProgress();
      lastProdAutoApplied = !!auto;
    } finally {
      applyingAutoMatch = false;
    }
  }

  function applyExtractedSpecs(cat, leaf, ex) {
    if (!ex) return;
    const pb = window.skhProductBuilder;
    const schema = taxonomyDefinitionsLoaded() ? getProductSuggestions(cat, leaf) : null;
    const attrs = schema?.attributes || [];
    const findAttr = rx => attrs.find(a => rx.test(a));

    if (ex.condition && $('prodCondition')) {
      $('prodCondition').value = ex.condition;
    }
    if (ex.unit && $('prodBaseUnit')) {
      const sel = $('prodBaseUnit');
      const opt = [...sel.options].find(o => norm(o.value) === norm(ex.unit));
      if (opt) sel.value = opt.value;
    }
    if (pb && pb.setQuickAttribute) {
      const cur = pb.getQuickState ? pb.getQuickState().attributes : [];
      const has = n => cur.some(a => norm(a.name) === norm(n) && a.value);
      const fill = (rx, fallback, val) => {
        if (!val) return;
        const target = findAttr(rx) || fallback;
        if (target && !has(target)) pb.setQuickAttribute(target, val, true);
      };
      fill(/^(brand|make \/ brand|brand \/ maker)$/i, 'Brand', ex.brand);
      fill(/weight|volume|pack size/i, null, ex.weight);
      fill(/storage/i, null, ex.storage);
      fill(/\bram\b/i, null, ex.ram);
      fill(/power|watt|capacity/i, null, ex.power);
      fill(/strength|dosage/i, null, ex.dosage);
      fill(/screen/i, null, ex.screen);
      fill(/area|property size/i, null, ex.area);
      fill(/year/i, null, ex.year);
      fill(/size/i, null, ex.size);
      fill(/color|colour/i, null, ex.color);
    }
    // Also auto-select matching lower-level option chips (Storage, Color, Size, RAM, Weight/Volume)
    if (pb && pb.toggleQuickOptionValue && schema?.options && typeof schema.options === 'object') {
      const curOpts = pb.getQuickState ? (pb.getQuickState().options || []) : [];
      const isOn = (grp, val) => {
        const o = curOpts.find(x => norm(x.name) === norm(grp));
        return !!(o && (o.values || []).some(v => norm(v.label || v.value || v) === norm(val)));
      };
      const pickOpt = (grpRx, rawVal) => {
        if (!rawVal) return;
        const nv = norm(rawVal);
        for (const [grp, vals] of Object.entries(schema.options)) {
          if (!grpRx.test(grp) || !Array.isArray(vals)) continue;
          const match = vals.find(v => norm(v) === nv || norm(v).replace(/\s+/g, '') === nv.replace(/\s+/g, ''));
          if (match && !isOn(grp, match)) {
            pb.toggleQuickOptionValue(grp, match);
          }
          break;
        }
      };
      pickOpt(/storage|hifadhi|capacity/i, ex.storage);
      pickOpt(/colou?r|rangi|finish/i, ex.color);
      pickOpt(/\bram\b/i, ex.ram);
      pickOpt(/size|saizi|dimension/i, ex.size);
      pickOpt(/weight|volume|pack|uzito|ujazo/i, ex.weight);
    }
  }

  function renderProdAutoMatchBar() {
    const bar = $('prodAutoMatchBar');
    if (!bar) return;
    if (!lastProdMatches.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    const top = lastProdMatches[0];
    const alts = lastProdMatches.slice(1, 4);
    const pathStr = [taxL(top.catLabel), top.leaf ? taxL(top.leaf) : '', top.typeLabel ? taxL(top.typeLabel) : ''].filter(Boolean).join(' › ');

    const isApplied = lastProdAutoApplied && $('prodCategory')?.value === top.cat && (!top.leaf || $('prodSubCategory')?.value === top.leaf);
    bar.className = 'skh-am-bar' + (isApplied ? '' : ' is-suggest');

    const exTags = [];
    if (lastProdExtracted) {
      if (lastProdExtracted.brand) exTags.push(`${L('Chapa', 'Brand')}: ${lastProdExtracted.brand}`);
      if (lastProdExtracted.storage) exTags.push(`${L('Hifadhi', 'Storage')}: ${lastProdExtracted.storage}`);
      if (lastProdExtracted.ram) exTags.push(`RAM: ${lastProdExtracted.ram}`);
      if (lastProdExtracted.weight) exTags.push(`${L('Uzito', 'Weight')}: ${lastProdExtracted.weight}`);
      if (lastProdExtracted.power) exTags.push(`${L('Nguvu', 'Power')}: ${lastProdExtracted.power}`);
      if (lastProdExtracted.dosage) exTags.push(`${L('Dozi', 'Dosage')}: ${lastProdExtracted.dosage}`);
      if (lastProdExtracted.screen) exTags.push(`${L('Kioo', 'Screen')}: ${lastProdExtracted.screen}`);
      if (lastProdExtracted.size) exTags.push(`${L('Saizi', 'Size')}: ${lastProdExtracted.size}`);
      if (lastProdExtracted.year) exTags.push(`${L('Mwaka', 'Year')}: ${lastProdExtracted.year}`);
      if (lastProdExtracted.color) exTags.push(`${L('Rangi', 'Color')}: ${taxL(lastProdExtracted.color)}`);
      if (lastProdExtracted.condition) {
        const cl = lastProdExtracted.condition === 'used' ? L('Imetumika', 'Used') : lastProdExtracted.condition === 'refurbished' ? L('Imekarabatiwa', 'Refurbished') : L('Mpya', 'New');
        exTags.push(`${L('Hali', 'Condition')}: ${cl}`);
      }
    }

    bar.innerHTML = `<div class="skh-am-top">
      <div class="skh-am-match">
        <span class="skh-am-badge">${esc(isApplied ? L('Imelinganishwa ✓', 'Auto-matched ✓') : L('Pendekezo', 'Suggested'))}</span>
        <span class="skh-am-path">${esc(pathStr)}</span>
      </div>
      ${!isApplied ? `<button type="button" class="skh-am-pill is-primary" data-am-pick="0">${esc(L('Tumia hii', 'Apply'))}</button>` : ''}
    </div>
    ${alts.length ? `<div class="skh-am-alts">
      <span class="skh-am-alt-label">${esc(L('Au chagua:', 'Or pick:'))}</span>
      ${alts.map((h, i) => `<button type="button" class="skh-am-pill" data-am-pick="${i + 1}">${esc(taxL(h.typeLabel || h.leaf || h.catLabel))} <small style="color:#64748b;">· ${esc(taxL(h.catLabel))}</small></button>`).join('')}
    </div>` : ''}
    ${exTags.length ? `<div class="skh-am-extracted">
      <span class="skh-am-alt-label">${esc(L('Sifa zilizotambuliwa:', 'Detected specs:'))}</span>
      ${exTags.map(t => `<span class="skh-am-ext-tag">${esc(t)}</span>`).join('')}
    </div>` : ''}`;
    bar.hidden = false;

    bar.querySelectorAll('[data-am-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hit = lastProdMatches[Number(btn.dataset.amPick)];
        if (!hit) return;
        sellerManualCategoryLock = true;
        applyProductMatch(hit, lastProdExtracted, true);
        // Move chosen hit to top
        lastProdMatches = [hit, ...lastProdMatches.filter(x => x !== hit)];
        renderProdAutoMatchBar();
      });
    });
  }

  function runProductAutoMatch(q) {
    const val = String(q || '').trim();
    if (val.length < 2) {
      lastProdMatches = []; lastProdExtracted = null; lastProdAutoApplied = false;
      renderProdAutoMatchBar();
      return [];
    }
    if (!taxonomyDefinitionsLoaded()) {
      ensureTaxonomyDefinitions().then(() => {
        prodIndex = null;
        if ($('prodName')?.value.trim() === val) runProductAutoMatch(val);
      }).catch(() => {});
    }
    if (window.skhTaxonomyI18n && !window.skhTaxonomyI18n.ready()) {
      window.skhTaxonomyI18n.load().then(() => {
        prodIndex = null;
        if ($('prodName')?.value.trim() === val) runProductAutoMatch(val);
      }).catch(() => {});
    }
    const hits = matchProducts(val, 5);
    const extracted = extractSpecsFromTitle(val);
    lastProdMatches = hits;
    lastProdExtracted = extracted;
    const top = hits[0];
    if (top && top.confidence === 'high' && !sellerManualCategoryLock) {
      applyProductMatch(top, extracted, true);
    } else {
      lastProdAutoApplied = false;
    }
    renderProdAutoMatchBar();
    return hits;
  }

  /* ---------- Upgrade #prodTaxonomySearch to use bilingual + synonym scoring ---------- */
  function installBilingualSellerSearch() {
    window.skhSellerTaxonomySearch = function (q) {
      const box = $('prodTaxonomyResults');
      if (!box) return [];
      const val = String(q || '').trim();
      if (!val) { box.innerHTML = ''; return []; }
      if (!taxonomyDefinitionsLoaded()) {
        ensureTaxonomyDefinitions().then(() => {
          prodIndex = null;
          const i = $('prodTaxonomySearch');
          if (i && i.value.trim()) window.skhSellerTaxonomySearch(i.value);
        }).catch(() => {});
      }
      if (window.skhTaxonomyI18n && !window.skhTaxonomyI18n.ready()) {
        window.skhTaxonomyI18n.load().then(() => {
          prodIndex = null;
          const i = $('prodTaxonomySearch');
          if (i && i.value.trim()) window.skhSellerTaxonomySearch(i.value);
        }).catch(() => {});
      }
      const hits = matchProducts(val, 8);
      box.innerHTML = hits.length
        ? hits.map((h, i) => `<button type="button" role="option" data-tx="${i}" style="text-align:left; padding:10px 12px; border-radius:10px; border:1px solid #cbd5e1; background:white; cursor:pointer;">${esc(taxL(h.typeLabel || h.leaf || h.catLabel))}${h.typeLabel ? ` <small style="color:#64748b;">· ${esc(taxL(h.catLabel))} › ${esc(taxL(h.leaf))}</small>` : (h.leaf ? ` <small style="color:#64748b;">· ${esc(taxL(h.catLabel))}</small>` : '')}</button>`).join('')
        : `<small style="color:#64748b;">${esc(L('Hakuna kinacholingana. Chagua kwenye orodha hapa chini.', 'No matches found. Choose from the dropdowns below.'))}</small>`;
      box.querySelectorAll('[data-tx]').forEach(btn => btn.addEventListener('click', () => {
        const h = hits[Number(btn.dataset.tx)];
        if (!h) return;
        sellerManualCategoryLock = true;
        applyProductMatch(h, extractSpecsFromTitle($('prodName')?.value || val), true);
        box.innerHTML = `<small style="color:#0f6e55;font-weight:700;">${esc(L('Umechagua:', 'Selected:'))} ${esc(taxL(h.catLabel))}${h.leaf ? ' › ' + esc(taxL(h.leaf)) : ''}${h.typeLabel ? ' › ' + esc(taxL(h.typeLabel)) : ''}</small>`;
        const si = $('prodTaxonomySearch'); if (si) si.value = '';
      }));
      return hits;
    };
  }

  /* ---------- Service Auto-Match (#serviceForm + #serviceRequestModal) ---------- */
  const SERVICE_RULES = [
    { rx: /\b(fundi umeme|wiring|nyaya za umeme|electrician|electrical|luku|breaker|socket|taa)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Electrical Installation' },
    { rx: /\b(fundi bomba|bomba|plumber|plumbing|choo kimeziba|uvujaji|sink|tanki)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Plumbing Services' },
    { rx: /\b(seremala|carpenter|carpentry|samani|furniture|kabati|kitanda|mlango wa mbao)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Carpentry & Furniture' },
    { rx: /\b(rangi|kupaka rangi|painter|painting|skimming)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Painting & Finishing' },
    { rx: /\b(welding|kuchomelea|grili|geti la chuma|metal work)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Welding & Metal Works' },
    { rx: /\b(ujenzi|mwashi|mason|nyumba|building construction|kujenga)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Building Construction' },
    { rx: /\b(mabati|kuezeka|roofing|paa)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Roofing & Mabati Installation' },
    { rx: /\b(tiles|vigae|marumaru|terrazzo|tiling|flooring)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Tiling, Terrazzo & Flooring' },
    { rx: /\b(gypsum|dari|ceiling)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Gypsum & Ceiling Works' },
    { rx: /\b(aluminium|vioo vya madirisha|sliding door|glass window)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Aluminium, Glass & Windows' },
    { rx: /\b(sola|solar install|kufunga solar|inverter install)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Solar & Inverter Installation' },
    { rx: /\b(kisima|kuchimba kisima|borehole|water survey)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'Borehole Drilling & Pumps' },
    { rx: /\b(kufunga ac|fundi ac|air condition|cold room install|gesi ya ac)\b/i, group: 'physical', cat: 'Construction & Handyman', sub: 'AC & Refrigeration Installation' },
    { rx: /\b(fundi gari|mechanic|car repair|injini|engine repair|service ya gari|gearbox)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Car Mechanics & Engine Repair' },
    { rx: /\b(tairi|pancha|tyre repair|wheel alignment|balancing)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Tyre Repair, Balancing & Alignment' },
    { rx: /\b(umeme wa gari|auto electric|diagnostics|obd scan)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Auto Electrical & Diagnostics' },
    { rx: /\b(panel beat|kunyoosha bodi|rangi ya gari|spray paint)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Panel Beating & Spray Painting' },
    { rx: /\b(ac ya gari|car ac)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Car AC Repair & Gas Refill' },
    { rx: /\b(fundi pikipiki|fundi bajaji|motorcycle repair|boda repair)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Motorcycle & Bajaji Repair' },
    { rx: /\b(breakdown|towing|kuvuta gari|roadside)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Towing & Breakdown Recovery' },
    { rx: /\b(car wash|kuosha gari|detailing|buffing)\b/i, group: 'physical', cat: 'Automotive & Roadside', sub: 'Car Wash & Interior Detailing' },
    { rx: /\b(usafi wa nyumba|house cleaning|kufanya usafi|cleaning service|mazingira)\b/i, group: 'physical', cat: 'Cleaning & Maintenance', sub: 'House Cleaning' },
    { rx: /\b(usafi wa ofisi|office cleaning)\b/i, group: 'physical', cat: 'Cleaning & Maintenance', sub: 'Office Cleaning' },
    { rx: /\b(fumigation|kupuliza dawa|mende|kunguni|mchwa|panya|pest control)\b/i, group: 'physical', cat: 'Cleaning & Maintenance', sub: 'Pest Control' },
    { rx: /\b(kuosha sofa|kuosha zulia|carpet wash|sofa cleaning|mattress wash)\b/i, group: 'physical', cat: 'Cleaning & Maintenance', sub: 'Carpet, Sofa & Mattress Wash' },
    { rx: /\b(kunyonya choo|septic tank|majitaka|drainage)\b/i, group: 'physical', cat: 'Cleaning & Maintenance', sub: 'Septic Tank & Drainage Exhaust' },
    { rx: /\b(dobi|kufua|laundry|dry clean|kupiga pasi)\b/i, group: 'physical', cat: 'Home & Personal', sub: 'Laundry Services' },
    { rx: /\b(bustani|kukata majani|gardening|landscaping)\b/i, group: 'physical', cat: 'Home & Personal', sub: 'Gardening & Landscaping' },
    { rx: /\b(kusuka|braiding|saluni ya kike|hair styling|nywele|rasta)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Hair Braiding & Styling' },
    { rx: /\b(kinyozi|kunyoa|barber|haircut|saluni ya kiume)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Barbering & Haircut' },
    { rx: /\b(makeup|make-?up|kupamba bibi harusi|bridal glam)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Makeup & Bridal Glam' },
    { rx: /\b(kucha|manicure|pedicure|gel polish|acrylic nails)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Manicure & Pedicure' },
    { rx: /\b(massage|masaji|spa|facial)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Massage & Body Therapy' },
    { rx: /\b(hina|henna|piko)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Henna & Body Art' },
    { rx: /\b(wigi|wig install|revamp)\b/i, group: 'physical', cat: 'Beauty & Salon', sub: 'Wig Installation & Revamp' },
    { rx: /\b(fundi cherehani|kushona|tailor|tailoring|mshonaji)\b/i, group: 'physical', cat: 'Tailoring & Fashion', sub: 'Custom Tailoring (Mavazi)' },
    { rx: /\b(fundi viatu|cobbler|shoe repair)\b/i, group: 'physical', cat: 'Tailoring & Fashion', sub: 'Shoe Repair & Cobbler' },
    { rx: /\b(daktari wa meno|meno|dentist|dental)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Dental Care Services' },
    { rx: /\b(daktari wa macho|macho|miwani|optical|eye test)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Optical & Eye Care' },
    { rx: /\b(daktari|doctor|kliniki|clinical|tabibu|matibabu)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Doctor & Clinical Consultation' },
    { rx: /\b(physiotherapy|fiziotherapia|mazoezi ya viungo|rehab)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Physiotherapy & Rehab' },
    { rx: /\b(maabara|vipimo|lab test|blood test)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Laboratory & Diagnostic Tests' },
    { rx: /\b(counseling|ushauri nasaha|therapist|mental health)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Mental Health & Counseling' },
    { rx: /\b(gym trainer|personal trainer|fitness coach|mazoezi ya kupungua)\b/i, group: 'physical', cat: 'Health & Wellness', sub: 'Fitness & Personal Trainer' },
    { rx: /\b(mwalimu|tuition|tutoring|tuisheni|masomo ya ziada|hesabu|kiingereza)\b/i, group: 'physical', cat: 'Education & Training', sub: 'Private Tutoring / Tuition' },
    { rx: /\b(udreva|driving school|kujifunza gari|leseni ya udereva)\b/i, group: 'physical', cat: 'Education & Training', sub: 'Driving School & License Prep' },
    { rx: /\b(kozi ya kompyuta|computer training|ict training)\b/i, group: 'physical', cat: 'Education & Training', sub: 'Computer & ICT Training' },
    { rx: /\b(kodi|tra\b|tax|vat|efd|vfd|filing)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Tax Advisory & TRA Filing' },
    { rx: /\b(uhasibu|mhasibu|accounting|bookkeeping|audit|ukaguzi wa hesabu)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Accounting, Bookkeeping & Audit' },
    { rx: /\b(wakili|sheria|mwanasheria|lawyer|advocate|legal|mkataba)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Legal & Advocate Services' },
    { rx: /\b(brela|tin number|kusajili kampuni|leseni ya biashara|company registration)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Company Registration (BRELA/TIN)' },
    { rx: /\b(ramani ya nyumba|architect|boq|quantity survey)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Architecture & Quantity Surveying' },
    { rx: /\b(dalali|real estate agent|brokerage|kupangisha)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Real Estate & Property Brokerage' },
    { rx: /\b(clearing|forwarding|bandari|forodha|customs)\b/i, group: 'physical', cat: 'Business & Professional', sub: 'Clearing & Forwarding (Customs)' },
    { rx: /\b(bima|insurance|nhif|motor insurance)\b/i, group: 'physical', cat: 'Finance & Insurance', sub: 'Insurance Brokerage (Motor/Health)' },
    { rx: /\b(mkopo|loan|mortgage|saccos|mikopo)\b/i, group: 'physical', cat: 'Finance & Insurance', sub: 'Loan & Mortgage Advisory' },
    { rx: /\b(dada wa kazi|housegirl|househelp|domestic helper|msaidizi wa nyumbani)\b/i, group: 'physical', cat: 'Jobs & Staffing', sub: 'Domestic Helpers / Househelp' },
    { rx: /\b(dereva|driver for hire|kuajiri dereva)\b/i, group: 'physical', cat: 'Jobs & Staffing', sub: 'Drivers for Hire' },
    { rx: /\b(kibarua|day worker|casual labor|wapakiaji|fundi mwashi)\b/i, group: 'physical', cat: 'Jobs & Staffing', sub: 'Casual Labor & Day Workers' },
    { rx: /\b(safari|serengeti|ngorongoro|mikumi|tarangire|tour operator|utalii)\b/i, group: 'physical', cat: 'Hospitality & Tourism', sub: 'Safari & Wildlife Tour Operators' },
    { rx: /\b(zanzibar|spice tour|mnemba|beach tour|excursion)\b/i, group: 'physical', cat: 'Hospitality & Tourism', sub: 'Zanzibar & Beach Excursions' },
    { rx: /\b(kilimanjaro|trekking|kupanda mlima|tour guide)\b/i, group: 'physical', cat: 'Hospitality & Tourism', sub: 'Mountain Trekking (Kilimanjaro/Meru)' },
    { rx: /\b(hotel|lodge|malazi|resort|ukumbi wa mkutano|conference hall)\b/i, group: 'physical', cat: 'Hospitality & Tourism', sub: 'Hotels & Resorts Booking' },
    { rx: /\b(mlinzi|walinzi|security guard|ulinzi)\b/i, group: 'physical', cat: 'Security & Safety', sub: 'Security Guards & Patrols' },
    { rx: /\b(bouncer|baunsa|crowd control)\b/i, group: 'physical', cat: 'Security & Safety', sub: 'Event Bouncers & Crowd Control' },
    { rx: /\b(kuhama nyumba|moving|relocation|kuhamisha ofisi)\b/i, group: 'physical', cat: 'Logistics & Moving', sub: 'House & Office Relocation' },
    { rx: /\b(tengeneza simu|kioo cha simu|phone repair|iphone repair|charging port)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'Phone Repair' },
    { rx: /\b(tengeneza laptop|computer repair|format windows|kompyuta)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'Computer Repair' },
    { rx: /\b(cctv|kufunga kamera|camera install)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'CCTV Systems' },
    { rx: /\b(dstv|azam\s?tv|zuku|dish install|king'amuzi)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'DSTV, AzamTV & Dish Installation' },
    { rx: /\b(fundi friji|fridge repair|freezer repair|mashine ya kufulia)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'Fridge, Freezer & Washer Repair' },
    { rx: /\b(fundi tv|tv repair|backlight|screen tv)\b/i, group: 'physical', cat: 'Tech & Repair', sub: 'TV & Audio System Repair' },
    { rx: /\b(dj\b|muziki wa sherehe|sound system|spika za sherehe)\b/i, group: 'physical', cat: 'Event & Entertainment', sub: 'DJ & Music' },
    { rx: /\b(mc\b|mshereheshaji|host)\b/i, group: 'physical', cat: 'Event & Entertainment', sub: 'MC / Host Services' },
    { rx: /\b(mpiga picha|photographer|photography|videographer|video ya harusi)\b/i, group: 'physical', cat: 'Event & Entertainment', sub: 'Photography & Video' },
    { rx: /\b(mapambo|decoration|decor|kupamba ukumbi)\b/i, group: 'physical', cat: 'Event & Entertainment', sub: 'Decoration Services' },
    { rx: /\b(daktari wa mifugo|vet|veterinary|chanjo ya mifugo|uhimilishaji)\b/i, group: 'physical', cat: 'Agriculture Support', sub: 'Veterinary & Artificial Insemination' },
    { rx: /\b(kulima na trekta|tractor plough|kuvuna|shamba)\b/i, group: 'physical', cat: 'Agriculture Support', sub: 'Tractor Ploughing & Harvesting' },

    // Online services
    { rx: /\b(website|tovuti|web design|wordpress|woocommerce|landing page|site setup)\b/i, group: 'online', cat: 'Website Services', sub: 'WordPress & WooCommerce Sites' },
    { rx: /\b(mobile app|android app|ios app|flutter|software dev|kutengeneza app|programu|coding|developer)\b/i, group: 'online', cat: 'Software & IT', sub: 'Mobile App Development (iOS/Android)' },
    { rx: /\b(m-?pesa integration|payment integration|ecommerce|duka la mtandaoni)\b/i, group: 'online', cat: 'Software & IT', sub: 'E-Commerce & Payment Integration' },
    { rx: /\b(logo|nembo|brand identity|branding)\b/i, group: 'online', cat: 'Creative Freelancing', sub: 'Logo & Brand Identity' },
    { rx: /\b(graphic design|poster|bango|flyer design|kubuni|photoshop|canva)\b/i, group: 'online', cat: 'Creative Freelancing', sub: 'Graphic Design' },
    { rx: /\b(social media|instagram|tiktok ads|facebook ads|matangazo ya mtandaoni|digital marketing|boost)\b/i, group: 'online', cat: 'Digital Marketing', sub: 'Facebook, Instagram & TikTok Ads' },
    { rx: /\b(seo|google ranking|google ads)\b/i, group: 'online', cat: 'Digital Marketing', sub: 'SEO & Website Ranking' },
    { rx: /\b(tafsiri|translate|translation|kutafsiri)\b/i, group: 'online', cat: 'Writing & Translation', sub: 'Swahili ↔ English Translation' },
    { rx: /\b(cv\b|resume|cover letter|barua ya kazi)\b/i, group: 'online', cat: 'Writing & Translation', sub: 'CV, Resume & Cover Letters' },
    { rx: /\b(proposal|andiko la mradi|grant writing|business plan)\b/i, group: 'online', cat: 'Writing & Translation', sub: 'Business Proposals & Grant Writing' },
    { rx: /\b(voiceover|tangazo la redio|jingle|sauti)\b/i, group: 'online', cat: 'Media Production', sub: 'Voiceover & Radio Jingles' },
    { rx: /\b(video editing|kuhariri video|reels|tiktok edit|youtube edit)\b/i, group: 'online', cat: 'Media Production', sub: 'Short-Form Reels / TikTok Editing' },
    { rx: /\b(ai chatbot|whatsapp bot|automation|zapier|prompt|ai service)\b/i, group: 'online', cat: 'AI Services', sub: 'AI Chatbots & Customer Support' },
    { rx: /\b(virtual assistant|data entry|excel|powerpoint|pitch deck)\b/i, group: 'online', cat: 'Virtual Business', sub: 'Data Entry & Excel Processing' },
    { rx: /\b(tiketi ya ndege|flight ticket|visa|pasipoti)\b/i, group: 'online', cat: 'Travel & Booking Online', sub: 'Flight Ticket & Visa Assistance' },

    // Food services
    { rx: /\b(keki ya harusi|wedding cake|send-?off cake)\b/i, group: 'food', cat: 'Bakery & Confectionery', sub: 'Wedding & Send-Off Cakes' },
    { rx: /\b(keki|birthday cake|cupcake|bakery|kuoka|pastry)\b/i, group: 'food', cat: 'Bakery & Confectionery', sub: 'Birthday & Custom Cakes' },
    { rx: /\b(catering|upishi|mpishi|chakula cha sherehe|harusi chakula)\b/i, group: 'food', cat: 'Food Services', sub: 'Catering Services' },
    { rx: /\b(nyama choma|bbq|mshikaki|mbuzi choma)\b/i, group: 'food', cat: 'Food Services', sub: 'Nyama Choma & BBQ Catering' },
    { rx: /\b(pilau|biriani|ugali|ndizi|wali|mgahawa|restaurant|mama lishe|chakula cha ofisi)\b/i, group: 'food', cat: 'Food Services', sub: 'Traditional Tanzanian Dishes' },
    { rx: /\b(vitumbua|mandazi|chapati|sambusa|samosa|breakfast|bites)\b/i, group: 'food', cat: 'Food Services', sub: 'Swahili Bites & Breakfast Packs' },
    { rx: /\b(juisi|smoothie|cocktail|mocktail|bartender|coffee bar|kahawa)\b/i, group: 'food', cat: 'Beverages & Coffee Bar', sub: 'Fresh Juices & Smoothies Bar' },

    // Rental services
    { rx: /\b(kukodi hema|mahema|viti na meza|tent rental|chairs rental)\b/i, group: 'rental', cat: 'Rental Services', sub: 'Tents, Chairs & Tables Rental' },
    { rx: /\b(kukodi gari la harusi|wedding car|vip car hire)\b/i, group: 'rental', cat: 'Rental Services', sub: 'Wedding & VIP Car Hire' },
    { rx: /\b(kukodi gari|car hire|car rental|self drive)\b/i, group: 'rental', cat: 'Rental Services', sub: 'Vehicle Rentals' },
    { rx: /\b(kukodi jenereta|generator rental)\b/i, group: 'rental', cat: 'Rental Services', sub: 'Generator & Power Backup Rental' },
    { rx: /\b(kukodi shela|wedding gown rental|kukodi gauni)\b/i, group: 'rental', cat: 'Fashion & Event Wear Rental', sub: 'Wedding Gown & Veil Rental' },
    { rx: /\b(kukodi suti|suit rental|tuxedo)\b/i, group: 'rental', cat: 'Fashion & Event Wear Rental', sub: "Men's Suits & Tuxedos Rental" },
    { rx: /\b(joho|graduation gown)\b/i, group: 'rental', cat: 'Fashion & Event Wear Rental', sub: 'Graduation Gowns Rental' },
    { rx: /\b(kukodi kamera|camera rental|lens rental|drone rental|projector rental)\b/i, group: 'rental', cat: 'Electronics & Camera Rental', sub: 'Camera, Lens & Gimbal Rental' }
  ];

  function matchServices(query, limit = 5) {
    const qRaw = String(query || '').trim();
    const qn = norm(qRaw);
    if (qn.length < 2) return [];
    const map = skh.serviceDataMap || {};
    const out = [], seen = new Set();
    const push = (g, c, s, score, confidence) => {
      if (!map[g]?.[c]?.[s]) return;
      const k = `${g}|${c}|${s}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ group: g, cat: c, sub: s, filters: map[g][c][s].filters || [], score, confidence });
    };

    for (const r of SERVICE_RULES) {
      if (r.rx.test(qRaw)) push(r.group, r.cat, r.sub, 200, 'high');
    }

    const tokens = qn.split(/\s+/).filter(w => w.length >= 2 && !STOPWORDS.has(w));
    if (tokens.length) {
      const scored = [];
      for (const [g, cats] of Object.entries(map)) {
        for (const [c, subs] of Object.entries(cats)) {
          const cTxt = norm(i18nBoth(c));
          for (const [s, def] of Object.entries(subs)) {
            const sTxt = norm(i18nBoth(s));
            const fTxt = norm((def.filters || []).join(' '));
            let score = 0, matched = 0;
            for (const tk of tokens) {
              if (sTxt === tk) { score += 70; matched++; }
              else if (sTxt.includes(tk)) { score += (sTxt.startsWith(tk) || sTxt.includes(' ' + tk)) ? 35 : 18; matched++; }
              else if (cTxt.includes(tk)) { score += 14; matched++; }
              else if (fTxt.includes(tk)) { score += 6; matched++; }
            }
            if (!matched) continue;
            if (tokens.length > 1 && matched === tokens.length) score += 30;
            if (score >= 18) scored.push({ g, c, s, score });
          }
        }
      }
      scored.sort((a, b) => b.score - a.score);
      for (const x of scored.slice(0, 12)) {
        push(x.g, x.c, x.s, x.score, x.score >= 55 ? 'high' : 'medium');
        if (out.length >= limit) break;
      }
    }
    return out.slice(0, limit);
  }

  let svcManualLock = false;
  let lastSvcHits = [];

  function applyServiceMatch(hit) {
    if (!hit) return;
    const gEl = $('servGroupType'), cEl = $('servHubCategory'), sEl = $('servHubSubCategory');
    if (!gEl || !cEl || !sEl) return;
    gEl.value = hit.group;
    if (typeof window.updateHubCategories === 'function') window.updateHubCategories();
    cEl.value = hit.cat;
    if (typeof window.updateHubSubcategories === 'function') window.updateHubSubcategories();
    sEl.value = hit.sub;
    if (typeof window.generateHubServiceFilters === 'function') window.generateHubServiceFilters();
  }

  function renderSvcAutoMatchBar(autoApplied) {
    const bar = $('servAutoMatchBar');
    if (!bar) return;
    if (!lastSvcHits.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    const top = lastSvcHits[0];
    const alts = lastSvcHits.slice(1, 4);
    const isApplied = autoApplied && $('servGroupType')?.value === top.group && $('servHubCategory')?.value === top.cat && $('servHubSubCategory')?.value === top.sub;
    bar.className = 'skh-am-bar' + (isApplied ? '' : ' is-suggest');
    const gLabels = {
      physical: L('Mahali Husika', 'Physical'),
      online: L('Mtandaoni', 'Online'),
      food: L('Chakula', 'Food'),
      rental: L('Ukodishaji', 'Rental')
    };
    const path = `${gLabels[top.group] || top.group} › ${taxL(top.cat)} › ${taxL(top.sub)}`;
    bar.innerHTML = `<div class="skh-am-top">
      <div class="skh-am-match">
        <span class="skh-am-badge">${esc(isApplied ? L('Imelinganishwa ✓', 'Auto-matched ✓') : L('Pendekezo', 'Suggested'))}</span>
        <span class="skh-am-path">${esc(path)}</span>
      </div>
      ${!isApplied ? `<button type="button" class="skh-am-pill is-primary" data-svcam="0">${esc(L('Tumia', 'Apply'))}</button>` : ''}
    </div>
    ${alts.length ? `<div class="skh-am-alts">
      <span class="skh-am-alt-label">${esc(L('Au chagua:', 'Or pick:'))}</span>
      ${alts.map((h, i) => `<button type="button" class="skh-am-pill" data-svcam="${i + 1}">${esc(taxL(h.sub))} <small style="color:#64748b;">· ${esc(taxL(h.cat))}</small></button>`).join('')}
    </div>` : ''}`;
    bar.hidden = false;
    bar.querySelectorAll('[data-svcam]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hit = lastSvcHits[Number(btn.dataset.svcam)];
        if (!hit) return;
        svcManualLock = true;
        applyServiceMatch(hit);
        lastSvcHits = [hit, ...lastSvcHits.filter(x => x !== hit)];
        renderSvcAutoMatchBar(true);
      });
    });
  }

  /* ---------- Service Request Modal Dynamic Categories + Auto-Match ---------- */
  function populateServiceRequestCategories() {
    const catSel = $('svcReqCategory');
    const subSel = $('svcReqSubCategory');
    if (!catSel || !skh.serviceDataMap) return;
    const prevCat = catSel.value;
    const prevSub = subSel ? subSel.value : '';
    const gLabels = {
      physical: L('Huduma za Mahali (Mitaani / Nyumbani)', 'Physical Services (On-Site)'),
      online: L('Huduma za Mtandaoni', 'Online Services (Remote)'),
      food: L('Chakula, Uokaji na Vinywaji', 'Food, Bakery & Beverages'),
      rental: L('Ukodishaji', 'Rental Services')
    };
    let html = `<option value="">${esc(L('Yoyote / Nyingine', 'Any / Other'))}</option>`;
    for (const [g, cats] of Object.entries(skh.serviceDataMap)) {
      html += `<optgroup label="${esc(gLabels[g] || g)}">`
        + Object.keys(cats).map(c => `<option value="${esc(c)}" data-group="${esc(g)}">${esc(taxL(c))}</option>`).join('')
        + '</optgroup>';
    }
    catSel.innerHTML = html;
    if (prevCat && [...catSel.options].some(o => o.value === prevCat)) catSel.value = prevCat;
    updateServiceRequestSubcats(prevSub);
    // Ensure modal listeners are attached immediately on first dynamic open (before MutationObserver fires)
    const modal = $('serviceRequestModal');
    if (modal && !modal.dataset.amBound) bindServiceRequestModal();
  }

  function updateServiceRequestSubcats(preferredSub) {
    const catSel = $('svcReqCategory');
    const subSel = $('svcReqSubCategory');
    if (!catSel || !subSel || !skh.serviceDataMap) return;
    const cat = catSel.value;
    if (!cat) {
      subSel.innerHTML = `<option value="">${esc(L('Chagua kategoria kwanza', 'Select category first'))}</option>`;
      return;
    }
    let subs = [];
    for (const cats of Object.values(skh.serviceDataMap)) {
      if (cats[cat]) { subs = Object.keys(cats[cat]); break; }
    }
    subSel.innerHTML = `<option value="">${esc(L('Yoyote ndani ya kategoria', 'Any in this category'))}</option>`
      + subs.map(s => `<option value="${esc(s)}">${esc(taxL(s))}</option>`).join('');
    if (preferredSub && subs.includes(preferredSub)) subSel.value = preferredSub;
  }

  function bindServiceRequestModal() {
    const m = $('serviceRequestModal');
    if (!m || m.dataset.amBound) return;
    m.dataset.amBound = '1';
    populateServiceRequestCategories();
    const catSel = $('svcReqCategory');
    const titleEl = $('svcReqTitle');
    const bar = $('svcReqAutoMatchBar');
    let reqManual = false, t = null;
    catSel?.addEventListener('change', () => { reqManual = true; updateServiceRequestSubcats(); });
    titleEl?.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const hits = matchServices(titleEl.value, 4);
        if (!bar) return;
        if (!hits.length) { bar.hidden = true; bar.innerHTML = ''; return; }
        const top = hits[0];
        let applied = false;
        if (top.confidence === 'high' && !reqManual && catSel) {
          catSel.value = top.cat;
          updateServiceRequestSubcats(top.sub);
          const modeEl = $('svcReqMode');
          if (modeEl && top.group === 'online') {
            modeEl.value = 'online';
            const lb = $('svcReqLocBox'); if (lb) lb.style.display = 'none';
          }
          applied = true;
        }
        bar.className = 'skh-am-bar' + (applied ? '' : ' is-suggest');
        bar.innerHTML = `<div class="skh-am-top">
          <div class="skh-am-match"><span class="skh-am-badge">${esc(applied ? L('Imelinganishwa ✓', 'Auto-matched ✓') : L('Pendekezo', 'Suggested'))}</span> ${esc(taxL(top.cat))} › ${esc(taxL(top.sub))}</div>
          ${!applied ? `<button type="button" class="skh-am-pill is-primary" data-sram="0">${esc(L('Tumia', 'Apply'))}</button>` : ''}
        </div>
        ${hits.length > 1 ? `<div class="skh-am-alts">${hits.slice(1, 3).map((h, i) => `<button type="button" class="skh-am-pill" data-sram="${i + 1}">${esc(taxL(h.sub))}</button>`).join('')}</div>` : ''}`;
        bar.hidden = false;
        bar.querySelectorAll('[data-sram]').forEach(btn => btn.addEventListener('click', () => {
          const h = hits[Number(btn.dataset.sram)]; if (!h || !catSel) return;
          reqManual = true;
          catSel.value = h.cat;
          updateServiceRequestSubcats(h.sub);
          const modeEl = $('svcReqMode');
          if (modeEl) {
            modeEl.value = h.group === 'online' ? 'online' : 'physical';
            const lb = $('svcReqLocBox'); if (lb) lb.style.display = h.group === 'online' ? 'none' : 'block';
          }
          bar.querySelector('.skh-am-badge').textContent = L('Imelinganishwa ✓', 'Auto-matched ✓');
          bar.className = 'skh-am-bar';
        }));
      }, 140);
    });
  }

  /* ---------- Transport Auto-Match (#deliveryForm + #rideRequestModal) ---------- */
  const TRANSPORT_TRIP_RULES = [
    { rx: /\b(ng'ombe|ngombe|mbuzi|kondoo|nguruwe|kuku|mifugo|bata|punda|cattle|cow|goat|sheep|pig|poultry|livestock|animal)\b/i, cat: 'Livestock', vehicle: 'Fuso', smallVehicle: 'Pickup', features: [] },
    { rx: /\b(dawa|chanjo|samaki wabichi|nyama mbichi|ice cream|maziwa|jokofu|baridi|cold chain|vaccine|perishable|frozen|reefer)\b/i, cat: 'ColdChain', vehicle: 'Refrigerated Truck', smallVehicle: 'Van', features: ['Cold Chain'] },
    { rx: /\b(kuhama|kuhamisha|sofa|kitanda|godoro|kabati|samani|vyombo vya nyumba|relocation|moving|house move|office move|furniture)\b/i, cat: 'Relocation', vehicle: 'Canter', smallVehicle: 'Kirikuu', features: ['Loading Helpers', 'Waterproof Cover'] },
    { rx: /\b(kifurushi|vifurushi|bahasha|barua|nyaraka|document|envelope|parcel|courier|haraka|express|simu|laptop|dawa ndogo|box dogo)\b/i, cat: 'Parcel', vehicle: 'Bodaboda', smallVehicle: 'Bodaboda', features: ['Urgent Express'] },
    { rx: /\b(mahindi|mchele|gunia|magunia|maharage|nyanya|viazi|ndizi|matunda|mboga|korosho|kahawa|alizeti|pamba|mazao|kilimo|produce|harvest|kreti)\b/i, cat: 'Agriculture', vehicle: 'Fuso', smallVehicle: 'Canter', features: ['Waterproof Cover', 'Loading Helpers'] },
    { rx: /\b(excavator|bulldozer|trekta|tractor|mtambo|mitambo|kontena|container|mchanga|kokoto|mawe|matofali|saruji|cement|nondo|mabati|mafuta|fuel|tanker|crane|heavy machinery|lowbed)\b/i, cat: 'HeavyMachinery', vehicle: 'Truck', smallVehicle: 'Tipper', features: ['Loading Helpers'] },
    { rx: /\b(abiria|safari|watu|mtu|passenger|airport|uwanja wa ndege|harusi|shuttle|taxi|basi|bus|coaster|ride)\b/i, cat: 'Passengers', vehicle: 'Taxi', smallVehicle: 'Bodaboda', features: [] },
    { rx: /\b(mzigo|mizigo|cargo|maboksi|katoni|tv|friji|bidhaa|carton|pallet|freight)\b/i, cat: 'Cargo', vehicle: 'Pickup', smallVehicle: 'Bajaji', features: [] }
  ];

  const DRIVER_VEHICLE_RULES = [
    { rx: /\b(kirikuu|carry|hijet|mini truck)\b/i, vehicle: 'Kirikuu', services: ['Cargo', 'Relocation', 'Agriculture'] },
    { rx: /\b(bodaboda|boda|pikipiki|boxer|motorcycle)\b/i, vehicle: 'Bodaboda', services: ['Passenger', 'Parcel', 'Express'] },
    { rx: /\b(bajaji|bajaj|tuktuk|guta|tricycle)\b/i, vehicle: 'Bajaji', services: ['Passenger', 'Parcel', 'Cargo'] },
    { rx: /\b(baiskeli|bicycle|courier)\b/i, vehicle: 'Bicycle / Courier', services: ['Parcel', 'Express'] },
    { rx: /\b(canter|dyna)\b/i, vehicle: 'Canter', services: ['Cargo', 'Agriculture', 'Relocation', 'Livestock'] },
    { rx: /\b(fuso|forward)\b/i, vehicle: 'Fuso', services: ['Cargo', 'Agriculture', 'Livestock', 'HeavyMachinery'] },
    { rx: /\b(jokofu|refrigerated|reefer|cold chain|freezer)\b/i, vehicle: 'Refrigerated Truck', services: ['ColdChain', 'Cargo'] },
    { rx: /\b(tipa|tipper|dump|mchanga|kokoto)\b/i, vehicle: 'Tipper', services: ['HeavyMachinery', 'Cargo'] },
    { rx: /\b(tanker|mafuta|boza|maji)\b/i, vehicle: 'Tanker', services: ['HeavyMachinery', 'Cargo'] },
    { rx: /\b(lowbed|flatbed|mitambo)\b/i, vehicle: 'Flatbed / Lowbed', services: ['HeavyMachinery', 'Container'] },
    { rx: /\b(breakdown|tow truck|kuvuta)\b/i, vehicle: 'Tow Truck', services: ['HeavyMachinery'] },
    { rx: /\b(trailer|trela|scania|howo|semi|kontena)\b/i, vehicle: 'Trailer', services: ['Cargo', 'Container', 'HeavyMachinery'] },
    { rx: /\b(coaster|kosta)\b/i, vehicle: 'Coaster', services: ['Passenger'] },
    { rx: /\b(basi|bus|express|coach|yutong)\b/i, vehicle: 'Bus', services: ['Passenger', 'Parcel'] },
    { rx: /\b(noah|alphard|voxy)\b/i, vehicle: 'Noah / Alphard', services: ['Passenger', 'Parcel'] },
    { rx: /\b(hiace|daladala|minibus)\b/i, vehicle: 'Hiace / Minibus', services: ['Passenger', 'Parcel'] },
    { rx: /\b(pickup|hilux|double cabin)\b/i, vehicle: 'Pickup', services: ['Cargo', 'Agriculture', 'Relocation', 'Livestock'] },
    { rx: /\b(van|panel van)\b/i, vehicle: 'Van', services: ['Parcel', 'Cargo', 'Relocation'] },
    { rx: /\b(taxi|teksi|ist|vitz|passo|saloon|cab)\b/i, vehicle: 'Taxi', services: ['Passenger', 'Parcel'] },
    { rx: /\b(boti|boat|jahazi|dhow|feri|ferry)\b/i, vehicle: 'Boat / Ferry', services: ['Passenger', 'Cargo', 'Parcel'] }
  ];

  function matchTransportTrip(q) {
    const s = String(q || '').trim();
    if (s.length < 2) return null;
    for (const r of TRANSPORT_TRIP_RULES) {
      if (r.rx.test(s)) {
        // Choose vehicle adjusted by quantity cues
        let vehicle = r.vehicle;
        const numM = s.match(/\b(\d+)\b/);
        const count = numM ? Number(numM[1]) : 0;
        if (r.cat === 'Passengers') {
          if (count >= 20) vehicle = 'Coaster';
          else if (count >= 8) vehicle = 'Hiace / Minibus';
          else if (count >= 5) vehicle = 'Noah / Alphard';
          else if (count === 1 && /\b(haraka|boda)\b/i.test(s)) vehicle = 'Bodaboda';
        } else if (r.cat === 'HeavyMachinery' && /\b(mchanga|kokoto|mawe|tipa)\b/i.test(s)) {
          vehicle = 'Tipper';
        } else if (r.cat === 'HeavyMachinery' && /\b(excavator|bulldozer|grader|crane)\b/i.test(s)) {
          vehicle = 'Flatbed / Lowbed';
        } else if (r.cat === 'HeavyMachinery' && /\b(mafuta|fuel|tanker)\b/i.test(s)) {
          vehicle = 'Tanker';
        } else if (r.cat === 'Livestock' && count > 0 && count <= 3 && !/ng'?ombe|cattle/i.test(s)) {
          vehicle = r.smallVehicle;
        }
        const fragile = /\b(tv|kioo|glass|friji|mayai|eggs|tiles|vigae|laptop|chupa|fragile)\b/i.test(s);
        const liquid = /\b(maji|mafuta|maziwa|juisi|rangi|liquid|oil|chemical)\b/i.test(s);
        return { cat: r.cat, vehicle, features: r.features, fragile, liquid, count };
      }
    }
    return null;
  }

  function applyTransportTripMatch(m, rawText) {
    if (!m) return;
    const catSel = $('rideReqCategory');
    const typeSel = $('rideReqType');
    if (!catSel) return;
    catSel.value = m.cat;
    if (typeof window.updateDeliverySubcats === 'function') window.updateDeliverySubcats();
    if (typeSel && [...typeSel.options].some(o => o.value === m.vehicle)) {
      typeSel.value = m.vehicle;
    }
    if (m.cat === 'Passengers' && m.count > 0 && $('ridePaxCount')) $('ridePaxCount').value = String(m.count);
    if (m.cat === 'Livestock' && m.count > 0 && $('rideAnimalCount')) {
      $('rideAnimalCount').value = String(m.count);
      if (/kuku|bata|poultry/i.test(rawText) && $('rideAnimalType')) $('rideAnimalType').value = 'Kuku/Poultry';
      else if (/nguruwe|pig/i.test(rawText) && $('rideAnimalType')) $('rideAnimalType').value = 'Nguruwe';
    }
    if (['Cargo', 'Parcel', 'Agriculture', 'ColdChain', 'Relocation', 'HeavyMachinery'].includes(m.cat)) {
      const cn = $('cargoName');
      if (cn && !cn.value.trim() && rawText) cn.value = rawText;
    }
    if (m.fragile && $('isFragile')) $('isFragile').checked = true;
    if (m.liquid && $('isLiquid')) $('isLiquid').checked = true;
    if (m.features?.length) {
      document.querySelectorAll('#rideExtraFeaturesDiv .ride-extra-feat').forEach(cb => {
        if (m.features.includes(cb.value)) cb.checked = true;
      });
    }
    const bar = $('rideAutoMatchBar');
    if (bar) {
      const catLabel = catSel.options[catSel.selectedIndex]?.textContent || m.cat;
      const vehLabel = (typeSel && typeSel.selectedIndex >= 0 && typeSel.options[typeSel.selectedIndex]?.value)
        ? typeSel.options[typeSel.selectedIndex].textContent
        : m.vehicle;
      bar.className = 'skh-am-bar';
      bar.innerHTML = `<div class="skh-am-top">
        <div class="skh-am-match"><span class="skh-am-badge">${esc(L('Imelinganishwa ✓', 'Auto-matched ✓'))}</span> ${esc(catLabel)} › ${esc(vehLabel)}</div>
      </div>`;
      bar.hidden = false;
    }
  }

  /* ---------- Bind Everything Cleanly ---------- */
  function bindAll() {
    installBilingualSellerSearch();

    // 1. Product Create Form (#sellerForm)
    const prodName = $('prodName');
    const prodCat = $('prodCategory');
    const prodSub = $('prodSubCategory');
    const prodTypeSel = $('prodTaxonomyTypeSelect');
    const sellerForm = $('sellerForm');

    if (prodName && !prodName.dataset.amBound) {
      prodName.dataset.amBound = '1';
      let ptTimer = null;
      prodName.addEventListener('focus', () => {
        ensureTaxonomyDefinitions().catch(() => {});
        if (window.skhTaxonomyI18n && !window.skhTaxonomyI18n.ready()) window.skhTaxonomyI18n.load().catch(() => {});
      }, { once: true });
      prodName.addEventListener('input', () => {
        clearTimeout(ptTimer);
        ptTimer = setTimeout(() => runProductAutoMatch(prodName.value), 160);
      });
    }

    if (prodCat && !prodCat.dataset.amBound) {
      prodCat.dataset.amBound = '1';
      prodCat.addEventListener('change', () => {
        if (!applyingAutoMatch) sellerManualCategoryLock = !!prodCat.value;
        showAllQuickAttrs = false;
        setTimeout(() => {
          populateProductTypeSelect(prodCat.value, prodSub?.value || '', '', '');
          renderQuickSpecs(prodCat.value, prodSub?.value || '');
        }, 0);
      });
    }

    if (prodSub && !prodSub.dataset.amBound) {
      prodSub.dataset.amBound = '1';
      prodSub.addEventListener('change', () => {
        if (!applyingAutoMatch && prodSub.value) sellerManualCategoryLock = true;
        showAllQuickAttrs = false;
        populateProductTypeSelect(prodCat?.value || '', prodSub.value, '', '');
        renderQuickSpecs(prodCat?.value || '', prodSub.value);
      });
    }

    if (prodTypeSel && !prodTypeSel.dataset.amBound) {
      prodTypeSel.dataset.amBound = '1';
      prodTypeSel.addEventListener('change', () => {
        const opt = prodTypeSel.options[prodTypeSel.selectedIndex];
        const hidId = $('prodTaxonomyProductTypeId');
        const hidLbl = $('prodTaxonomyProductTypeLabel');
        if (hidId) hidId.value = prodTypeSel.value || '';
        if (hidLbl) hidLbl.value = opt?.dataset?.label || '';
        if (typeof window.skhSellerFormProgress === 'function') window.skhSellerFormProgress();
      });
    }

    if (sellerForm && !sellerForm.dataset.amResetBound) {
      sellerForm.dataset.amResetBound = '1';
      sellerForm.addEventListener('reset', () => {
        sellerManualCategoryLock = false;
        lastProdMatches = []; lastProdExtracted = null; lastProdAutoApplied = false;
        showAllQuickAttrs = false;
        renderProdAutoMatchBar();
        populateProductTypeSelect('', '', '', '');
        renderQuickSpecs('', '');
      });
    }

    // 2. Product Edit Modal (#editModal) — non-intrusive suggestion pill only
    const editTitle = $('editTitle');
    if (editTitle && !editTitle.dataset.amBound) {
      editTitle.dataset.amBound = '1';
      let et = null;
      editTitle.addEventListener('input', () => {
        clearTimeout(et);
        et = setTimeout(async () => {
          const bar = $('editAutoMatchBar');
          if (!bar) return;
          try { await ensureTaxonomyDefinitions(); } catch {}
          const hits = matchProducts(editTitle.value, 3);
          if (!hits.length) { bar.hidden = true; bar.innerHTML = ''; return; }
          const top = hits[0];
          bar.className = 'skh-am-bar is-suggest';
          bar.innerHTML = `<div class="skh-am-top">
            <div class="skh-am-match"><span class="skh-am-badge">${esc(L('Kategoria inayolingana', 'Matching category'))}</span> ${esc(taxL(top.catLabel))}${top.leaf ? ' › ' + esc(taxL(top.leaf)) : ''}${top.typeLabel ? ' › ' + esc(taxL(top.typeLabel)) : ''}</div>
            <button type="button" class="skh-am-pill is-primary" id="editAmApply">${esc(L('Sasisha', 'Apply'))}</button>
          </div>`;
          bar.hidden = false;
          $('editAmApply')?.addEventListener('click', () => {
            const ec = $('editCategory'), es = $('editSubCategory');
            if (ec) { ec.value = top.cat; ec.dispatchEvent(new Event('change', { bubbles: true })); }
            if (es && top.leaf) {
              if (![...es.options].some(o => o.value === top.leaf)) es.add(new Option(taxL(top.leaf), top.leaf));
              es.value = top.leaf; es.dispatchEvent(new Event('change', { bubbles: true }));
            }
            bar.className = 'skh-am-bar';
            const b = bar.querySelector('.skh-am-badge'); if (b) b.textContent = L('Imewekwa ✓', 'Applied ✓');
            $('editAmApply')?.remove();
          });
        }, 180);
      });
    }

    // 3. Service Form (#serviceForm)
    const servSearch = $('servTaxonomySearch');
    const servTitle = $('servHubTitle');
    const servGroup = $('servGroupType');
    const servCat = $('servHubCategory');
    const servSub = $('servHubSubCategory');

    const triggerSvcMatch = (text, forceAuto) => {
      const q = String(text || '').trim();
      if (q.length < 2) { lastSvcHits = []; renderSvcAutoMatchBar(false); return []; }
      const hits = matchServices(q, 5);
      lastSvcHits = hits;
      const top = hits[0];
      const shouldAuto = !!(top && (forceAuto || (top.confidence === 'high' && !svcManualLock && !window.__skhServiceEditState?.id)));
      if (shouldAuto) applyServiceMatch(top);
      renderSvcAutoMatchBar(shouldAuto);
      return hits;
    };

    if (servSearch && !servSearch.dataset.amBound) {
      servSearch.dataset.amBound = '1';
      let st = null;
      servSearch.addEventListener('input', () => {
        clearTimeout(st);
        st = setTimeout(() => { svcManualLock = false; triggerSvcMatch(servSearch.value, true); }, 130);
      });
    }
    if (servTitle && !servTitle.dataset.amBound) {
      servTitle.dataset.amBound = '1';
      let st2 = null;
      servTitle.addEventListener('input', () => {
        clearTimeout(st2);
        st2 = setTimeout(() => triggerSvcMatch(servTitle.value, false), 160);
      });
    }
    [servGroup, servCat, servSub].forEach(el => {
      if (el && !el.dataset.amLock) {
        el.dataset.amLock = '1';
        el.addEventListener('change', () => { if (el.value) svcManualLock = true; });
      }
    });

    // 4. Driver Registry Form (#deliveryForm)
    const delTitle = $('delTitle');
    if (delTitle && !delTitle.dataset.amBound) {
      delTitle.dataset.amBound = '1';
      let dt = null;
      delTitle.addEventListener('input', () => {
        clearTimeout(dt);
        dt = setTimeout(() => {
          const bar = $('delAutoMatchBar');
          const s = delTitle.value.trim();
          if (s.length < 2) { if (bar) { bar.hidden = true; bar.innerHTML = ''; } return; }
          const hit = DRIVER_VEHICLE_RULES.find(r => r.rx.test(s));
          if (!hit) { if (bar) { bar.hidden = true; bar.innerHTML = ''; } return; }
          const vs = $('delVehicleType');
          if (vs && [...vs.options].some(o => o.value === hit.vehicle)) vs.value = hit.vehicle;
          document.querySelectorAll('#deliveryForm .del-supported-service').forEach(cb => {
            if (hit.services.includes(cb.value)) cb.checked = true;
          });
          if (hit.vehicle === 'Refrigerated Truck') {
            const cc = document.querySelector('#deliveryForm .del-vehicle-feature[value="Cold Chain"]');
            if (cc) cc.checked = true;
          }
          if (bar) {
            const vLabel = vs?.options[vs.selectedIndex]?.textContent || hit.vehicle;
            const svcLabels = hit.services.map(sv => {
              const cb = document.querySelector(`#deliveryForm .del-supported-service[value="${CSS.escape(sv)}"]`);
              const lbl = cb?.closest('label');
              const span = lbl?.querySelector('[data-skh-sw], [data-skh-en]') || lbl;
              return (span ? span.textContent : sv).replace(/\s+/g, ' ').trim();
            });
            bar.className = 'skh-am-bar';
            bar.innerHTML = `<div class="skh-am-match"><span class="skh-am-badge">${esc(L('Imelinganishwa ✓', 'Auto-matched ✓'))}</span> ${esc(vLabel)} · ${esc(svcLabels.join(', '))}</div>`;
            bar.hidden = false;
          }
        }, 150);
      });
    }

    // 5. Transport Request Modal (#rideRequestModal)
    const rideIn = $('rideAutoMatchInput');
    const cargoName = $('cargoName');
    if (rideIn && !rideIn.dataset.amBound) {
      rideIn.dataset.amBound = '1';
      let rt = null;
      rideIn.addEventListener('input', () => {
        clearTimeout(rt);
        rt = setTimeout(() => {
          const val = rideIn.value.trim();
          const bar = $('rideAutoMatchBar');
          if (val.length < 2) { if (bar) { bar.hidden = true; bar.innerHTML = ''; } return; }
          const m = matchTransportTrip(val);
          if (m) applyTransportTripMatch(m, val);
          else if (bar) { bar.hidden = true; bar.innerHTML = ''; }
        }, 140);
      });
    }
    if (cargoName && !cargoName.dataset.amBound) {
      cargoName.dataset.amBound = '1';
      let ct = null;
      cargoName.addEventListener('input', () => {
        clearTimeout(ct);
        ct = setTimeout(() => {
          const val = cargoName.value.trim();
          if (val.length < 3) return;
          const m = matchTransportTrip(val);
          if (!m) return;
          if (m.fragile && $('isFragile')) $('isFragile').checked = true;
          if (m.liquid && $('isLiquid')) $('isLiquid').checked = true;
          const typeSel = $('rideReqType');
          if (typeSel && !typeSel.value && [...typeSel.options].some(o => o.value === m.vehicle)) {
            typeSel.value = m.vehicle;
          }
        }, 180);
      });
    }

    // 6. Dynamically injected #serviceRequestModal observer
    bindServiceRequestModal();
    const mo = new MutationObserver(() => { if ($('serviceRequestModal')) bindServiceRequestModal(); });
    if (document.body) mo.observe(document.body, { childList: true, subtree: false });

    // 7. Re-render cleanly on live SW ↔ EN switch (listen on BOTH document & window, deduplicated)
    let lastLangRefresh = '';
    const onLangChanged = () => {
      const cur = lang();
      if (lastLangRefresh === cur && window.__skhAmLangTimer) return;
      lastLangRefresh = cur;
      clearTimeout(window.__skhAmLangTimer);
      window.__skhAmLangTimer = setTimeout(() => { window.__skhAmLangTimer = null; }, 50);
      prodIndex = null;
      const run = () => {
        const c = $('prodCategory')?.value || '', s = $('prodSubCategory')?.value || '';
        if (c && s) {
          populateProductTypeSelect(c, s, $('prodTaxonomyProductTypeId')?.value, $('prodTaxonomyProductTypeLabel')?.value);
          renderQuickSpecs(c, s);
        }
        if (lastProdMatches.length) renderProdAutoMatchBar();
        // Refresh service form dropdown labels without losing selection
        const sg = $('servGroupType')?.value, sc = $('servHubCategory')?.value, ss = $('servHubSubCategory')?.value;
        if (sg && typeof window.updateHubCategories === 'function') {
          window.updateHubCategories();
          if (sc && $('servHubCategory')) {
            $('servHubCategory').value = sc;
            window.updateHubSubcategories();
            if (ss && $('servHubSubCategory')) {
              const prevVals = {};
              document.querySelectorAll('#hubServiceFiltersArea .hub-service-filter-input').forEach(i => { prevVals[i.dataset.filter] = i.value; });
              $('servHubSubCategory').value = ss;
              window.generateHubServiceFilters();
              document.querySelectorAll('#hubServiceFiltersArea .hub-service-filter-input').forEach(i => { if (prevVals[i.dataset.filter]) i.value = prevVals[i.dataset.filter]; });
            }
          }
        }
        if (lastSvcHits.length) renderSvcAutoMatchBar(true);
        if ($('serviceRequestModal')) populateServiceRequestCategories();
      };
      if (window.skhTaxonomyI18n && !window.skhTaxonomyI18n.ready()) {
        window.skhTaxonomyI18n.load().then(run).catch(run);
      } else {
        run();
      }
    };
    document.addEventListener('sokohai:languageChanged', onLangChanged);
    window.addEventListener('sokohai:languageChanged', onLangChanged);
  }

  // Expose testable pure API
  window.skhAutoMatch = {
    matchProducts,
    matchServices,
    matchTransportTrip,
    extractSpecsFromTitle,
    runProductAutoMatch,
    renderQuickSpecs,
    populateProductTypeSelect,
    populateServiceRequestCategories
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindAll, { once: true });
  else bindAll();
})();
