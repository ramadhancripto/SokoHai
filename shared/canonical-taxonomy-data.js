/* SokoHai Canonical Taxonomy Foundation — Phase 1A
 * Source: approved Master Global Taxonomy supplied by product owner.
 * This module is data-only. It is not wired into Product, Service, POS,
 * Inventory, Orders, Payment, Delivery, Search, AI, or Firestore behavior.
 */

const CATEGORY_REGISTRY = Object.freeze([
  [1, 'Chakula & Vinywaji', 'PRODUCT_DOMAIN'],
  [2, 'Kilimo & Inputs za Kilimo', 'PRODUCT_DOMAIN'],
  [3, 'Mazao & Biashara ya Kilimo', 'PRODUCT_DOMAIN'],
  [4, 'Mifugo', 'PRODUCT_DOMAIN'],
  [5, 'Uvuvi & Baharini', 'PRODUCT_DOMAIN'],
  [6, 'Misitu, Mbao & Bidhaa Asilia', 'PRODUCT_DOMAIN'],
  [7, 'Nguo & Mavazi', 'PRODUCT_DOMAIN'],
  [8, 'Urembo & Personal Care', 'PRODUCT_DOMAIN'],
  [9, 'Nyumba & Samani', 'PRODUCT_DOMAIN'],
  [10, 'Ujenzi & Hardware', 'PRODUCT_DOMAIN'],
  [11, 'Electronics & Appliances', 'PRODUCT_DOMAIN'],
  [12, 'Simu & Mawasiliano', 'PRODUCT_DOMAIN'],
  [13, 'Computers & IT', 'PRODUCT_DOMAIN'],
  [14, 'Magari & Vyombo', 'PRODUCT_DOMAIN'],
  [15, 'Vipuri & Accessories', 'PRODUCT_DOMAIN'],
  [16, 'Usafiri & Logistics', 'PRODUCT_DOMAIN'],
  [17, 'Huduma za Nyumbani', 'SERVICE_DOMAIN'],
  [18, 'Ufundi & Repair', 'SERVICE_DOMAIN'],
  [19, 'Afya & Bidhaa za Afya', 'SERVICE_DOMAIN'],
  [20, 'Elimu & Mafunzo', 'SERVICE_DOMAIN'],
  [21, 'Biashara & Professional Services', 'SERVICE_DOMAIN'],
  [22, 'Fedha & Insurance', 'SERVICE_DOMAIN'],
  [23, 'Ajira & Kazi', 'SERVICE_DOMAIN'],
  [24, 'Hotel, Malazi & Utalii', 'SERVICE_DOMAIN'],
  [25, 'Migahawa, Restaurants & Catering', 'SERVICE_DOMAIN'],
  [26, 'Burudani, Michezo & Events', 'SERVICE_DOMAIN'],
  [27, 'Sanaa & Ubunifu', 'PRODUCT_DOMAIN'],
  [28, 'Bidhaa za Jadi & Utamaduni', 'PRODUCT_DOMAIN'],
  [29, 'Harusi & Sherehe', 'PRODUCT_DOMAIN'],
  [30, 'Mama, Mtoto & Familia', 'PRODUCT_DOMAIN'],
  [31, 'Wanyama & Pets', 'PRODUCT_DOMAIN'],
  [32, 'Ofisi, Shule & Stationery', 'PRODUCT_DOMAIN'],
  [33, 'Viwanda & Mashine', 'PRODUCT_DOMAIN'],
  [34, 'Nishati & Umeme', 'PRODUCT_DOMAIN'],
  [35, 'Maji, Usafi & Mazingira', 'PRODUCT_DOMAIN'],
  [36, 'Usalama', 'PRODUCT_DOMAIN'],
  [37, 'Marketing, Media & Branding', 'PRODUCT_DOMAIN'],
  [38, 'Digital Products & Online Services', 'PRODUCT_DOMAIN'],
  [39, 'Used / Second-hand / Refurbished', 'OVERLAY'],
  [40, 'Wholesale / Bulk', 'OVERLAY'],
  [41, 'Import / Export / Cross-border', 'OVERLAY'],
  [42, 'Ardhi & Property', 'PROPERTY_DOMAIN'],
  [43, 'Madini, Mawe & Resources', 'MINERAL_RESOURCE_DOMAIN'],
  [44, 'OTHER / HAIPO HAPA', 'FALLBACK']
].map(([number, displayName, kind]) => Object.freeze({
  id: `CAT-${String(number).padStart(2, '0')}`,
  number,
  displayName,
  kind
})));

/* Only hierarchy explicitly supplied in the approved Master Taxonomy is
 * represented. Missing detail is intentionally absent, never invented. */
const BASE_PRODUCT_SUBCATEGORIES = Object.freeze({
  'CAT-01': [
    'Nafaka, Unga & Mikunde', 'Mboga & Fresh Produce', 'Matunda', 'Mizizi & Viazi',
    'Nyama', 'Samaki & Seafood', 'Maziwa & Dairy', 'Mayai',
    'Mafuta & Cooking Ingredients', 'Viungo', 'Vyakula Vilivyopikwa', 'Bakery',
    'Snacks & Sweets', 'Vinywaji', 'Local & Traditional Foods',
    'Food Ingredients', 'Food Packaging', 'Food Services'
  ],
  'CAT-02': [
    'Mbegu', 'Miche & Nursery', 'Mbolea', 'Dawa za Mimea & Crop Protection',
    'Zana za Kilimo', 'Mashine & Equipment za Kilimo', 'Umwagiliaji & Water Management',
    'Greenhouse & Controlled Farming', 'Soil & Land Preparation Inputs',
    'Farm Protection & Storage', 'Harvesting & Post-Harvest', 'Farm Supplies & Consumables',
    'Agricultural Technology', 'Organic & Sustainable Farming Inputs'
  ],
  'CAT-03': [
    'Nafaka', 'Mikunde & Pulses', 'Mizizi & Viazi', 'Mbegu za Mafuta / Oil Crops',
    'Horticulture — Mboga', 'Horticulture — Matunda', 'Kahawa', 'Chai', 'Korosho',
    'Pamba', 'Tumbaku', 'Mkonge / Sisal', 'Miwa & Sugar Crops', 'Kakao',
    'Nazi & Coconut Products', 'Karafuu & Spices Crops', 'Mazao ya Asili / Indigenous Crops',
    'Hay & Crop Residues', 'Mazao Yaliyokaushwa', 'Agricultural Bulk Commodities',
    'Grading, Sorting & Quality State', 'Agricultural Processing State'
  ],
  'CAT-04': [
    "Ng'ombe", 'Mbuzi', 'Kondoo', 'Nguruwe', 'Kuku', 'Bata, Bata Mzinga & Poultry nyingine',
    'Sungura', 'Nyuki & Ufugaji wa Nyuki', 'Maziwa', 'Mayai', 'Nyama', 'Ngozi, Hides & Skins',
    'Manure & Livestock By-products', 'Livestock Breeding', 'Livestock Trading / Bulk',
    'Livestock Equipment', 'Incubators & Poultry Equipment', 'Livestock Feed',
    'Animal Health Products', 'Livestock Services'
  ],
  'CAT-05': [
    'Samaki wa Maji Safi', 'Samaki wa Bahari', 'Dagaa & Small Fish', 'Kamba & Crustaceans',
    'Pweza, Chaza & Shellfish', 'Samaki Waliokaushwa', 'Frozen Fish & Seafood',
    'Fish Fillets & Cuts', 'Aquaculture', 'Fish Fingerlings & Juveniles', 'Fish Breeding & Hatchery',
    'Seaweed & Aquatic Plants', 'Pearl & Shell Products', 'Fishing Equipment',
    'Boats & Fishing Vessels', 'Aquaculture Equipment', 'Fish Feed & Aquaculture Inputs',
    'Fish Processing & Cold Chain Equipment', 'Fisheries Trade', 'Fish Landing / Source'
  ],
  'CAT-06': [
    'Miti & Magogo', 'Mbao / Sawn Timber', 'Poles & Posts', 'Plywood & Engineered Wood',
    'Veneer', 'Sawdust & Wood Residues', 'Firewood', 'Charcoal & Biomass Fuel', 'Bamboo',
    'Rattan, Canes & Reeds', 'Natural Fibres', 'Resins, Gums & Latex', 'Wild Fruits, Nuts & Seeds',
    'Mushrooms & Wild Foods', 'Medicinal Plants & Herbs', 'Natural Dyes & Aromatics',
    'Thatch & Natural Roofing Materials', 'Tree Seeds & Nursery Materials',
    'Forest Products Used for Construction', 'Forest & Wood Equipment', 'Forest Trade & Compliance'
  ],
  'CAT-07': [
    'Vitambaa', 'Kitenge & Khanga', 'Nguo za Kiume', 'Nguo za Kike', 'Nguo za Watoto',
    'Nguo za Watoto Wachanga', 'Nguo za Jadi & Kitamaduni', 'Nguo za Kazi & Uniform',
    'Sportswear & Activewear', 'Underwear & Sleepwear', 'Nguo za Sherehe & Occasion Wear',
    'Hijab & Modest Wear', 'Outerwear', 'Swimwear', 'Viatu', 'Mifuko & Fashion Accessories',
    'Textile Accessories & Trims', 'Tailoring Materials', 'Made-to-Measure / Custom Clothing',
    'Clothing Rental', 'Second-hand / Mitumba', 'Handmade / Local Made'
  ],
  'CAT-08': [
    'Skincare', 'Haircare', 'Hair Styling & Treatment Products', 'Makeup & Cosmetics',
    'Fragrance & Perfume', 'Bath & Body Care', 'Oral & Dental Personal Care', 'Nail Care',
    'Shaving & Grooming', "Men's Grooming", 'Feminine Personal Care', 'Baby Personal Care',
    'Deodorants & Antiperspirants', 'Sun Care', 'Beauty Tools & Equipment', 'Hair Extensions & Wigs',
    'Beauty Accessories & Consumables', 'Natural & Herbal Beauty Products', 'Beauty Packaging',
    'Professional Beauty Supplies', 'Beauty Services'
  ],
  'CAT-09': [
    'Samani', 'Living Room', 'Bedroom', 'Kitchen Furniture & Storage', 'Dining',
    'Office & Home Office', 'Bathroom Furniture', 'Outdoor & Garden Furniture',
    'Mattresses & Bedding', 'Curtains & Window Coverings', 'Rugs, Carpets & Mats', 'Home Décor',
    'Lighting & Decorative Lighting', 'Kitchenware & Tableware', 'Home Storage & Organization',
    'Household Textiles', 'Cleaning & Household Supplies', 'Home Safety & Utility Accessories',
    'Handmade & Traditional Home Products', 'Custom-Made Furniture', 'Home Sets',
    'Furniture/Household Trade & Custom Orders'
  ],
  'CAT-10': [
    'Cement, Lime & Binders', 'Sand, Aggregates & Fillers', 'Bricks, Blocks & Masonry',
    'Concrete Products', 'Steel & Reinforcement', 'Structural Steel & Metal Sections',
    'Roofing Materials', 'Timber for Construction', 'Boards & Panels', 'Doors, Windows & Frames',
    'Flooring & Wall Finishes', 'Paints, Coatings & Finishes', 'Waterproofing & Sealants',
    'Plumbing & Water Systems', 'Sanitaryware', 'Electrical Installation Materials',
    'Fasteners & Fixings', 'Hand Tools', 'Power Tools', 'Construction Equipment',
    'Safety & PPE', 'Building Chemicals & Additives', 'Fencing & Gates', 'Glass & Glazing',
    'Insulation & Ceiling Systems', 'Scaffolding & Formwork', 'General Hardware',
    'Bulk / Construction Trade'
  ],
  'CAT-11': [
    'TVs & Home Entertainment', 'Audio & Speakers', 'Cameras & Imaging', 'Home Appliances',
    'Kitchen Appliances', 'Cooling & Heating', 'Washing & Laundry', 'Personal Care Appliances',
    'Small Electrical Appliances', 'Power & Backup Devices', 'Batteries & Chargers',
    'Smart Home', 'Electronic Components', 'Cables, Adapters & Connectors', 'Gadgets & Accessories',
    'Office Electronics', 'Commercial Appliances', 'Professional / Industrial Electronics',
    'Replacement Electronic Parts'
  ],
  'CAT-12': [
    'Simu za Mkononi', 'Tablets & Mobile Computing', 'Simu za Kawaida / Feature Phones',
    'Smartphones', 'Foldable & Specialty Phones', 'Mobile Modems & MiFi', 'Routers',
    'Wi-Fi & Wireless Networking', 'Network Equipment', 'Antennas & Signal Equipment',
    'SIM & eSIM Related Products', 'Wearables & Communication Devices', 'GPS & Tracking Devices',
    'IoT & M2M', 'Communication Radios', 'Intercom & Communication Systems', 'Phone Accessories',
    'Mobile Power', 'Mobile Replacement Parts', 'Network Accessories'
  ],
  'CAT-13': [
    'Laptops', 'Desktop Computers', 'All-in-One Computers', 'Mini PCs', 'Workstations', 'Servers',
    'Thin Clients', 'Tablets/Hybrid Computers', 'Computer Components', 'CPUs & Processors',
    'Motherboards', 'RAM & Memory', 'Graphics Cards', 'Storage Devices', 'Power Supplies',
    'Computer Cases', 'Cooling Systems', 'Monitors & Displays', 'Keyboards & Mice', 'Printers',
    'Scanners', 'Projectors & Presentation', 'POS & Business Computing', 'UPS & Computer Power',
    'Network/IT Infrastructure', 'Cables & Adapters', 'External Accessories',
    'Servers & Data Center Equipment', 'Software & Licenses', 'Refurbished & Used IT',
    'IT Trade / Bulk / Custom Builds'
  ],
  'CAT-14': [
    'Magari Madogo', 'SUVs & 4x4', 'Pickups', 'Vans & Minibuses', 'Buses', 'Trucks',
    'Trailers & Semi-Trailers', 'Motorcycles', 'Tricycles', 'Electric Vehicles', 'Hybrid Vehicles',
    'Agricultural Vehicles', 'Construction & Special Vehicles', 'Emergency & Special Purpose Vehicles',
    'Recreational Vehicles', 'Commercial Vehicles', 'Boats & Watercraft', 'Vehicle Accessories',
    'Vehicle Equipment', 'Used Vehicles', 'Vehicle Trade / Import', 'Vehicle Rental / Sale Context'
  ],
  'CAT-15': [
    'Engine Parts', 'Transmission & Drivetrain', 'Fuel System', 'Air Intake & Exhaust',
    'Cooling System', 'Electrical & Ignition', 'Starting & Charging', 'Suspension', 'Steering',
    'Braking System', 'Wheels & Tyres', 'Body Parts', 'Interior Parts', 'Glass & Mirrors',
    'Lighting', 'HVAC / Air Conditioning', 'Filters', 'Lubrication', 'Exhaust & Emission',
    'EV & Hybrid Parts', 'Motorcycle Parts', 'Truck & Heavy Equipment Parts', 'Trailer Parts',
    'Marine/Boat Parts', 'Performance Parts', 'Safety Equipment', 'Vehicle Accessories',
    'Tools & Workshop Equipment', 'Consumables', 'Used / Salvaged Parts', 'OEM Parts',
    'Aftermarket Parts', 'Bulk / Trade Parts'
  ],
  'CAT-27': ['Michoro & Paintings', 'Sculptures & 3D Art', 'Photography Products', 'Posters & Prints', 'Handmade Creative Products', 'Beads, Jewellery & Artistic Accessories', 'Textile Art & Creative Fabric Products', 'Calligraphy & Typography Art', 'Cultural & Traditional Art Objects', 'Pottery, Ceramics & Artistic Clay Products', 'Wood Art & Carving', 'Metal Art', 'Glass Art', 'Leather Art & Craft', 'Paper & Book Art', 'Creative Gifts', 'Souvenirs & Collectibles', 'Art Materials — PRODUCTS', 'Frames & Display Products', 'Art Collections & Sets'],
  'CAT-28': ['Nguo za Jadi & Traditional Wear', 'Vikapu & Weaving Products', 'Traditional Pottery & Ceramics', 'Traditional Woodcraft', 'Masks & Ceremonial Objects', 'Traditional Jewellery & Ornaments', 'Traditional Musical Instruments', 'Traditional Household Products', 'Traditional Kitchen & Utensils', 'Traditional Agricultural & Rural Tools', 'Traditional Hunting/Fishing Craft Objects', 'Traditional Food Products', 'Traditional Beauty & Personal-care Products', 'Indigenous Natural Craft Products', 'Traditional Textiles & Handwoven Fabrics', 'Traditional Leather Craft', 'Traditional Footwear', 'Traditional Toys & Cultural Children’s Products', 'Traditional Decorative & Heritage Products', 'Traditional & Cultural Gift Products', 'Cultural Souvenirs', 'Collectible & Heritage Items'],
  'CAT-29': ['Wedding Dresses & Bridal Wear', 'Groom Wear', 'Bridesmaids & Wedding Party Wear', 'Wedding Veils & Head Accessories', 'Wedding Jewellery & Accessories', 'Wedding Shoes', 'Wedding Invitations & Stationery', 'Wedding Gift Products', 'Wedding Décor Products', 'Balloons & Balloon Products', 'Party Decorations', 'Birthday Products', 'Graduation Products', 'Baby Shower Products', 'Baby Celebration Products', 'Religious Celebration Products', 'Seasonal Celebration Products', 'Party Tableware', 'Cake & Dessert Decoration Products', 'Party Favors & Guest Gifts', 'Gift Packaging', 'Event Lighting Products', 'Event Signs & Boards', 'Party Costumes & Props', 'Wedding & Party Furniture — PRODUCTS', 'Event Equipment — PRODUCTS', 'Custom Event Products', 'Event Bundles / Sets'],
  'CAT-30': ['Maternity Wear', 'Maternity Support Products', 'Maternity Accessories', 'Baby Clothing — Newborn', 'Children’s Clothing', 'Baby Shoes & Footwear', 'Baby Diapers', 'Changing Products', 'Baby Wipes & Hygiene', 'Baby Bath Products', 'Baby Feeding Products', 'Breastfeeding Products', 'Baby Food Storage & Preparation', 'Nursery & Sleeping Products', 'Baby Furniture', 'Strollers & Prams', 'Baby Car Seats', 'Baby Carriers', 'Baby Safety Products', 'Baby Monitors', 'Baby Toys & Development Products', 'Baby Books & Learning Materials', 'Children’s School Products', 'Family Travel Products', 'Family Care & Household Products', 'Baby & Children’s Gifts', 'Maternity & Baby Bags'],
  'CAT-31': ['Pets / Companion Animals', 'Pet Food', 'Dog Food', 'Cat Food', 'Rabbit & Small-Animal Food', 'Bird Food', 'Fish & Aquarium Animals', 'Aquarium Fish Food', 'Pet Treats', 'Pet Supplements', 'Pet Bowls & Feeding Equipment', 'Pet Beds & Sleeping Products', 'Kennels, Cages & Enclosures', 'Pet Carriers & Travel', 'Collars, Leashes & Harnesses', 'Pet Identification Products', 'Pet Grooming Products', 'Pet Hygiene Products', 'Pet Toys', 'Cat Scratching & Climbing Products', 'Pet Clothing & Accessories', 'Pet Furniture', 'Pet Safety Products', 'Pet Health Products — NON-MEDICINE', 'Pet Waste Management', 'Pet Travel & Outdoor Products', 'Aquarium Equipment', 'Aquarium Décor', 'Pet Breeding / Reproductive Products', 'Animal Housing & Farm-Pet Products', 'Pet Gift Products', 'Pet Product Bundles'],
  'CAT-32': ['Paper & Paper Products', 'Writing Instruments', 'Pencils & Drawing Instruments', 'Erasers & Correction Products', 'Sharpeners', 'Notebooks & Exercise Books', 'Registers & Business Books', 'Files & Folders', 'Filing & Archive Products', 'Desk Accessories', 'Staplers & Staples', 'Scissors & Cutting Tools', 'Rulers & Measuring Tools', 'Geometry & Mathematical Sets', 'School Bags & Cases', 'Lunch & School Containers', 'Classroom Products', 'Whiteboards & Writing Boards', 'Educational Materials', 'Books & Educational Publications', 'Art & Craft Supplies', 'Printer & Copier Consumables', 'Labels & Identification', 'Packaging & Mailing Stationery', 'Calendars, Diaries & Planners', 'Stamps & Stamp Products', 'ID, Card & Badge Products', 'Office & School Consumables', 'Custom Printed Stationery'],
  'CAT-33': ['Industrial Machinery', 'Production Machinery', 'Food Processing Machinery', 'Grain & Crop Processing Machinery', 'Oil Processing Machinery', 'Textile & Garment Machinery', 'Woodworking Machinery', 'Metalworking Machinery', 'Welding Equipment', 'Machine Tools', 'Dies, Moulds & Tooling', 'Pumps', 'Compressors & Air Equipment', 'Boilers & Steam Equipment', 'Industrial Mixers', 'Industrial Ovens & Dryers', 'Industrial Cooling & Refrigeration Equipment', 'Material Handling Equipment', 'Lifting Equipment', 'Conveyors', 'Plastic & Rubber Processing Machinery', 'Printing & Industrial Finishing Machinery', 'Mining & Mineral Processing Equipment', 'Recycling & Waste Processing Machinery', 'Industrial Cleaning Equipment', 'Workshop Machinery', 'Machine Components', 'Industrial Consumables', 'Used Industrial Machinery', 'Refurbished Machinery', 'Attachments'],
  'CAT-34': ['Solar Energy Products', 'Solar PV Modules', 'Solar Inverters', 'Solar Charge Controllers', 'Solar Batteries & Energy Storage', 'Battery Packs & Energy Storage Systems', 'Solar Kits', 'Solar Mounting & Installation Products', 'Solar Cables & Connectors', 'Solar Lighting', 'Solar Water Heating', 'Solar Water Pumping', 'Generators', 'Generator Components', 'Inverters & Backup Power', 'UPS Systems', 'Portable Power Stations', 'Batteries — General', 'Battery Chargers', 'Electrical Distribution Equipment', 'Circuit Protection', 'Switches & Sockets', 'Transformers', 'Voltage Regulators & Stabilizers', 'Cables & Wires', 'Cable Accessories', 'Earthing & Lightning Protection', 'Lighting Products', 'Electric Motors', 'Motor Controllers & Drives', 'EV Charging Equipment', 'Energy Monitoring Equipment', 'Power Quality Equipment', 'Electrical Test Equipment', 'Smart Energy Products', 'Industrial / Commercial Energy Systems', 'Energy-Related Consumables'],
  'CAT-35': ['Water Storage', 'Water Tanks', 'Water Containers', 'Water Collection Products', 'Rainwater Harvesting Systems', 'Water Pipes & Tubing', 'Pipe Fittings', 'Water Valves', 'Water Pumps', 'Water Pressure Equipment', 'Water Filtration', 'Water Purification', 'Water Treatment Products', 'Water Disinfection Products', 'Water Testing Products', 'Drinking Water Products', 'Water Dispensers & Coolers', 'Sanitation Products', 'Toilets & Toilet Products', 'Handwashing Products', 'Hygiene & Cleaning Products', 'Cleaning Chemicals', 'Waste Bins & Containers', 'Waste Sorting & Recycling', 'Composting Products', 'Waste Processing Equipment', 'Wastewater & Septic Products', 'Drainage Products', 'Environmental Monitoring Products', 'Air Quality Products', 'Eco-Friendly Products', 'Biodegradable & Compostable Products', 'Environmental Protection Products', 'Water & Environment Kits'],
  'CAT-36': ['Physical Locks', 'Door Locks', 'Smart Locks', 'Safes & Strongboxes', 'Access Control', 'Access Credentials', 'CCTV & Video Surveillance', 'Security Camera Profile', 'DVR / NVR', 'Surveillance Storage', 'CCTV Accessories', 'Alarm Systems', 'Intrusion Sensors', 'Sirens & Warning Devices', 'Panic & Emergency Buttons', 'Intercom & Entry Communication', 'Video Doorbells', 'Security Lighting', 'Security Mirrors', 'Perimeter Security', 'Bollards', 'Vehicle Security', 'GPS Tracking', 'Personal Security Products', 'Identification & Access Products', 'Security Storage', 'Security Accessories & Consumables'],
  'CAT-37': ['Printed Marketing Materials', 'Business Cards', 'Flyers & Leaflets', 'Brochures & Catalogues', 'Posters', 'Large Format Printing Products', 'Roll-up Banners', 'Flags & Branded Flags', 'Signboards', 'Shop Signs', 'Illuminated Signs', 'Labels & Stickers', 'Barcode & QR Products', 'Window & Glass Branding', 'Promotional Merchandise', 'Branded Clothing', 'Branded Bags', 'Promotional Bottles & Mugs', 'Pens & Promotional Stationery', 'Display Stands', 'Exhibition Products', 'POS Marketing Products', 'Packaging Branding', 'Branded Boxes', 'Branded Tape', 'Promotional Gifts', 'Media Production Equipment', 'Photography Equipment', 'Video Equipment', 'Audio Recording Equipment', 'Studio Lighting', 'Projectors & Presentation Products', 'Outdoor Advertising Hardware'],
  'CAT-38': ['Software', 'Mobile Apps', 'Desktop Software', 'Web Applications', 'SaaS Products', 'Software License', 'Activation Keys & Digital Codes', 'Digital Content', 'E-books', 'Digital Courses', 'Educational Digital Products', 'Digital Business Templates', 'Spreadsheet Products', 'Digital Design Assets', 'Fonts', 'Icons', 'Stock Photography', 'Digital Media', 'Digital Games', 'Digital Gift Products', 'Digital Memberships', 'Digital Community Access', 'APIs & Developer Products', 'API Access', 'Plugins & Extensions', 'Themes', 'Digital Data Products', 'Digital Reports', 'Digital Maps & Geographic Data'],
  'CAT-42': ['Viwanja', 'Ardhi ya Kilimo', 'Ardhi ya Makazi', 'Ardhi ya Biashara', 'Ardhi ya Viwanda', 'Ardhi ya Ufugaji', 'Ardhi ya Misitu / Asili', 'Ardhi ya Taasisi / Community', 'Nyumba', 'Apartments', 'Vyumba / Rooms', 'Villas', 'Townhouses', 'Commercial Buildings', 'Offices', 'Shops / Retail Spaces', 'Warehouses', 'Workshops', 'Industrial Properties', 'Farms', 'Ranches', 'Hotels / Lodges', 'Guest Houses', 'Rental Properties', 'Property for Sale', 'Property for Lease', 'Property for Rent', 'Property Development', 'Property Projects', 'Property Investment Opportunities'],
  'CAT-43': ['Metallic Minerals', 'Precious Metals', 'Gemstones', 'Industrial Minerals', 'Construction Minerals', 'Energy Minerals', 'Strategic / Critical Minerals', 'Rare Earth Elements & Minerals', 'Ores', 'Mineral Concentrates', 'Processed Minerals', 'Refined Minerals & Metals', 'Mineral Salts', 'Dimension Stone', 'Aggregates & Stone Materials', 'Sand, Gravel & Clay', 'Mineral By-products', 'Mineral Samples & Specimens', 'Gem Rough', 'Cut & Polished Gemstones', 'Mineral Trade Products']
});
const _skipEnrichment = Boolean(typeof process !== 'undefined' && process.env && process.env.SKH_TAXONOMY_SKIP_OWNER_BRANCHES);
const _ENRICH = _skipEnrichment ? { EXTRA_SUBCATEGORIES: {}, EXTRA_PRODUCT_TYPES: {}, CATEGORY_LOWER_LEVEL_PROFILES: {} } : require('./canonical-taxonomy-enrichment.js');
const _subNorm = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const PRODUCT_SUBCATEGORIES = Object.freeze(Object.fromEntries(
  [...new Set([...Object.keys(BASE_PRODUCT_SUBCATEGORIES), ...Object.keys(_ENRICH.EXTRA_SUBCATEGORIES || {})])]
    .sort()
    .map(cid => {
      const base = BASE_PRODUCT_SUBCATEGORIES[cid] || [];
      const seen = new Set(base.map(_subNorm));
      const extras = (_ENRICH.EXTRA_SUBCATEGORIES?.[cid] || []).filter(s => { const k = _subNorm(s); if (!k || seen.has(k)) return false; seen.add(k); return true; });
      return [cid, Object.freeze([...base, ...extras])];
    })
));

/* Approved product-definition authority. The category registry above remains the
 * identity authority; these definitions add the reusable Product → Attribute →
 * Option → Filter → Feature → Variant/Compliance contract from the approved
 * Category 01–44 specification. Service domains remain intentionally absent. */
const PROFILE_LIBRARY = Object.freeze({
  identity: ['Brand', 'Model', 'Product Type', 'Part Number', 'Origin', 'Condition'],
  commerce: ['Price', 'Availability', 'Quantity', 'Unit', 'Packaging', 'Package Size', 'Minimum Order Quantity', 'Trade Mode'],
  physical: ['Material', 'Color', 'Size', 'Length', 'Width', 'Height', 'Weight', 'Volume', 'Capacity'],
  food: ['Variety', 'Species', 'Grade', 'Quality', 'Freshness', 'Ripeness', 'Processing', 'Organic', 'Expiry'],
  agriculture: ['Crop', 'Crop Variety', 'Seed Type', 'Maturity Period', 'Yield Potential', 'Disease Resistance', 'Certification', 'Treatment', 'Application Method'],
  machine: ['Equipment Type', 'Model', 'Power', 'Voltage', 'Fuel Type', 'Capacity', 'Flow Rate', 'Pressure', 'Working Width', 'Condition', 'Warranty'],
  digital: ['Format', 'Version', 'Platform', 'License Type', 'Duration', 'Users', 'Devices', 'Downloadable', 'Access Duration'],
  property: ['Property Type', 'Land Use', 'Transaction Type', 'Location', 'Area', 'Bedrooms', 'Bathrooms', 'Availability', 'Documentation', 'Verification'],
  mineral: ['Mineral Type', 'Processing State', 'Grade', 'Purity', 'Assay', 'Weight', 'Origin', 'Provenance', 'Certification'],
  overlays: ['Condition', 'Commercial Mode', 'Trade Operation', 'Country of Origin', 'Destination', 'MOQ', 'Trade Unit']
});
/* Generic branch-level classification model. A category may have more than one
 * context without duplicating either taxonomy engine. CAT-19 is the first
 * approved dual-context category; other categories remain unchanged. */
const CATEGORY_CLASSIFICATIONS = Object.freeze({
  'CAT-19': Object.freeze({
    contexts: Object.freeze(['PRODUCT', 'SERVICE']),
    productBranches: Object.freeze([
      'Dawa na Medicinal Products', 'Medical Devices', 'Medical Consumables',
      'First Aid & Emergency Products', 'Personal Health & Wellness Products',
      'Dental Products', 'Vision & Eye-care Products', 'Hearing & Assistive Devices',
      'Maternal & Reproductive Health Products', 'Baby Health Products',
      'Veterinary Health Products', 'Health Supplements & Nutrition Products',
      'Hospital & Clinical Equipment', 'Laboratory Products & Equipment',
      'Health Storage & Cold-chain Products', 'Health Packaging',
      'Used / Refurbished Medical Equipment'
    ]),
    serviceBranches: Object.freeze([])
  })
});

const branchDefinition = (productTypes, attributes, options = {}, filters = [], features = [], variantRule = { mode: 'UNSPECIFIED', candidates: [] }, complianceProfile) => ({ definitionState: 'EXPLICIT_BRANCH_DEFINITION', productTypes, attributes, options, filters, features, variantRule, ...(complianceProfile ? { complianceProfile } : {}) });
const partialBranchDefinition = () => Object.freeze({ definitionState: 'SPECIFIED_BUT_INCOMPLETE', status: 'PARTIAL', productTypes: [], attributes: [], options: {}, filters: [], features: [], variantRule: { mode: 'UNSPECIFIED', candidates: [] }, allowedUnits: {}, sellingUnit: 'UNSPECIFIED', stockUnit: 'UNSPECIFIED', displayUnit: 'UNSPECIFIED', measurementUnit: 'UNSPECIFIED', complianceProfile: null });
const partialBranches = names => Object.freeze(Object.fromEntries(names.map(name => [name, partialBranchDefinition()])));
const BASE_PRODUCT_TYPE_DEFINITIONS = Object.freeze({
  'CAT-04': Object.freeze({
    "Ng'ombe": branchDefinition(['Ng\'ombe wa nyama','Ng\'ombe wa maziwa','Ng\'ombe wa mchanganyiko','Ng\'ombe wa kazi','Ng\'ombe wa kuzalisha','Ng\'ombe wa kunenepesha','Ndama','Ng\'ombe wazima','Ng\'ombe wa asili','Ng\'ombe improved/exotic','Breeding bulls','Heifers'], ['Breed','Sex','Age','Life Stage','Purpose','Weight','Body Condition','Health Status','Vaccination Status','Pregnancy Status','Lactation Status','Milk Yield','Origin','Identification','Ear Tag','Registration','Breeding Status'], { Sex: ['Male','Female'], 'Life Stage': ['Calf','Young','Heifer','Adult','Bull','Cow'], Purpose: ['Beef','Dairy','Dual purpose','Breeding','Draft/work'] }, ['Species','Breed','Purpose','Age','Sex','Weight','Location','Price','Health','Vaccination'], ['Breeding stock','Meat production','Dairy','Draft/work']),
    'Mbuzi': branchDefinition(['Mbuzi wa nyama','Mbuzi wa maziwa','Mbuzi wa kuzalisha','Mbuzi wa asili','Improved goats','Breeding buck','Doe','Kids','Fattening goats'], ['Breed','Sex','Age','Weight','Purpose','Health','Vaccination','Pregnancy','Lactation','Origin','Identification'], {}, ['Breed','Sex','Age','Purpose','Weight','Location','Price'], ['Breeding stock','Meat production','Dairy']),
    'Kondoo': branchDefinition(['Sheep for meat','Breeding sheep','Rams','Ewes','Lambs','Local breeds','Improved breeds'], ['Breed','Sex','Age','Weight','Purpose','Health','Vaccination','Pregnancy','Origin','Identification'], {}, ['Breed','Sex','Age','Purpose','Weight','Location','Price']),
    'Nguruwe': branchDefinition(['Piglets','Growers','Sows','Boars','Fattening pigs','Breeding pigs'], ['Breed','Sex','Age','Weight','Growth Stage','Breeding Status','Pregnancy','Health Status','Vaccination','Origin','Identification'], {}, ['Breed','Sex','Age','Growth Stage','Purpose','Weight','Location','Price']),
    'Kuku': branchDefinition(['Kuku wa nyama','Kuku wa mayai','Kuku wa kienyeji','Broilers','Layers','Dual-purpose','Breeding chickens','Cocks','Hens','Chicks','Pullets','Cockerels'], ['Breed','Type','Sex','Age','Life Stage','Purpose','Weight','Vaccination','Health','Production Stage','Egg Production','Origin','Quantity'], { 'Life Stage': ['Day-old chick','Chick','Grower','Pullet/Cockerel','Adult'] }, ['Breed','Type','Age','Purpose','Production Stage','Quantity','Location','Price']),
    'Bata, Bata Mzinga & Poultry nyingine': branchDefinition(['Bata','Bata mzinga','Kanga','Guinea fowl','Quail','Geese','Pigeons','Other poultry'], ['Species','Breed','Sex','Age','Purpose','Weight','Health','Vaccination','Quantity','Origin'], {}, ['Species','Breed','Age','Purpose','Quantity','Location','Price']),
    'Sungura': branchDefinition(['Meat rabbits','Breeding rabbits','Does','Bucks','Kits','Growers'], ['Breed','Sex','Age','Weight','Purpose','Breeding status','Health','Quantity'], {}, ['Breed','Sex','Age','Purpose','Quantity','Location','Price']),
    'Nyuki & Ufugaji wa Nyuki': branchDefinition(['Bee colonies','Queen bees','Bee packages','Bee nuclei','Beehives','Hive frames','Beeswax','Honey','Propolis','Royal jelly','Pollen'], ['Colony Strength','Queen Status','Hive Type','Colony Age','Honey Type','Floral Source','Region','Harvest Season','Raw/Processed','Grade','Moisture','Weight','Packaging','Origin'], {}, ['Product Type','Species','Region','Processing','Weight','Location','Price']),
    'Maziwa': branchDefinition(['Cow milk','Goat milk','Sheep milk','Camel milk','Fresh milk','Raw milk','Pasteurized milk','Fermented milk','Milk products'], ['Animal Source','Milk Type','Fat Content','Processing','Freshness','Volume','Packaging','Expiry','Origin','Brand'], { Processing: ['Raw','Fresh','Pasteurized','UHT','Fermented'] }, ['Milk Type','Animal Source','Processing','Freshness','Volume','Brand','Price']),
    'Mayai': branchDefinition(['Chicken eggs','Duck eggs','Quail eggs','Guinea fowl eggs','Other eggs'], ['Species','Size','Grade','Freshness','Production System','Quantity','Packaging','Origin'], { Size: ['Small','Medium','Large','Extra Large'], Packaging: ['6','12','18','30','Tray','Bulk'] }, ['Species','Size','Freshness','Packaging','Quantity','Location','Price']),
    'Nyama': branchDefinition(['Beef','Goat meat','Mutton','Pork','Chicken','Duck','Turkey','Rabbit','Other livestock meat'], ['Animal Source','Cut','Fresh/Frozen','Grade','Weight','Packaging','Origin','Processing','Bone-in/Boneless','Fat Level'], { Cut: ['Whole carcass','Half carcass','Quarter','Steak','Fillet','Ribs','Minced','Brisket','Shank','Offal','Other'] }, ['Animal Source','Cut','Fresh/Frozen','Grade','Weight','Location','Price']),
    'Ngozi, Hides & Skins': branchDefinition(['Cattle hides','Goat skins','Sheep skins','Processed hides','Raw hides','Leather raw materials'], ['Animal Source','Size','Grade','Condition','Processing','Tanning State','Weight','Origin'], { Processing: ['Raw','Salted','Dried','Treated','Tanned'] }, ['Animal Source','Grade','Processing','Weight','Origin','Price']),
    'Manure & Livestock By-products': branchDefinition(['Cow manure','Goat manure','Sheep manure','Chicken manure','Pig manure','Compost','Bone meal','Blood meal','Other livestock by-products'], ['Source Animal','Processing','Moisture','Nutrient Content','Weight','Packaging','Organic','Origin'], {}, ['Source Animal','Processing','Organic','Weight','Location','Price']),
    'Livestock Equipment': branchDefinition(['Feeders','Drinkers','Milking machines','Milk cans','Milk tanks','Animal weighing scales','Cages','Poultry houses','Brooders','Incubators','Egg trays','Egg handling equipment','Animal pens','Fencing','Water troughs','Hay racks','Livestock transport equipment','Beekeeping equipment'], ['Equipment Type','Material','Capacity','Size','Power','Voltage','Brand','Model','Condition','Compatibility','Warranty'], {}, ['Equipment Type','Capacity','Brand','Condition','Price','Location']),
    'Livestock Feed': branchDefinition(['Hay','Silage','Maize bran','Wheat bran','Dairy feed','Broiler feed','Layer feed','Pig feed','Goat feed','Mineral supplements','Premixes'], ['Target Animal','Animal Stage','Feed Type','Protein %','Energy','Ingredients','Weight','Packaging','Brand','Purpose'], {}, ['Target Animal','Life Stage','Feed Type','Weight','Brand','Price','Location'], ['Animal Feed'], [], 'ANIMAL_FEED_CONDITIONAL'),
    'Animal Health Products': branchDefinition(['Veterinary medicines','Vaccination-related products','Veterinary consumables','Animal diagnostic kits','Syringes/needles','Animal health equipment','Deworming products','Animal wound-care products','Veterinary supplements'], ['Animal Type','Product Type','Usage','Brand','Pack Size','Prescription/Restriction status','Manufacturer','Batch/Lot','Expiry'], {}, ['Animal Type','Product Type','Usage','Brand','Condition','Price'], ['Regulated'], [], 'HEALTH_PRODUCT_CONDITIONAL'),
    ...partialBranches(['Incubators & Poultry Equipment'])
  }),
  'CAT-05': Object.freeze({
    'Samaki wa Maji Safi': branchDefinition(['Sato / Tilapia','Kambale / African Catfish','Sangara','Perege','Samaki wa Ziwa Victoria','Samaki wa Ziwa Tanganyika','Samaki wa Ziwa Nyasa','Samaki wa mito','Samaki wa mabwawa','Freshwater fish wengine'], ['Species','Scientific Name','Local Name','Origin','Water Body','Capture/Farmed','Breed','Size','Weight','Grade','Freshness','Catch Date','Harvest Date','Processing','Packaging','Quantity','Unit'], { 'Capture/Farmed': ['Capture','Farmed'] }, ['Species','Capture/Farmed','Size','Freshness','Origin','Location','Price']),
    'Samaki wa Bahari': branchDefinition(['Changu','Tafi','Tuna','Kingfish','Snapper','Grouper','Parrotfish','Rabbitfish','Emperor','Mackerel','Sardines','Shark','Ray','Marine fish wengine'], ['Species','Scientific Name','Size','Weight','Fishing Method','Catch Area','Catch Date','Freshness','Grade','Processing','Packaging','Origin'], { 'Fishing Method': ['Hook & line','Net','Trap','Longline','Other permitted method'] }, ['Species','Size','Freshness','Fishing Method','Origin','Price']),
    'Dagaa & Small Fish': branchDefinition(['Dagaa wa Ziwa','Sardines','Small pelagic fish','Anchovy-type fish','Small dried fish','Small fish wengine'], ['Species','Water Body','Fresh/Dried','Grade','Size','Drying Method','Moisture','Weight','Packaging','Origin'], {}, ['Species','Fresh/Dried','Grade','Size','Weight','Origin','Price']),
    'Kamba & Crustaceans': branchDefinition(['Prawns','Shrimp','Lobster','Crabs','Freshwater prawns','Crustaceans wengine'], ['Species','Capture/Farmed','Size','Weight','Grade','Fresh/Frozen','Origin','Processing','Packaging'], {}, ['Species','Capture/Farmed','Size','Fresh/Frozen','Grade','Price']),
    'Pweza, Chaza & Shellfish': branchDefinition(['Octopus','Oysters','Mussels','Cockles','Clams','Shellfish wengine'], ['Species','Capture/Farmed','Size','Freshness','Weight','Grade','Processing','Origin','Packaging'], {}, ['Species','Capture/Farmed','Freshness','Size','Price']),
    'Samaki Waliokaushwa': branchDefinition(['Dagaa dried','Sardines dried','Tilapia dried','Catfish dried','Small fish dried','Marine fish dried','Smoked fish'], ['Species','Drying Method','Smoking','Moisture','Grade','Size','Weight','Packaging','Origin'], { 'Processing State': ['Sun dried','Smoked','Salted','Dried','Dried & salted'] }, ['Species','Processing','Moisture','Grade','Weight','Price']),
    'Frozen Fish & Seafood': branchDefinition(['Frozen whole fish','Frozen fillets','Frozen prawns','Frozen octopus','Frozen squid','Frozen lobster','Frozen crab','Frozen seafood mix'], ['Species','Cut','Frozen State','Net Weight','Glazing','Grade','Origin','Packaging','Storage Temperature','Expiry'], {}, ['Species','Cut','Grade','Storage Temperature','Price']),
    'Fish Fillets & Cuts': branchDefinition(['Whole fish','Fillet','Steak','Head','Tail','Fish portions','Minced fish','Fish offal'], ['Species','Cut','Bone-in','Boneless','Skin-on','Skinless','Fresh/Frozen','Weight','Packaging'], {}, ['Species','Cut','Fresh/Frozen','Weight','Price']),
    'Aquaculture': branchDefinition(['Tilapia','Catfish','Trout','Milkfish','Mullet','Prawns','Crabs','Oysters','Seaweed','Other farmed aquatic organisms'], ['Species','Farm Type','Water Type','Production System','Stocking Density','Age','Average Weight','Quantity','Farm Location','Harvest Date','Feed Type','Water Parameters','Certification'], { 'Production System': ['Pond','Cage','Tank','Raceway','Sea cage','Marine farm','Other'] }, ['Species','Water Type','Production System','Age','Quantity','Location','Price']),
    'Fish Fingerlings & Juveniles': branchDefinition(['Tilapia fingerlings','Catfish fingerlings','Trout fingerlings','Marine fish juveniles','Prawn juveniles','Crab juveniles','Other aquatic juveniles'], ['Species','Strain','Age','Size','Average Weight','Quantity','Sex/Monosex','Source','Hatchery','Health status','Certification'], {}, ['Species','Age','Size','Quantity','Hatchery','Health','Price']),
    'Fish Breeding & Hatchery': branchDefinition(['Broodstock','Breeding fish','Fish eggs','Fingerlings','Hatchery equipment','Hatchery supplies'], ['Species','Breed/Strain','Sex','Age','Breeding status','Source','Hatchery','Quantity','Health status'], {}, ['Species','Age','Breeding status','Quantity','Hatchery','Price']),
    'Seaweed & Aquatic Plants': branchDefinition(['Fresh seaweed','Dried seaweed','Seaweed seedlings','Seaweed farming materials','Other aquatic plants'], ['Species','Strain','Fresh/Dried','Quality','Moisture','Origin','Harvest Date','Weight','Packaging','Processing'], {}, ['Species','Fresh/Dried','Quality','Origin','Weight','Price']),
    'Pearl & Shell Products': branchDefinition(['Pearl oysters','Pearls','Oyster shells','Shell raw material','Shell crafts raw material'], ['Species','Size','Quality','Color','Origin','Cultured/Wild','Processing'], {}, ['Species','Quality','Origin','Price']),
    'Fishing Equipment': branchDefinition(['Fishing nets','Hooks','Fishing lines','Traps','Fishing rods','Reels','Floats','Sinkers','Baskets','Fish traps','Fish cages','Fishing knives/tools','Cool boxes','Fish crates','Life jackets','Fishing lights','Navigation equipment'], ['Equipment Type','Material','Size','Length','Mesh Size','Capacity','Brand','Model','Condition','Target Species','Water Type'], {}, ['Equipment Type','Mesh Size','Length','Target Species','Condition','Price']),
    'Boats & Fishing Vessels': branchDefinition(['Fishing boat','Canoe','Fiberglass boat','Wooden boat','Boat engine','Outboard motor','Boat accessories'], ['Boat Type','Material','Length','Width','Capacity','Engine Type','Engine Power','Fuel Type','Year','Condition','Registration','Safety Equipment'], {}, ['Boat Type','Material','Capacity','Condition','Location','Price']),
    'Aquaculture Equipment': branchDefinition(['Fish tanks','Fish cages','Pond liners','Aerators','Water pumps','Water filters','Feeders','Fish graders','Hatchery tanks','Incubation equipment','Water testing equipment','Oxygen equipment'], ['Equipment Type','Capacity','Material','Power','Voltage','Flow Rate','Oxygen Capacity','Brand','Model','Condition','Warranty'], {}, ['Equipment Type','Capacity','Power','Condition','Price']),
    'Fish Feed & Aquaculture Inputs': branchDefinition(['Fish feed','Fingerling feed','Grower feed','Finisher feed','Broodstock feed','Artemia','Feed additives','Aquaculture supplements'], ['Target Species','Life Stage','Feed Type','Protein %','Pellet Size','Weight','Packaging','Brand','Ingredients'], {}, ['Target Species','Life Stage','Feed Type','Protein','Weight','Brand','Price'], ['Aquaculture input'], [], 'ANIMAL_FEED_CONDITIONAL'),
    ...partialBranches(['Fish Processing & Cold Chain Equipment'])
  }),
  'CAT-06': Object.freeze({
    'Miti & Magogo': branchDefinition(['Round logs','Tree trunks','Saw logs','Pulpwood','Poles raw','Firewood logs','Plantation logs','Hardwood logs','Softwood logs'], ['Species','Scientific Name','Local Name','Origin','Forest Type','Plantation/Natural','Tree Age','Log Length','Diameter','Volume','Moisture','Grade','Quality','Treatment','Certification','Quantity','Unit'], {}, ['Species','Origin','Grade','Moisture','Length','Diameter','Price']),
    'Mbao / Sawn Timber': branchDefinition(['Timber planks','Boards','Battens','Beams','Rafters','Flooring timber','Structural timber','Hardwood timber','Softwood timber'], ['Species','Grade','Thickness','Width','Length','Moisture','Surface','Treatment','Planed/Unplaned','Kiln Dried/Air Dried','Origin','Certification'], { Surface: ['Rough sawn','Planed','Sanded'], Drying: ['Fresh','Air dried','Kiln dried'], Treatment: ['Untreated','Treated'] }, ['Species','Grade','Thickness','Width','Length','Drying','Treatment','Price']),
    'Poles & Posts': branchDefinition(['Building poles','Fence posts','Utility poles','Transmission poles','Farm poles','Treated poles','Untreated poles','Round poles','Split poles'], ['Species','Diameter','Length','Treatment','Strength Class','Grade','Moisture','Usage','Origin'], {}, ['Purpose','Species','Length','Diameter','Treatment','Price']),
    'Plywood & Engineered Wood': branchDefinition(['Plywood','MDF','HDF','Fibreboard','Particle board','OSB','Blockboard','Finger-jointed boards','Laminated wood','Engineered timber'], ['Product Type','Wood Species','Core Type','Thickness','Width','Length','Grade','Surface','Moisture Resistance','Fire Resistance','Application','Brand','Certification'], {}, ['Product Type','Thickness','Width','Length','Grade','Application','Price']),
    'Veneer': branchDefinition(['Natural veneer','Reconstituted veneer','Decorative veneer','Wood veneer sheets'], ['Species','Pattern','Thickness','Sheet Size','Finish','Grade','Color','Origin'], {}, ['Species','Thickness','Finish','Grade','Price']),
    'Sawdust & Wood Residues': branchDefinition(['Sawdust','Wood chips','Wood shavings','Bark','Wood offcuts','Wood waste','Biomass residues'], ['Wood Species','Particle Size','Moisture','Clean/Contaminated','Weight','Packaging','Intended Use'], {}, ['Species','Particle Size','Moisture','Intended Use','Price']),
    'Firewood': branchDefinition(['Firewood logs','Split firewood','Bundled firewood','Cooking firewood','Dry firewood'], ['Species','Moisture','Length','Diameter','Weight','Volume','Dryness','Packaging','Origin'], {}, ['Species','Dry','Weight','Volume','Bulk','Location','Price']),
    'Charcoal & Biomass Fuel': branchDefinition(['Charcoal','Hardwood charcoal','Briquettes','Biomass briquettes','Wood pellets','Biomass pellets'], ['Source Material','Species','Production Method','Fixed Carbon','Ash Content','Moisture','Heat Value','Piece Size','Weight','Packaging','Origin'], {}, ['Source Material','Production Method','Moisture','Weight','Price']),
    'Bamboo': branchDefinition(['Raw bamboo poles','Bamboo culms','Bamboo sticks','Bamboo splits','Bamboo boards','Bamboo panels','Bamboo flooring','Bamboo charcoal','Bamboo fibre','Bamboo craft material'], ['Species','Diameter','Length','Wall Thickness','Age','Treatment','Drying','Grade','Origin'], {}, ['Species','Diameter','Length','Treatment','Price']),
    'Rattan, Canes & Reeds': branchDefinition(['Rattan cane','Rattan poles','Cane','Reeds','Woven cane material','Raw weaving material'], ['Species','Diameter','Length','Flexibility','Dryness','Treatment','Grade','Weight','Origin'], {}, ['Species','Diameter','Length','Dryness','Price']),
    'Natural Fibres': branchDefinition(['Sisal fibre','Coconut fibre','Palm fibre','Bark fibre','Raffia','Natural weaving fibre','Other forest fibres'], ['Fibre Type','Source','Length','Grade','Color','Processing','Moisture','Weight','Packaging'], {}, ['Fibre Type','Grade','Processing','Weight','Price']),
    'Resins, Gums & Latex': branchDefinition(['Pine resin','Gum arabic','Natural gums','Latex','Tree sap','Frankincense','Myrrh','Natural resin products'], ['Source Species','Type','Grade','Purity','Processing','Origin','Color','Moisture','Weight','Packaging'], {}, ['Type','Grade','Purity','Processing','Origin','Price']),
    'Wild Fruits, Nuts & Seeds': branchDefinition(['Baobab fruit','Baobab powder','Wild berries','Wild fruits','Forest nuts','Wild seeds','Tamarind','Indigenous fruits','Other forest foods'], ['Species','Local Name','Origin','Harvest Season','Fresh/Dried','Processing','Grade','Weight','Packaging','Organic/Wild Harvested'], {}, ['Species','Fresh/Dried','Origin','Grade','Organic','Price']),
    'Mushrooms & Wild Foods': branchDefinition(['Fresh mushrooms','Dried mushrooms','Wild mushrooms','Edible fungi','Wild vegetables','Wild leaves','Forest food products'], ['Species','Edible Status','Fresh/Dried','Origin','Harvest Date','Processing','Weight','Packaging'], {}, ['Species','Fresh/Dried','Origin','Harvest Date','Price']),
    'Medicinal Plants & Herbs': branchDefinition(['Medicinal leaves','Roots','Bark','Seeds','Flowers','Herbal plants','Dried herbs','Aromatic plants','Traditional medicine raw materials'], ['Plant Species','Local Name','Plant Part','Fresh/Dried','Origin','Harvest Method','Processing','Weight','Packaging','Traditional Use'], {}, ['Plant Species','Plant Part','Fresh/Dried','Origin','Price'], ['Traditional use'], [], 'HEALTH_PRODUCT_CONDITIONAL'),
    'Natural Dyes & Aromatics': branchDefinition(['Natural dyes','Plant pigments','Bark dyes','Natural fragrance materials','Essential-oil raw materials','Aromatic resins','Incense materials'], ['Source Plant','Color','Extraction Method','Purity','Form','Weight','Packaging','Origin'], {}, ['Source Plant','Color','Purity','Form','Price']),
    'Thatch & Natural Roofing Materials': branchDefinition(['Grass thatch','Palm leaves','Coconut leaves','Reed roofing','Bamboo roofing material','Natural roofing bundles'], ['Material','Length','Dryness','Treatment','Bundle Size','Coverage Area','Origin'], {}, ['Material','Length','Dryness','Coverage Area','Price']),
    'Tree Seeds & Nursery Materials': branchDefinition(['Tree seeds','Forest tree seedlings','Bamboo seedlings','Nursery seedlings','Propagation materials'], ['Species','Variety','Source','Germination','Age','Height','Container','Certification','Quantity'], {}, ['Species','Variety','Germination','Age','Quantity','Price']),
    'Forest Products Used for Construction': branchDefinition(['Timber','Poles','Bamboo','Roofing material','Wood panels','Boards','Structural wood','Natural building materials'], ['Material Type','Species','Grade','Treatment','Dimensions','Moisture','Origin','Certification','Intended Use'], {}, ['Material Type','Species','Grade','Treatment','Price']),
    'Forest & Wood Equipment': branchDefinition(['Chainsaws','Sawmills','Portable sawmills','Wood splitters','Wood chippers','Log loaders','Wood dryers/kilns','Wood treatment equipment','Woodworking machinery','Resin tapping equipment','Bamboo processing machines'], ['Equipment Type','Brand','Model','Power','Fuel','Capacity','Cutting Capacity','Condition','Year','Warranty'], {}, ['Equipment Type','Brand','Power','Capacity','Condition','Price'], ['Industrial Grade'], [], 'MACHINERY_SAFETY_CONDITIONAL')
  }),
  'CAT-01': {
    'Mboga & Fresh Produce': { productTypes: ['Nyanya', 'Vitunguu', 'Karoti', 'Kabichi'], attributes: ['Variety','Grade','Freshness','Origin','Farming Method','Packaging','Weight','Unit','Organic'], options: { Size: ['Small','Medium','Large'], Freshness: ['Fresh','Mature','Processing Grade'] }, filters: ['Price','Distance','Availability','Brand','Variety','Origin','Grade','Fresh','Organic','Packaging','Weight'], features: ['Organic','Locally grown','Fresh'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Packaging','Weight'], requireSkuPriceStockIdentity: true } },
    'Matunda': { productTypes: ['Ndizi','Maembe','Parachichi','Machungwa','Papai'], attributes: ['Variety','Ripeness','Size','Grade','Origin','Organic','Season','Packaging','Weight','Unit'], options: { Ripeness: ['Green','Ready','Ripe'], Variety: ['Hass','Fuerte','Local'] }, filters: ['Price','Distance','Availability','Variety','Origin','Ripeness','Organic','Weight'], features: ['Organic','Seasonal'], variantRule: { mode: 'OPTIONAL', candidates: ['Variety','Ripeness','Size','Packaging'] } },
    'Nafaka, Unga & Mikunde': { productTypes: ['Mahindi','Mchele','Ngano','Mtama','Unga wa Mahindi','Unga wa Ngano','Maharage','Dengu','Choroko'], attributes: ['Variety','Origin','Grade','Processing','Packaging','Weight','Unit','Organic','Condition'], options: { Processing: ['Whole','Milled','Flour','Polished','Unpolished','Parboiled'], Packaging: ['Loose','Sack','Bag','Bottle','Container'], Unit: ['Kg','Gram','Debe','Gunia','Tani'] }, filters: ['Price','Distance','Availability','Brand','Variety','Origin','Grade','Processing','Organic','Packaging','Weight'], features: ['Organic','Wholesale','Retail'], variantRule: { mode: 'OPTIONAL', candidates: ['Weight','Packaging'], sellingUnitMayReplaceVariant: true } },
    ...partialBranches(['Mizizi & Viazi','Nyama','Samaki & Seafood','Maziwa & Dairy','Mayai','Mafuta & Cooking Ingredients','Viungo','Vyakula Vilivyopikwa','Bakery','Snacks & Sweets','Vinywaji','Local & Traditional Foods','Food Ingredients','Food Packaging']),
    "Mizizi & Viazi": {"definitionState":"SPECIFIED_BUT_INCOMPLETE","status":"PARTIAL","productTypes":["Potatoes","Cassava","Sweet potatoes","Yams","Taro"],"attributes":["Crop Type"],"options":{},"filters":["Crop Type"],"features":[],"variantRule":{"mode":"UNSPECIFIED","candidates":[]},"allowedUnits":{},"sellingUnit":"UNSPECIFIED","stockUnit":"UNSPECIFIED","displayUnit":"UNSPECIFIED","measurementUnit":"UNSPECIFIED","complianceProfile":null,"description":"Edible starchy roots and tubers for human consumption; cited CPC group excludes roots primarily for feed or sugar production and those classified as vegetables.","fieldEvidenceVerified":true,"sourceEvidence":{"document":"UN CPC Version 2.1 (2015)","url":"https://unstats.un.org/unsd/classifications/unsdclassifications/cpcv21.pdf","pdfPages":[171],"sections":["015","01510","01520","01530","01540","01550"],"reviewed":"2026-09-30","scope":"Product meaning and informational characteristics only; not variant or selling-unit authority"},"mediaRequirements":{"required":false,"product":{"min":0},"evidence":"UNSPECIFIED"},"remainingEvidence":["Buyer-selectable behavior","Selling-unit guidance","Complete leaf breadth"]},
    "Nyama": {"definitionState":"SPECIFIED_BUT_INCOMPLETE","status":"PARTIAL","productTypes":["Beef","Goat meat","Mutton","Pork","Chicken meat","Duck meat","Turkey meat"],"attributes":["Animal Source","Preservation State"],"options":{},"filters":["Animal Source","Preservation State"],"features":[],"variantRule":{"mode":"UNSPECIFIED","candidates":[]},"allowedUnits":{},"sellingUnit":"UNSPECIFIED","stockUnit":"UNSPECIFIED","displayUnit":"UNSPECIFIED","measurementUnit":"UNSPECIFIED","complianceProfile":null,"description":"Meat from mammals or poultry; cited subclasses distinguish animal source and fresh/chilled/frozen states. This amendment does not establish a complete cuts/offal/processed-meat ontology.","fieldEvidenceVerified":true,"sourceEvidence":{"document":"UN CPC Version 2.1 (2015)","url":"https://unstats.un.org/unsd/classifications/unsdclassifications/cpcv21.pdf","pdfPages":[212,213,215,216,217],"sections":["2111","2112","2113","2114","2115","2116"],"reviewed":"2026-09-30","scope":"Product meaning and informational characteristics only; not variant or selling-unit authority"},"mediaRequirements":{"required":false,"product":{"min":0},"evidence":"UNSPECIFIED"},"remainingEvidence":["Buyer-selectable behavior","Selling-unit guidance","Complete leaf breadth"]},
    "Mayai": {"definitionState":"SPECIFIED_BUT_INCOMPLETE","status":"PARTIAL","productTypes":["Hen eggs","Other bird eggs"],"attributes":["Bird Species","Preservation State"],"options":{},"filters":["Bird Species","Preservation State"],"features":[],"variantRule":{"mode":"UNSPECIFIED","candidates":[]},"allowedUnits":{},"sellingUnit":"UNSPECIFIED","stockUnit":"UNSPECIFIED","displayUnit":"UNSPECIFIED","measurementUnit":"UNSPECIFIED","complianceProfile":null,"description":"Bird eggs intended as food; references distinguish fresh in-shell eggs and preserved/cooked in-shell eggs. Hatching eggs are not automatically food products.","fieldEvidenceVerified":true,"sourceEvidence":{"document":"UN CPC Version 2.1 (2015)","url":"https://unstats.un.org/unsd/classifications/unsdclassifications/cpcv21.pdf","pdfPages":[184,247],"sections":["023","22300"],"reviewed":"2026-09-30","scope":"Product meaning and informational characteristics only; not variant or selling-unit authority"},"mediaRequirements":{"required":false,"product":{"min":0},"evidence":"UNSPECIFIED"},"remainingEvidence":["Buyer-selectable behavior","Selling-unit guidance","Complete leaf breadth"]}
  },
  'CAT-02': {
    'Mbegu': { productTypes: ['Mbegu za Mahindi','Mbegu za Mpunga','Mbegu za Mboga','Mbegu za Matunda','Mbegu za Malisho'], attributes: ['Crop Type','Variety','Seed Type','Hybrid/Open Pollinated','Maturity Period','Planting Season','Yield Potential','Disease Resistance','Drought Tolerance','Germination Rate','Origin','Certification','Treatment','Package Size','Quantity','Unit','Brand'], options: { 'Seed Type': ['Hybrid','OPV','Local','Improved','Certified'], 'Package Size': ['10g','50g','100g','500g','1kg','2kg','5kg','10kg','25kg','50kg','Custom'] }, filters: ['Price','Distance','Availability','Brand','Crop','Variety','Maturity','Package Size','Certification','Drought Tolerance','Location'], features: ['Certified seed','Drought tolerant','Early maturity','Disease resistant','High yield'], variantRule: { mode: 'OPTIONAL', candidates: ['Package Size'], nonVariantAttributes: ['Hybrid/Open Pollinated','Drought Tolerance'] }, complianceProfile: 'AGRICULTURAL_REGULATED_CONDITIONAL' },
    'Mbolea': { productTypes: ['Urea','DAP','CAN','NPK','TSP','MOP','Organic Fertilizer','Compost','Manure','Liquid Fertilizer'], attributes: ['Fertilizer Type','NPK Ratio','Nutrient Composition','Form','Application Method','Crop','Soil Type','Brand','Package Size','Weight','Origin','Certification'], options: { Form: ['Granular','Powder','Liquid','Crystal','Pellet'], Application: ['Basal','Top dressing','Foliar','Fertigation','Soil amendment'] }, filters: ['Price','Brand','Fertilizer Type','NPK Ratio','Crop','Soil Type','Package Size','Organic','Location'], features: ['Organic','Fast release','Slow release','Crop-specific'], variantRule: { mode: 'OPTIONAL', candidates: ['Package Size','Weight'] }, complianceProfile: 'AGRICULTURAL_REGULATED_CONDITIONAL' },
    'Dawa za Mimea & Crop Protection': { productTypes: ['Insecticides','Herbicides','Fungicides','Nematicides','Seed Treatment','Biological Pest Control'], attributes: ['Product Type','Active Ingredient','Target Pest','Target Crop','Formulation','Concentration','Application Method','Application Rate','Brand','Package Size','Certification','Origin'], options: { Formulation: ['EC','SC','WP','WG','SL','GR','Other'] }, filters: ['Price','Brand','Active Ingredient','Target Crop','Target Pest','Formulation','Certification','Location'], features: ['Broad spectrum','Selective','Biological','Preventive','Curative'], variantRule: { mode: 'OPTIONAL', candidates: ['Package Size'], nonVariantAttributes: ['Active Ingredient','Concentration'] }, complianceProfile: 'AGRICULTURAL_CHEMICAL_CONDITIONAL' },
    ...partialBranches(['Miche & Nursery','Zana za Kilimo','Mashine & Equipment za Kilimo','Umwagiliaji & Water Management','Greenhouse & Controlled Farming','Soil & Land Preparation Inputs','Farm Protection & Storage','Harvesting & Post-Harvest','Farm Supplies & Consumables','Agricultural Technology','Organic & Sustainable Farming Inputs'])
  },
  'CAT-03': { default: { productTypes: ['Mahindi','Mchele','Maharage','Korosho','Kahawa','Chai','Nyanya','Parachichi'], attributes: ['Crop','Variety','Origin','Region','Harvest Date','Harvest Season','Crop Year','Grade','Quality','Moisture','Purity','Processing State','Storage Condition','Organic','Weight','Quantity','Unit','Packaging','Minimum Order Quantity'], options: { 'Processing State': ['Raw','Cleaned','Dried','Sorted','Graded','Processed','Packaged'], Grade: ['Grade A','Grade B','Grade C','Standard','Premium','Industrial','Export Grade'] }, filters: ['Crop','Variety','Location','Price','Quantity','Grade','Quality','Moisture','Harvest Date','Organic','Wholesale','Bulk','Export'], features: ['Fresh','Organic','Wholesale','Bulk','Export'], variantRule: { mode: 'OPTIONAL', candidates: ['Grade','Package Size','Weight'], tradeModeIsNotVariant: true } } },
  'CAT-07': { Viatu: {"status":"PARTIAL","definitionState":"EXPLICIT_BRANCH_DEFINITION","coverage":"MANUFACTURER_EXAMPLE_ONLY","productTypes":["Golf Shoe"],"attributes":["Material"],"options":{"Color":[],"Size":[]},"filters":[],"features":["Breathable","Waterproof"],"additionalInfo":[],"suggestedUnits":[],"sellingUnit":"UNSPECIFIED","variantRule":{"mode":"OPTIONAL","candidates":["Color","Size"],"automaticEnable":false,"evidenceScope":"Observed purchasable model variations; not mandatory for every shoe"},"sourceEvidence":{"record":"docs/taxonomy/final/evidence/viatu-source.md","url":"https://www.nike.com/t/air-max-270-g-golf-shoe-GVHWZK","reviewed":"2026-09-30","fieldSections":{"productTypes":"Golf Shoe heading","Material":"breathable mesh","Color":"colorway links","Size":"Select Size","Breathable":"Flexible and Breathable","Waterproof":"Clean and Dry"},"unresolved":["Complete footwear type coverage","Additional attribute coverage","Selling unit","Media guidance","Filter recommendations","Additional information"]}}, default: { productTypes: ['T-Shirt','Shirt','Dress','Trousers','Kitenge','Khanga','Sneakers','School Uniform'], attributes: ['Garment Type','Gender','Age Group','Size','Size System','Fit','Style','Pattern','Color','Material','Fabric Type','Closure','Brand','Condition','Production Method'], options: { Size: ['XS','S','M','L','XL','2XL','Custom'], Color: ['Black','White','Red','Blue','Green','Yellow','Brown','Grey','Multicolor'], 'Size System': ['Letter','EU','UK','US','Numeric'] }, filters: ['Size','Color','Gender','Material','Fit','Brand','Condition','Price','Distance','Availability'], features: ['Customizable','Made-to-measure','Ready-made','Handmade','Stretch','Breathable'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color'], configurationFields: ['Name','Number','Logo'] } } },
  'CAT-08': { default: { productTypes: ['Face Wash','Body Lotion','Shampoo','Foundation','Lipstick','Perfume','Sunscreen','Hair Dryer'], attributes: ['Product Type','Brand','Target','Skin Type','Hair Type','Form','Texture','Finish','Shade','Color','Fragrance','Ingredients','INCI Ingredients','Volume','Weight','Pack Quantity','Batch/Lot','Manufacture Date','Expiry Date','Origin','Certification'], options: { 'Skin Type': ['Normal','Dry','Oily','Combination','Sensitive','All Skin Types'], Finish: ['Matte','Satin','Dewy','Shimmer','Glossy'] }, filters: ['Product Type','Skin Type','Hair Type','Shade','Brand','Price','Size','Volume','Availability','Distance'], features: ['Natural','Plant-based','Herbal','Organic Certified','Customizable'], variantRule: { mode: 'OPTIONAL', candidates: ['Shade','Color','Volume','Pack Size'], claimIsNotVariant: true }, complianceProfile: 'COSMETIC_CONDITIONAL' } },
  'CAT-09': { default: { productTypes: ['Sofa','Table','Chair','Wardrobe','Bed','Mattress','Curtains','Rug','Kitchenware'], attributes: ['Furniture Type','Material','Material Species','Color','Finish','Style','Length','Width','Height','Depth','Capacity','Seats','Doors','Drawers','Assembly','Condition','Brand','Warranty','Custom Made'], options: { Material: ['Wood','Metal','Plastic','Glass','Bamboo','Rattan','Leather','Fabric','Mixed'], Style: ['Modern','Minimalist','Traditional','Rustic','Industrial','Classic','Contemporary'] }, filters: ['Type','Material','Color','Style','Condition','Dimensions','Price','Location','Availability','Custom-made'], features: ['Modular','Foldable','Adjustable','Handmade','Customizable'], variantRule: { mode: 'OPTIONAL', candidates: ['Configuration','Size','Color'], customMeasurementsAreConfiguration: true } } },
  'CAT-10': { default: { productTypes: ['Cement','Building Sand','Reinforcement Bars','Roofing Sheet','PVC Pipe','Tiles','Door','Paint','Hammer','Drill'], attributes: ['Product Type','Material','Brand','Model','Grade','Standard','Certification','Length','Width','Height','Diameter','Thickness','Area','Volume','Weight','Capacity','Strength','Pressure Rating','Color','Finish','Profile','Application','Compatibility','Condition','Warranty','Package Size','MOQ'], options: { Unit: ['kg','ton','m³','piece','bag','truck','sheet','roll'], Profile: ['Corrugated','Box','Tile'], Finish: ['Matt','Gloss'] }, filters: ['Brand','Type','Strength','Package','Profile','Gauge','Length','Color','Diameter','Pressure','Condition','Price','Location'], features: ['Water Resistant','Corrosion Resistant','Indoor','Outdoor','Bulk','Wholesale'], variantRule: { mode: 'OPTIONAL', candidates: ['Diameter','Length','Thickness','Color','Profile'], sellingUnitIsNotVariant: true }, complianceProfile: 'CONSTRUCTION_REGULATED_CONDITIONAL' } },
  'CAT-11': { default: { productTypes: ['Smart TV','Bluetooth Speaker','Refrigerator','Washing Machine','Blender','Hair Dryer','Printer'], attributes: ['Brand','Model','Product Type','Screen Size','Resolution','Capacity','Power','Voltage','Frequency','Energy Rating','Storage','RAM','Connectivity','Compatibility','Condition','Battery Health','Serial Number','Warranty'], options: { Connectivity: ['Bluetooth','Wi-Fi','USB','HDMI','Ethernet'], Condition: ['New','Open Box','Used','Refurbished','For Parts'] }, filters: ['Brand','Model','Screen Size','Resolution','Capacity','Power','Energy Rating','Condition','Warranty','Price','Location'], features: ['Smart','Inverter','Bluetooth','Wi-Fi','Energy Efficient'], variantRule: { mode: 'OPTIONAL', candidates: ['Configuration','Color','Storage','RAM'], modelIsIdentity: true }, complianceProfile: 'ELECTRICAL_APPLIANCE_CONDITIONAL' } },
  'CAT-12': { default: { productTypes: ['Smartphone','Feature Phone','Tablet','Router','Modem','GPS Tracker','Walkie-Talkie','Smartwatch'], attributes: ['Brand','Model','Model Number','Operating System','OS Version','RAM','Storage','Screen Size','Resolution','Processor','Network Generation','SIM Type','SIM Count','Physical SIM','eSIM','Frequency Bands','Network Compatibility','Wi-Fi','Bluetooth','NFC','GPS','USB','Battery Capacity','Battery Health','Charging','Color','Condition','Warranty','Type Approval','IMEI'], options: { 'Network Generation': ['2G','3G','4G','5G'], 'SIM Type': ['Mini SIM','Micro SIM','Nano SIM','eSIM'] }, filters: ['Brand','Model','Storage','RAM','Screen Size','5G','SIM','eSIM','Condition','Warranty','Price','Location'], features: ['5G','eSIM','Fast Charging','Water Resistant','GPS','Wi-Fi'], variantRule: { mode: 'OPTIONAL', candidates: ['RAM','Storage','Color'], physicalIdentityFields: ['IMEI','Serial Number'], modelIsIdentity: true }, complianceProfile: 'COMMUNICATION_TYPE_APPROVAL_CONDITIONAL' } },
  'CAT-13': { default: { productTypes: ['Laptop','Desktop Computer','Workstation','Server','RAM','SSD','Graphics Card','Monitor','Keyboard','Printer'], attributes: ['Brand','Model','Model Number','Part Number','CPU','CPU Family','Generation','Cores','Threads','RAM','RAM Type','RAM Capacity','RAM Speed','GPU','VRAM','Storage Type','Storage Capacity','Interface','Form Factor','Display Size','Resolution','Refresh Rate','Operating System','Ports','Compatibility','Condition','Battery Health','Serial Number','Warranty'], options: { 'Storage Type': ['HDD','SATA SSD','NVMe SSD'], 'RAM Type': ['DDR3','DDR4','DDR5','LPDDR4','LPDDR5'] }, filters: ['Brand','Processor','Generation','RAM','Storage','GPU','Screen Size','Resolution','Condition','Battery Health','Warranty','Price'], features: ['Touchscreen','Backlit Keyboard','Wi-Fi','Bluetooth','Refurbished'], variantRule: { mode: 'OPTIONAL', candidates: ['CPU','RAM','Storage','GPU','Color'], physicalIdentityFields: ['Serial Number','Asset Tag'] }, complianceProfile: 'IT_EQUIPMENT_CONDITIONAL' } },
  'CAT-14': { default: { productTypes: ['Sedan','SUV','Pickup','Bus','Truck','Motorcycle','Trailer','Boat','Electric Vehicle'], attributes: ['Make','Model','Model Year','Trim','Vehicle Type','Body Type','Fuel','Engine','Displacement','Power','Transmission','Drive Type','Seats','Doors','Payload','Mileage','Operating Hours','Color','Tyre Size','Condition','Service History','Warranty','VIN','Chassis Number','Registration Status'], options: { Fuel: ['Petrol','Diesel','Hybrid','Electric','CNG'], Transmission: ['Manual','Automatic','CVT','DCT'], 'Drive Type': ['FWD','RWD','AWD','4WD'] }, filters: ['Make','Model','Year','Price','Location','Fuel','Transmission','Mileage','Condition','Seats','Color'], features: ['ABS','Airbags','GPS','Air Conditioning','Sunroof','4WD'], variantRule: { mode: 'OPTIONAL', candidates: ['Trim','Configuration','Color'], physicalIdentityFields: ['VIN','Chassis Number'] }, complianceProfile: 'VEHICLE_DOCUMENT_CONDITIONAL' } },
  'CAT-15': { default: { productTypes: ['Brake Pad','Oil Filter','Shock Absorber','Battery','Headlight','Tyre','Clutch Kit','Engine Part'], attributes: ['Part Type','Part Number','Manufacturer Part Number','OEM Number','Brand','OEM/Aftermarket','Vehicle Make','Vehicle Model','Generation','Year From','Year To','Trim','Engine Code','Transmission','Position','Axle','Side','Material','Dimensions','Voltage','Capacity','Condition','Test Status','Warranty','Package Quantity','Unit','Compatibility'], options: { 'OEM/Aftermarket': ['Genuine OEM','OEM Equivalent','Aftermarket','Reconditioned','Remanufactured','Used'], Position: ['Front','Rear','Front Left','Front Right','Rear Left','Rear Right'] }, filters: ['Make','Model','Year','Engine','Position','Part Type','Part Number','OEM','Aftermarket','Condition','Price','Location'], features: ['Safety Critical','Tested','Original','Compatible'], variantRule: { mode: 'OPTIONAL', candidates: ['Position','Package Quantity'], fitmentIsRelationship: true }, complianceProfile: 'VEHICLE_PARTS_CONDITIONAL' } },
  'CAT-19': { default: { productTypes: ['Tablets','Capsules','Syrups','Medical Device','Medical Consumable','First Aid Kit','Health Supplement','Laboratory Equipment'], attributes: ['Product Type','Generic Name','Brand','Active Ingredient','Strength','Dosage Form','Route','Pack Size','Unit','Manufacturer','Batch/Lot','Manufacture Date','Expiry Date','Registration Number','Prescription Status','Storage Condition','Model','Intended Use','Measurement Range','Accuracy','Sterile','Disposable','Warranty','Serial Number'], options: { 'Dosage Form': ['Tablet','Capsule','Syrup','Cream','Ointment','Drops','Injection'], Condition: ['New','Used','Refurbished'] }, filters: ['Product Type','Brand','Active Ingredient','Strength','Size','Intended Use','Condition','Price','Location'], features: ['Sterile','Disposable','Reusable','Regulated'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Pack Size','Configuration'], batchAndExpiryAreLotFields: true }, complianceProfile: 'HEALTH_PRODUCT_CONDITIONAL' } },
  'CAT-27': { default: { productTypes: ['Painting','Sculpture','Photo Print','Poster','Handmade Creative Product','Jewellery','Pottery','Wood Carving','Leather Art','Art Material'], attributes: ['Art Type','Medium','Subject','Style','Technique','Artist','Material','Dimensions','Color','Original/Reproduction','Edition','Edition Number','Year Created','Condition','Production Method'], options: { 'Original/Reproduction': ['Original','Reproduction','Limited Edition'], 'Production Method': ['Handmade','Printed','Machine-made'] }, filters: ['Product Type','Price','Artist','Material','Technique','Style','Color','Origin','Handmade','Original','Condition'], features: ['Handmade','Signed by artist','Limited Edition','One-of-a-kind','Customizable','Made in Tanzania'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Edition','Frame'], customTextIsConfiguration: true } } },
  'CAT-28': { default: { productTypes: ['Kanga','Basket','Traditional Pottery','Traditional Woodcraft','Mask','Traditional Jewellery','Traditional Musical Instrument','Traditional Household Product','Traditional Footwear','Cultural Souvenir'], attributes: ['Product Type','Material','Plant/Fibre Source','Technique','Pattern','Motif','Color','Size','Dimensions','Weight','Capacity','Handmade','Origin','Region','Artisan','Cultural Context','Authenticity','Replica/Original','Documentation','Condition'], filters: ['Product Type','Region','Origin','Material','Technique','Artisan','Handmade','Traditional','Condition','Price'], features: ['Traditional Craft','Handmade','Locally Made','Heritage Inspired','Made in Tanzania'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color','Pattern'], authenticityRequiresEvidence: true } } },
  'CAT-29': { default: { productTypes: ['Wedding Dress','Invitation','Balloon','Party Decoration','Cake Topper','Gift Product','Event Sign','Party Tableware'], attributes: ['Event Context','Product Type','Theme','Color','Material','Size','Dimensions','Quantity','Packaging','Personalization','Condition','Made-to-order'], options: { 'Event Context': ['Wedding','Birthday','Graduation','Baby Shower','Religious','Anniversary','Other'] }, filters: ['Event Type','Product Type','Price','Color','Theme','Material','Size','Customizable','Availability'], features: ['Personalized','Customizable','Ready to Ship','Made to Order','Reusable','Gift Ready'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color','Theme'], customTextIsConfiguration: true } } },
  'CAT-30': { default: { productTypes: ['Maternity Wear','Baby Clothing','Baby Diaper','Baby Feeding Product','Stroller','Baby Car Seat','Baby Toy','Nursery Product'], attributes: ['Product Type','Age Group','Size','Size System','Gender/Target','Material','Color','Pattern','Capacity','Weight Capacity','Safety Features','Compatibility','Pack Size','Pieces','Batch/Lot','Expiry','Condition','Brand'], options: { 'Age Group': ['Newborn','Infant','Toddler','Child','Teen'], 'Size System': ['Age-based','Numeric','Letter','Measurement'] }, filters: ['Age Group','Product Type','Target','Price','Brand','Size','Material','Color','Condition','Availability'], features: ['Newborn Suitable','Nursing Friendly','Foldable','Portable','Washable','Reusable','Waterproof','Adjustable'], variantRule: { mode: 'OPTIONAL', candidates: ['Age/Size','Color','Pack Size'], safetyClaimsRequireEvidence: true }, complianceProfile: 'CHILD_PRODUCT_CONDITIONAL' } },
  'CAT-31': { default: { productTypes: ['Dog','Cat','Pet Food','Pet Bed','Kennel','Collar','Pet Toy','Aquarium','Pet Grooming Product'], attributes: ['Animal Type','Species','Breed','Life Stage','Product Type','Food Type','Ingredients','Material','Dimensions','Weight','Capacity','Size','Color','Pack Size','Batch/Lot','Expiry','Power','Battery','Connectivity','Condition','Brand'], options: { 'Life Stage': ['Puppy','Kitten','Adult','Senior'], 'Condition': ['New','Used','Refurbished'] }, filters: ['Animal','Species','Breed','Life Stage','Product Type','Price','Brand','Size','Material','Condition','Availability'], features: ['Adjustable','Portable','Foldable','Washable','Waterproof','Reflective','GPS Enabled','Interactive'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color','Pack Size'], liveAnimalIsIndividualEntity: true }, complianceProfile: 'ANIMAL_FEED_CONDITIONAL' } },
  'CAT-32': { default: { productTypes: ['A4 Paper','Ballpoint Pen','Notebook','Register','File','School Bag','Whiteboard','Textbook','Printer Toner','Custom Printed Stationery'], attributes: ['Product Type','Brand','Model','Part Number','ISBN','Paper Type','Size','GSM','Thickness','Finish','Color','Sheet Count','Page Count','Binding','Ink Type','Tip Size','Compatibility','Pack Quantity','Unit','Condition'], options: { 'Paper Size': ['A4','A3','A5','Letter'], 'Ink Color': ['Blue','Black','Red','Green'] }, filters: ['Product Type','Brand','Size','Paper Size','GSM','Color','Material','Condition','Pack Quantity','School Level','Subject','Language','Printer Compatibility'], features: ['Refillable','Erasable','Water Resistant','Permanent','Reusable','Customizable','Double-sided','Printer Compatible'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color','GSM','Pack Size'], customTextIsConfiguration: true } } },
  'CAT-33': { default: { productTypes: ['Industrial Machine','Food Processing Machine','Pump','Compressor','Welding Machine','Conveyor','Machine Component','Industrial Consumable'], attributes: ['Machine Type','Application','Brand','Manufacturer','Model','Model Number','Serial Number','Capacity','Throughput','Power','Voltage','Frequency','Phase','Fuel','Dimensions','Weight','Operating Speed','Automation Level','Compatibility','Year Manufactured','Condition','Hours Used','Warranty'], options: { Automation: ['Manual','Semi-automatic','Automatic'], Phase: ['Single Phase','Three Phase'] }, filters: ['Machine Type','Application','Industry','Brand','Model','Price','Location','Condition','Power','Voltage','Capacity','Throughput','Automation','Warranty'], features: ['Automatic','Semi-automatic','Manual','CNC','Programmable','Portable','Industrial Grade','Heavy Duty','Modular'], variantRule: { mode: 'OPTIONAL', candidates: ['Power','Configuration','Capacity'], physicalIdentityFields: ['Serial Number','Asset ID'] }, complianceProfile: 'MACHINERY_SAFETY_CONDITIONAL' } },
  'CAT-34': { default: { productTypes: ['Solar Panel','Solar Inverter','Battery','Generator','UPS','LED Bulb','Electrical Cable','EV Charger'], attributes: ['Product Type','Technology','Rated Power','Voltage','Current','Frequency','Phase','Capacity','Efficiency','Battery Chemistry','Ah','Wh','kWh','Cycle Life','Power','IP Rating','Brand','Model','Warranty','Condition'], options: { 'Energy Type': ['Solar','Generator','Battery','Inverter','UPS','Lighting'], 'Grid Mode': ['Grid-connected','Off-grid','Hybrid'] }, filters: ['Product Type','Energy Type','Power','Voltage','Capacity','Brand','Condition','Warranty','Indoor','Outdoor','IP Rating','Portable'], features: ['Solar Compatible','Grid Compatible','Off-grid','Hybrid','Remote Monitoring','Battery Backup','Pure Sine Wave','MPPT','Expandable','Modular'], variantRule: { mode: 'OPTIONAL', candidates: ['Rated Power','Voltage','Capacity','Length','Color'], systemAndKitAreBundles: true }, complianceProfile: 'ENERGY_ELECTRICAL_CONDITIONAL' } },
  'CAT-35': { default: { productTypes: ['Water Tank','Water Filter','Purification System','Water Testing Kit','Water Pump','Cleaning Product','Waste Bin','Compost Bin'], attributes: ['Product Type','Capacity','Volume','Material','Flow Rate','Pressure','Pipe Diameter','Connection','Filter Type','Filtration Method','Micron Rating','Water Type','Application','Food Contact','Reusable','Batch/Lot','Expiry','Brand','Model'], options: { 'Intended Use': ['Domestic','Commercial','Agricultural','Industrial','Rainwater','Drinking Water'] }, filters: ['Product Type','Water Storage','Water Treatment','Filtration','Sanitation','Cleaning','Waste Management','Capacity','Material','Flow Rate','Brand','Condition','Indoor','Outdoor'], features: ['Portable','Reusable','Washable','Stackable','UV Resistant','Leak Resistant','Corrosion Resistant','Replaceable Filter','Smart Monitoring'], variantRule: { mode: 'OPTIONAL', candidates: ['Capacity','Diameter','Pack Size'], systemAndKitAreBundles: true }, complianceProfile: 'WATER_ENVIRONMENTAL_CONDITIONAL' } },
  'CAT-36': { default: { productTypes: ['Padlock','Door Lock','Smart Lock','Safe','Security Camera','DVR/NVR','Alarm System','Access Controller','GPS Tracker'], attributes: ['Product Type','Security Function','Lock Type','Access Method','Camera Type','Resolution','Detection Method','Connectivity','Power','Battery','Range','Indoor/Outdoor','IP Rating','Compatibility','Brand','Model','Condition','Warranty','Serial Number'], options: { 'Access Method': ['Key','PIN','Fingerprint','RFID','NFC','Bluetooth','Wi-Fi','Mobile App'], Connectivity: ['Wired','Wireless','Wi-Fi','Bluetooth','PoE'] }, filters: ['Product Type','Security Function','Lock Type','Access Method','Camera Type','Resolution','Night Vision','Storage','Detection Type','Connectivity','Brand','Condition','Price'], features: ['Keyless','Fingerprint','PIN','RFID','NFC','Remote Access','Two-way Audio','Night Vision','Motion Detection','Weather Resistant','Tamper Alert','Battery Backup'], variantRule: { mode: 'OPTIONAL', candidates: ['Resolution','Channel Count','Color'], securityClaimsRequireEvidence: true }, complianceProfile: 'SECURITY_PRODUCT_CONDITIONAL' } },
  'CAT-37': { default: { productTypes: ['Business Card','Flyer','Poster','Banner','Shop Sign','Label','Display Stand','Promotional Gift'], attributes: ['Product Type','Paper Type','Size','GSM','Finish','Print Method','Print Color','Quantity','Material','Dimensions','Branding Method','Customization','Indoor/Outdoor','Mounting'], options: { 'Branding Method': ['Screen Printing','Embroidery','Heat Transfer','DTF','DTG','Sublimation','UV Printing','Laser Engraving','Embossing'] }, filters: ['Product Type','Marketing Purpose','Branding Type','Material','Print Method','Customization','Indoor/Outdoor','Size','Quantity','Color','Finish','Price'], features: ['Customizable','Weather Resistant','UV Resistant','Water Resistant','Reusable','Portable','Foldable','Illuminated','Double Sided','Removable'], variantRule: { mode: 'OPTIONAL', candidates: ['Size','Material','Finish'], customDimensionsAreConfiguration: true } } },
  'CAT-38': { default: { productTypes: ['Software','Mobile App','SaaS Product','E-book','Digital Course','Template','Stock Photo','Digital Media','Game Code','Gift Code','API Access','Digital Membership'], attributes: ['Product Type','Platform','Version','Edition','Format','License Type','Duration','Users','Devices','Language','File Size','Access Duration','Downloadable','Printable','DRM','Usage Rights','Region','Expiration'], options: { 'Delivery Mode': ['Download','Stream','Browser Access','App Access','API Key','Membership Access'], 'License Type': ['Personal','Commercial','Educational','Subscription','Perpetual','Volume'] }, filters: ['Product Type','Platform','Format','License','Duration','Price','Language','Downloadable','Streaming','Commercial Use','Editable','Version','Users','Devices'], features: ['Downloadable','Streaming','Offline Access','Editable','Commercial Use','Multi-user','Automatic Updates','Cloud Sync','Printable','DRM'], variantRule: { mode: 'OPTIONAL', candidates: ['Edition','Platform','Duration','Value'], licenseIsEntitlement: true }, complianceProfile: 'DIGITAL_DATA_CONTENT_CONDITIONAL' } },
  'CAT-42': { default: { productTypes: ['Land','Plot','House','Apartment','Room','Villa','Office','Shop','Warehouse','Farm','Ranch','Hotel'], attributes: ['Property Type','Land Type','Land Use','Transaction Type','Location','Area','Dimensions','Bedrooms','Bathrooms','Utilities','Condition','Availability','Price','Rental Terms','Lease Terms','Documentation','Verification','Development Stage'], options: { 'Transaction Type': ['For Sale','For Rent','For Lease','Joint Venture','Auction'], 'Verification': ['Not Verified','Documents Submitted','Under Review','Verified','Needs Review'] }, filters: ['Property Type','Transaction','Location','Price','Size','Land Use','Bedrooms','Bathrooms','Furnished','Utilities','Availability','Verification'], features: ['Electricity','Water','Internet','Parking','Security','Fence','Garden','Solar','Borehole','Lift'], variantRule: { mode: 'NONE', propertyIsIndividualAsset: true }, complianceProfile: 'PROPERTY_DOCUMENT_CONDITIONAL' } },
  'CAT-43': { default: { productTypes: ['Gold','Silver','Tanzanite','Diamond','Ruby','Graphite','Gypsum','Granite','Sand','Ore','Mineral Concentrate','Refined Metal'], attributes: ['Mineral Type','Mineral Group','Variety','Processing State','Grade','Purity','Assay','Weight','Dimensions','Color','Origin','Mine/Source','Provenance','Certification','Licence/Trade Context','Compliance'], options: { 'Processing State': ['Rough','Raw','Cut','Polished','Faceted','Cabochon','Concentrated','Refined'], 'Origin Type': ['Natural','Synthetic','Lab-grown','Simulant','Unknown'] }, filters: ['Mineral Type','Mineral Group','Processing State','Grade','Purity','Weight','Origin','Region','Certification','Trade Status','Seller Type','Price'], features: ['Certified','Natural','Cut','Polished','Exportable'], variantRule: { mode: 'OPTIONAL', candidates: ['Weight','Form','Grade'], lotOrIndividualIdentity: true }, complianceProfile: 'MINERAL_TRADE_CONDITIONAL' } }
});
/* [2026-11-06] Owner taxonomy source (Categories 01–44, products) — additive merge.
 * shared/canonical-taxonomy-owner-branches.js is generated from the owner's text by
 * tools/build_owner_taxonomy_branches.mjs and only contains sections whose name equals
 * an existing sub-category. Existing labels (and therefore existing ids) are kept first;
 * owner labels not yet present are appended; empty PARTIAL branches become filled. */
const ownerNorm = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const _slugKey = v => String(v || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase() || 'UNNAMED';
const OWNER_BRANCHES = _skipEnrichment ? {} : require('./canonical-taxonomy-owner-branches.js');
const mergeLabels = (base, extra) => { const seen = new Set((base || []).map(_slugKey)); return [...(base || []), ...(extra || []).filter(x => { const k = _slugKey(x); if (!k || k === 'UNNAMED' || seen.has(k)) return false; seen.add(k); return true; })]; };
const mergeTextLabels = (base, extra) => { const seen = new Set((base || []).map(ownerNorm)); return [...(base || []), ...(extra || []).filter(x => { const k = ownerNorm(x); if (!k || seen.has(k)) return false; seen.add(k); return true; })]; };
const mergeOptions = (baseOpts, extraOpts) => {
  const out = {};
  for (const [k, vals] of Object.entries(baseOpts || {})) out[k] = Array.isArray(vals) ? vals.slice() : [];
  const seenKeys = new Map(Object.keys(out).map(k => [ownerNorm(k), k]));
  for (const [k, vals] of Object.entries(extraOpts || {})) {
    const existing = seenKeys.get(ownerNorm(k));
    if (existing) out[existing] = mergeTextLabels(out[existing], vals);
    else { out[k] = Array.isArray(vals) ? vals.slice() : []; seenKeys.set(ownerNorm(k), k); }
  }
  return out;
};
const _nonProductCtx = {
  'CAT-01': { 'Food Services': 1 },
  'CAT-04': { 'Livestock Services': 1, 'Livestock Trading / Bulk': 1, 'Livestock Breeding': 1 },
  'CAT-05': { 'Fisheries Trade': 1, 'Fish Landing / Source': 1 },
  'CAT-06': { 'Forest Trade & Compliance': 1 }
};
const PRODUCT_TYPE_DEFINITIONS = Object.freeze(Object.fromEntries([...new Set([
  ...Object.keys(BASE_PRODUCT_TYPE_DEFINITIONS),
  ...Object.keys(OWNER_BRANCHES),
  ...(_skipEnrichment ? [] : [...Object.keys(PRODUCT_SUBCATEGORIES), ...Object.keys(_ENRICH.EXTRA_PRODUCT_TYPES || {})])
])].map(cid => {
  const base = BASE_PRODUCT_TYPE_DEFINITIONS[cid] || {};
  const owner = OWNER_BRANCHES[cid] || {};
  const extraTypes = (_ENRICH.EXTRA_PRODUCT_TYPES && _ENRICH.EXTRA_PRODUCT_TYPES[cid]) || {};
  const prof = (_ENRICH.CATEGORY_LOWER_LEVEL_PROFILES && _ENRICH.CATEGORY_LOWER_LEVEL_PROFILES[cid]) || null;
  const branches = { ...base };
  const branchNames = new Set([...Object.keys(owner), ...Object.keys(extraTypes)]);
  if (!_skipEnrichment && prof) {
    const subs = PRODUCT_SUBCATEGORIES[cid] || (cid === 'CAT-19' ? [
      'Dawa na Medicinal Products','Medical Devices','Medical Consumables','First Aid & Emergency Products',
      'Personal Health & Wellness Products','Dental Products','Vision & Eye-care Products','Hearing & Assistive Devices',
      'Maternal & Reproductive Health Products','Baby Health Products','Veterinary Health Products',
      'Health Supplements & Nutrition Products','Hospital & Clinical Equipment','Laboratory Products & Equipment',
      'Health Storage & Cold-chain Products','Health Packaging','Used / Refurbished Medical Equipment'
    ] : []);
    subs.forEach(s => { if (!(_nonProductCtx[cid] && _nonProductCtx[cid][s])) branchNames.add(s); });
  }
  for (const name of branchNames) {
    const b = base[name];
    const o = owner[name];
    const et = extraTypes[name];
    let productTypes = mergeLabels(b ? b.productTypes : [], o ? o.productTypes : []);
    productTypes = mergeLabels(productTypes, et || []);
    let attributes = mergeTextLabels(b ? b.attributes : [], o ? o.attributes : []);
    let options = b && b.options ? { ...b.options } : {};
    let filters = b && b.filters ? b.filters.slice() : [];
    let features = b && b.features ? b.features.slice() : [];
    let suggestedUnits = b && b.suggestedUnits ? b.suggestedUnits.slice() : [];
    let variantRule = b && b.variantRule ? b.variantRule : { mode: 'UNSPECIFIED', candidates: [] };
    let complianceProfile = (b && b.complianceProfile) || (prof && prof.complianceProfile) || undefined;
    if (!_skipEnrichment && prof) {
      attributes = mergeTextLabels(attributes, prof.attributes);
      options = mergeOptions(options, prof.options);
      features = mergeTextLabels(features, prof.features);
      suggestedUnits = mergeTextLabels(suggestedUnits, prof.suggestedUnits);
      const attrSet = new Set(attributes.map(ownerNorm));
      filters = mergeTextLabels(filters, (prof.filters || []).filter(f => attrSet.has(ownerNorm(f))));
      if (!variantRule || variantRule.mode === 'UNSPECIFIED') {
        const cands = (prof.variantRule?.candidates || []).filter(c => Object.hasOwn(options, c));
        variantRule = cands.length
          ? { mode: 'OPTIONAL', candidates: cands }
          : (prof.variantRule?.mode === 'NONE' ? { mode: 'NONE', candidates: [] } : { mode: 'UNSPECIFIED', candidates: [] });
      }
    }
    const baseMeta = b ? { ...b } : {};
    const filled = !(b && b.productTypes && b.productTypes.length) && productTypes.length;
    const status = filled ? 'ACTIVE' : ((b && b.status) || 'ACTIVE');
    const defState = filled ? (o ? 'OWNER_SOURCE_BRANCH' : 'ENRICHED_BRANCH') : (b ? (b.definitionState || (o ? 'OWNER_SOURCE_BRANCH' : 'ENRICHED_BRANCH')) : (o ? 'OWNER_SOURCE_BRANCH' : 'ENRICHED_BRANCH'));
    branches[name] = Object.freeze({
      ...baseMeta,
      definitionState: defState,
      status,
      ...(o ? { ownerSource: '2026-11-06' } : {}),
      ...(complianceProfile ? { complianceProfile } : {}),
      productTypes,
      attributes,
      options,
      filters,
      features,
      suggestedUnits,
      variantRule
    });
  }
  return [cid, Object.freeze(branches)];
})));
/* Deterministic additive registries. These are projections of the canonical
 * definitions above, not a second taxonomy or search/variant engine. */
const canonicalSlug = value => String(value || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase() || 'UNNAMED';
const stableId = (prefix, value) => `${prefix}-${canonicalSlug(value)}`;
const PRODUCT_TYPE_REGISTRY = Object.freeze(Object.fromEntries(Object.entries(PRODUCT_TYPE_DEFINITIONS).flatMap(([categoryId, branches]) => Object.entries(branches).flatMap(([branch, definition]) => (definition.productTypes || []).map(label => [stableId(`PT-${categoryId}`, `${branch}-${label}`), Object.freeze({ id: stableId(`PT-${categoryId}`, `${branch}-${label}`), productTypeId: stableId(`PT-${categoryId}`, `${branch}-${label}`), categoryId, branch, subcategory: branch, label, status: 'ACTIVE' })])))));
const allDefinitions = () => Object.values(PRODUCT_TYPE_DEFINITIONS).flatMap(branches => Object.values(branches));
const uniqueLabels = selector => [...new Set(allDefinitions().flatMap(selector))];
const unitGroupForLabel = label => { const s = String(label).toLowerCase(); if (/weight|mass|moisture|purity|assay|gsm|thickness|diameter|length|width|height|depth|area|volume|capacity|power|voltage|frequency|rate|speed|pressure|temperature|size|weight|quantity|count|pack|pieces|users|devices|duration/.test(s)) return /volume|capacity|flow|water|fuel/.test(s) ? 'VOLUME' : /area|coverage/.test(s) ? 'AREA' : /length|width|height|depth|diameter|thickness|gsm|size/.test(s) ? 'LENGTH' : /count|quantity|pack|pieces|users|devices/.test(s) ? 'COUNT' : 'WEIGHT'; return null; };
const attributeDataType = label => { const s = String(label).toLowerCase(); if (/date|expiry|manufacture|harvest/.test(s)) return 'date'; if (/number|count|quantity|age|year|weight|volume|length|width|height|depth|capacity|power|voltage|frequency|pressure|rate|size|diameter|thickness|moisture|purity|assay|gsm|speed/.test(s)) return 'measurement'; if (/organic|reusable|sterile|disposable|handmade|downloadable|printable|portable|waterproof|verified|certification/.test(s)) return 'boolean'; return 'string'; };
const labelRegistry = (prefix, labels, metadata = () => ({})) => Object.freeze(Object.fromEntries(labels.map(label => { const id = stableId(prefix, label); return [id, Object.freeze({ id, [`${prefix === 'ATTR' ? 'attribute' : prefix === 'OPTG' ? 'optionGroup' : prefix === 'OPT' ? 'option' : prefix === 'FLT' ? 'filter' : 'feature'}Id`]: id, label, status: 'ACTIVE', ...metadata(label) })]; })));
const ATTRIBUTE_REGISTRY = labelRegistry('ATTR', uniqueLabels(d => d.attributes || []), label => ({ dataType: attributeDataType(label), unitGroup: unitGroupForLabel(label), allowedValues: [], validation: Object.freeze({}) }));
const OPTION_GROUP_REGISTRY = labelRegistry('OPTG', uniqueLabels(d => Object.keys(d.options || {})));
const OPTION_REGISTRY = labelRegistry('OPT', uniqueLabels(d => Object.values(d.options || {}).flat()), label => ({ dataType: 'enum' }));
const FILTER_REGISTRY = labelRegistry('FLT', uniqueLabels(d => d.filters || []), label => ({ source: stableId('ATTR', label), dataType: attributeDataType(label), behavior: /price|weight|size|length|capacity|power|year|rating|range/i.test(label) ? 'range_or_value' : 'value' }));
const FEATURE_REGISTRY = labelRegistry('FEAT', uniqueLabels(d => d.features || []), label => ({ claimStatus: 'SELLER_DECLARED', evidenceRequired: /certified|regulated|safety|security|organic|original|authentic/i.test(label) }));
const VARIANT_RULE_REGISTRY = Object.freeze(Object.fromEntries(Object.entries(PRODUCT_TYPE_DEFINITIONS).flatMap(([categoryId, branches]) => Object.entries(branches).filter(([, d]) => d.variantRule).map(([branch, d]) => { const id = stableId('VR', `${categoryId}-${branch}`); const source = d.variantRule; const mode = source.mode === 'NONE' || source.mode === 'NO_VARIANTS' || source.noVariants ? 'NO_VARIANTS' : (source.mode === 'HAS_VARIANTS' || source.hasVariants ? 'HAS_VARIANTS' : 'UNSPECIFIED'); return [id, Object.freeze({ ...source, id, variantRuleId: id, categoryId, branch, mode, variantEligibleAttributes: Object.freeze(source.candidates || []), allowedCombinations: Object.freeze(source.allowedCombinations || []), invalidCombinations: Object.freeze(source.invalidCombinations || []) })]; }))));
const UNIT_DEFINITIONS = Object.freeze({
  weight: Object.freeze({ unitGroup: 'WEIGHT', baseUnit: 'g', units: Object.freeze({ mg: { symbol: 'mg', factor: 0.001 }, g: { symbol: 'g', factor: 1 }, kg: { symbol: 'kg', factor: 1000 }, ton: { symbol: 't', factor: 1000000 } }) }),
  volume: Object.freeze({ unitGroup: 'VOLUME', baseUnit: 'mL', units: Object.freeze({ mL: { symbol: 'mL', factor: 1 }, L: { symbol: 'L', factor: 1000 } }) }),
  length: Object.freeze({ unitGroup: 'LENGTH', baseUnit: 'mm', units: Object.freeze({ mm: { symbol: 'mm', factor: 1 }, cm: { symbol: 'cm', factor: 10 }, m: { symbol: 'm', factor: 1000 }, inch: { symbol: 'in', factor: 25.4 }, ft: { symbol: 'ft', factor: 304.8 } }) }),
  area: Object.freeze({ unitGroup: 'AREA', baseUnit: 'm2', units: Object.freeze({ 'm2': { symbol: 'm²', factor: 1 }, hectare: { symbol: 'ha', factor: 10000 }, acre: { symbol: 'acre', factor: 4046.8564224 } }) }),
  count: Object.freeze({ unitGroup: 'COUNT', baseUnit: 'piece', units: Object.freeze({ piece: { symbol: 'piece', factor: 1 }, pair: { symbol: 'pair', factor: 2 }, set: { symbol: 'set', factor: 1 }, pack: { symbol: 'pack', factor: 1 }, box: { symbol: 'box', factor: 1 }, carton: { symbol: 'carton', factor: 1 }, bundle: { symbol: 'bundle', factor: 1 }, roll: { symbol: 'roll', factor: 1 } }) })
});
const COMMERCIAL_UNITS = Object.freeze(new Set(['pack','box','carton','bundle','roll']));
const UNIT_REGISTRY = Object.freeze(Object.fromEntries(Object.values(UNIT_DEFINITIONS).flatMap(group => Object.entries(group.units).map(([unitId, unit]) => [unitId, Object.freeze({ unitId, label: unit.symbol, symbol: unit.symbol, unitGroup: group.unitGroup, baseUnit: group.baseUnit, conversion: COMMERCIAL_UNITS.has(unitId) ? null : unit.factor, precision: unitId === group.baseUnit ? 0 : 6, kind: COMMERCIAL_UNITS.has(unitId) ? 'PACKAGING' : 'MEASUREMENT', status: 'ACTIVE' })]))));
const FALLBACK_DEFINITION = Object.freeze({ productTypes: ['Other Category','Other Subcategory','Other Product Type'], attributes: ['Other Attribute'], options: ['Other Option'], variantValues: ['Other Variant Value'], classificationOrder: ['EXACT_PRODUCT','SYNONYM','CATEGORY','SUBCATEGORY','AI','ATTRIBUTE','SELLER_CONFIRMATION','OTHER'], preserveSellerInput: true, distinctValues: ['UNKNOWN','OTHER','NOT_APPLICABLE'], reviewStates: ['PENDING','UNDER_REVIEW','MATCHED','MERGED','PROMOTED','REJECTED'] });

const BRANCH_CONTEXT_CLASSIFICATIONS = Object.freeze({
  'CAT-01': Object.freeze({ 'Food Services': 'SERVICE' }),
  'CAT-04': Object.freeze({ 'Livestock Services': 'SERVICE', 'Livestock Trading / Bulk': 'CONTEXT_ONLY', 'Livestock Breeding': 'CONTEXT_ONLY' }),
  'CAT-05': Object.freeze({ 'Fisheries Trade': 'CONTEXT_ONLY', 'Fish Landing / Source': 'CONTEXT_ONLY' }),
  'CAT-06': Object.freeze({ 'Forest Trade & Compliance': 'CONTEXT_ONLY' })
});
const SERVICE_DOMAINS = Object.freeze(CATEGORY_REGISTRY.filter(c => c.kind === 'SERVICE_DOMAIN').map(c => c.id));
const OVERLAYS = Object.freeze({
  'CAT-39': Object.freeze({ id: 'OVR-39', categoryId: 'CAT-39', purpose: 'CROSS_CATEGORY_CONDITION_DISCOVERY', values: Object.freeze(['USED', 'SECOND_HAND', 'REFURBISHED', 'OPEN_BOX', 'RECONDITIONED', 'REPAIRED', 'FOR_PARTS', 'SALVAGED', 'DAMAGED']) }),
  'CAT-40': Object.freeze({ id: 'OVR-40', categoryId: 'CAT-40', purpose: 'CROSS_CATEGORY_COMMERCIAL_DISCOVERY', values: Object.freeze(['WHOLESALE', 'BULK', 'LOT', 'CASE_CARTON', 'BOX_PACK', 'BUNDLE_BALE', 'PALLET', 'SACK_BAG', 'DRUM_CONTAINER', 'MOQ', 'TIERED_PRICING', 'BUSINESS_SUPPLY']) }),
  'CAT-41': Object.freeze({ id: 'OVR-41', categoryId: 'CAT-41', purpose: 'CROSS_CATEGORY_TRADE_DISCOVERY', values: Object.freeze(['IMPORTED', 'EXPORT', 'CROSS_BORDER', 'TRANSIT', 'LOCAL_TO_INTERNATIONAL', 'INTERNATIONAL_TO_LOCAL', 'REGIONAL_TRADE', 'ORIGIN', 'DESTINATION', 'TRADE_DOCUMENTATION', 'CERTIFICATE_OF_ORIGIN', 'HS_CLASSIFICATION', 'TRADE_COMPLIANCE', 'RESTRICTED_CONTROLLED']) })
});

const CLASSIFICATION_STATES = Object.freeze(['CANONICAL', 'LEGACY_MAPPED', 'SUGGESTED', 'SELLER_CONFIRMED', 'NEEDS_REVIEW', 'OTHER_CATEGORY', 'OTHER_SUBCATEGORY', 'OTHER_PRODUCT_TYPE', 'OTHER_ATTRIBUTE_VALUE', 'OTHER_OPTION_VALUE', 'OTHER_VARIANT_VALUE', 'UNKNOWN', 'NOT_APPLICABLE', 'UNCLASSIFIED']);
const FALLBACK = Object.freeze({ categoryId: 'CAT-44', normalRetailCategory: false, allowedLevels: Object.freeze(['CATEGORY', 'SUBCATEGORY', 'PRODUCT_TYPE', 'ATTRIBUTE_VALUE', 'OPTION_VALUE', 'VARIANT_VALUE']), reviewStates: Object.freeze(['PENDING', 'UNDER_REVIEW', 'MATCHED', 'MERGED', 'PROMOTED', 'REJECTED']) });

module.exports = { CATEGORY_REGISTRY, PRODUCT_SUBCATEGORIES, BRANCH_CONTEXT_CLASSIFICATIONS, SERVICE_DOMAINS, OVERLAYS, CLASSIFICATION_STATES, FALLBACK, PROFILE_LIBRARY, CATEGORY_CLASSIFICATIONS, PRODUCT_TYPE_DEFINITIONS, PRODUCT_TYPE_REGISTRY, ATTRIBUTE_REGISTRY, OPTION_GROUP_REGISTRY, OPTION_REGISTRY, FILTER_REGISTRY, FEATURE_REGISTRY, VARIANT_RULE_REGISTRY, UNIT_DEFINITIONS, UNIT_REGISTRY, FALLBACK_DEFINITION };
