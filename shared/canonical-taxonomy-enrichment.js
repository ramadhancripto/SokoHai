/* [2026-12-07] SokoHai Canonical Taxonomy Additive Enrichment Layer.
 * - Purely additive: never removes or renames any pre-existing category, subcategory,
 *   or PT-* product type ID.
 * - Fills: (1) missing subcategories across CAT-01..CAT-43 including CAT-16 (Usafiri & Logistics),
 *   (2) concrete productTypes for all previously empty and newly added subcategories,
 *   (3) lower-level attributes, selectable options, search filters, highlight features,
 *       suggested selling units, and OPTIONAL variantRule candidates for 100% branch coverage.
 * - Merged inside shared/canonical-taxonomy-data.js (skipped when SKH_TAXONOMY_SKIP_OWNER_BRANCHES=1
 *   so the pre-merge base snapshot remains verbatim). */
'use strict';

const EXTRA_SUBCATEGORIES = Object.freeze({
  'CAT-01': ['Frozen Foods & Ice Cream','Baby & Toddler Food','Canned & Preserved Foods','Coffee, Tea & Cocoa','Honey, Jams & Spreads','Health & Specialty Diet Foods'],
  'CAT-02': ['Beekeeping & Apiary Inputs','Hydroponics & Aquaponics Supplies','Farm Fencing & Netting','Silage & Forage Conservation'],
  'CAT-03': ['Alizeti & Ufuta / Sunflower & Sesame','Vanilla, Ginger & Turmeric','Floriculture & Cut Flowers'],
  'CAT-04': ['Kanga, Kwale & Game Birds','Dairy Processing Equipment','Milking & Weighing Equipment','Animal Housing & Cages'],
  'CAT-05': ['Samaki Waliochakatwa / Smoked & Salted Fish','Ice & Insulated Fish Boxes','Marine Safety & Navigation Gear'],
  'CAT-06': ['Essential Oils & Plant Extracts','Briquettes & Clean Biomass','Beeswax & Forest Honey Products'],
  'CAT-07': ['Watches & Timepieces','Jewellery & Bijouterie','Eyewear & Sunglasses','Socks, Belts & Ties','Luggage & Travel Bags'],
  'CAT-08': ['Salon & Barber Equipment','Tattoo, Piercing & Body Art Supplies','Aromatherapy & Spa Products'],
  'CAT-09': ['Plasticware & Household Containers','Laundry & Ironing Equipment','Garden & Balcony Décor'],
  'CAT-10': ['Taps, Mixers & Showers','Welding Consumables & Rods','Ladders & Access Equipment','Solar & Exterior Building Fixtures'],
  'CAT-11': ['Refrigerators & Freezers','Gaming Consoles & Accessories','Musical Instruments & Pro Audio','Drones & Action Cameras','Water Dispensers & Kettles'],
  'CAT-12': ['Screen Protectors & Phone Cases','Headphones, Earbuds & Bluetooth Audio','Power Banks & Charging Cables','Smartwatches & Fitness Bands'],
  'CAT-13': ['Gaming PCs & Esports Gear','External Drives & Flash Storage','Webcams, Mics & Streaming Gear','3D Printers & Filaments'],
  'CAT-14': ['Bicycles & E-Bikes','Scooters & Mopeds','Auto Rickshaws & Cargo Trikes','Forklifts & Yard Vehicles'],
  'CAT-15': ['Oils, Fluids & Coolants','Car Audio, GPS & Dashcams','Car Care & Detailing Products','Car Batteries & Jump Starters'],
  'CAT-16': [
    'Shipping Cartons & Packaging Boxes',
    'Pallets, Crates & Skids',
    'Tarpaulins & Cargo Covers',
    'Ratchet Straps, Ropes & Tie-Downs',
    'Courier Bags, Mailers & Pouches',
    'Cold-Chain Boxes & Ice Packs',
    'GPS Trackers & Fleet Telematics',
    'Hand Trucks, Trolleys & Pallet Jacks',
    'Cargo Weighing Scales & Meters',
    'Security Seals, Tags & Padlocks',
    'Shipping Containers & Storage Units',
    'Delivery Boxes & Rider Gear',
    'Towing, Recovery & Roadside Kits',
    'Roof Racks, Cargo Carriers & Nets'
  ],
  'CAT-27': ['DIY & Hobby Craft Kits','Digital Art Prints & Framed Editions','Musical & Stage Props'],
  'CAT-28': ['Religious & Faith-Based Items','Traditional Herbal Infusions & Spices','Kikoi, Shuka & Maasai Crafts'],
  'CAT-29': ['Tents, Canopies & Marquees','Sound & DJ Party Kits','Send-Off & Kitchen Party Items'],
  'CAT-30': ['School Uniforms & Kids Backpacks','Kids Sports & Outdoor Toys','Baby Formula & Weaning Supplies'],
  'CAT-31': ['Horse & Equine Supplies','Reptile & Exotic Pet Supplies','Poultry & Backyard Coop Supplies'],
  'CAT-32': ['Calculators & Electronic Organizers','Laboratory & Science School Kits','Laminating & Binding Equipment','Cash Boxes & Office Safes'],
  'CAT-33': ['Packaging & Bottling Machinery','Cold Rooms & Blast Freezers','Brick & Block Making Machines','Sawmill & Carpentry Machinery','Industrial Generators & Engines'],
  'CAT-34': ['Street & Security Solar Lights','Biogas & Clean Cooking Stoves','DC Solar Home Systems','Prepaid Meters & Smart Sub-Meters'],
  'CAT-35': ['Borehole & Well Drilling Supplies','Irrigation & Garden Hoses','Solar Water Purifiers','Pest Control Traps & Repellents'],
  'CAT-36': ['Fire Extinguishers & Fire Fighting Gear','First Aid & Evacuation Kits','Metal Detectors & Walk-Through Scanners','Electric Fence Systems','Reflective Vests & Guard Uniforms'],
  'CAT-37': ['Neon & LED Signs','Event Backdrops & Media Walls','Vehicle Wraps & Fleet Branding','Lanyards, Wristbands & Event Passes','Custom T-Shirt & Mug Printing Blanks'],
  'CAT-38': ['Online Subscriptions & Streaming','Domain, Hosting & Cloud Packages','Accounting & POS Software','Video & Audio Editing Presets','Mobile Airtime & Data Bundles'],
  'CAT-42': ['Serviced Apartments & Short Stays','Beach Plots & Coastal Land','Student Hostels & Boarding Rooms','Parking Spaces & Storage Units','Petrol Stations & Special Use Property'],
  'CAT-43': ['Salt & Industrial Brines','Coal, Peat & Graphite','Limestone, Gypsum & Kaolin','Tanzanite & Coloured Gemstones','Mining Tools & Assay Supplies']
});

const EXTRA_PRODUCT_TYPES = Object.freeze({
  'CAT-01': {
    'Frozen Foods & Ice Cream': ['Ice Cream Tub','Popsicles & Ice Lollies','Frozen Chicken','Frozen Sausages','Frozen Chips / Fries','Frozen Mixed Vegetables','Frozen Samosas & Spring Rolls','Frozen Fish Fillets','Frozen Paratha & Chapati','Gelato & Sorbet'],
    'Baby & Toddler Food': ['Infant Formula','Baby Cereal / Lishe','Fruit Puree Pouch','Vegetable Puree','Toddler Biscuits','Porridge Flour (Unga wa Lishe)','Baby Drinking Water','Stage 1 Baby Food','Stage 2 Baby Food','Lactose-Free Formula'],
    'Canned & Preserved Foods': ['Canned Tomatoes','Tomato Paste','Canned Beans','Canned Tuna','Canned Sardines','Canned Sweet Corn','Canned Peas','Canned Pineapple','Pickles & Achari','Olives & Jalapenos'],
    'Coffee, Tea & Cocoa': ['Roasted Coffee Beans','Ground Coffee','Instant Coffee','Black Tea Leaves','Tea Bags','Spiced Chai Masala','Green Tea','Herbal Tea','Cocoa Powder','Drinking Chocolate'],
    'Honey, Jams & Spreads': ['Raw Natural Honey','Stingless Bee Honey','Peanut Butter','Strawberry Jam','Mango Jam','Marmalade','Chocolate Hazelnut Spread','Tahini / Sesame Paste','Margarine & Butter Spread','Mayonnaise'],
    'Health & Specialty Diet Foods': ['Gluten-Free Flour','Chia Seeds','Flax Seeds','Rolled Oats','Quinoa','Sugar-Free Sweetener','Almond Milk','Soy Milk','Organic Baobab Powder','Moringa Powder']
  },
  'CAT-02': {
    'Beekeeping & Apiary Inputs': ['Top-Bar Beehive','Langstroth Beehive','Bee Suit & Veil','Bee Smoker','Hive Tool','Queen Excluder','Honey Extractor','Honey Strainer','Beehive Wax Foundation','Airtight Honey Buckets'],
    'Hydroponics & Aquaponics Supplies': ['Hydroponic NFT Channels','Net Pots','Coco Peat / Coir','Expanded Clay Pebbles','Hydroponic Nutrient Solution','pH & EC Meter','Submersible Grow Pump','LED Grow Lights','Rockwool Cubes','Air Stone & Diffuser'],
    'Farm Fencing & Netting': ['Chain Link Fence','Barbed Wire','Chicken Wire Mesh','Bird Protection Net','Shade Net (50%/75%)','Insect Proof Net','Treated Wooden Posts','Electric Fence Wire','Fence Insulators','Livestock Gate'],
    'Silage & Forage Conservation': ['Silage Bags','Silage Tarpaulin Sheet','Molasses Drum','Silage Inoculant','Hay Baler Twine','Chaff Cutter','Silage Inoculant Sprayer','Forage Chopper Blades','Bale Wrap Film','Moisture Probe']
  },
  'CAT-03': {
    'Agricultural Bulk Commodities': ['Maize Bulk (Gunia / Ton)','Rice Bulk (Gunia / Ton)','Beans Bulk (Gunia / Ton)','Sorghum Bulk','Millet Bulk','Wheat Grain Bulk','Pigeon Peas (Mbaazi) Bulk','Chickpeas (Dengu) Bulk','Cassava Chips Bulk','Soybeans Bulk'],
    'Grading, Sorting & Quality State': ['Grade 1 Export Quality','Grade 2 Standard Commercial','FAQ (Fair Average Quality)','Sorted & Cleaned Grain','Machine Graded Produce','Hand-Picked Selected (HPS)','Unsorted Farm-Gate Lot','Organic Certified Lot'],
    'Agricultural Processing State': ['Raw Unprocessed Crop','Sun-Dried Produce','Hulled / Shelled Grain','Milled Flour / Meal','Parboiled Grain','Roasted Commodity','Crushed / Kibbled Crop','Cold-Pressed Cake / Mash'],
    'Alizeti & Ufuta / Sunflower & Sesame': ['Black Sunflower Seeds','Striped Sunflower Seeds','White Sesame (Ufuta Mweupe)','Mixed Sesame Seeds','Crude Sunflower Oil Bulk','Sunflower Seed Cake','Sesame Seed Cake','Groundnuts (Karanga) Shelled','Groundnuts Unshelled'],
    'Vanilla, Ginger & Turmeric': ['Cured Vanilla Beans','Green Vanilla Pods','Fresh Ginger (Tangawizi)','Dried Sliced Ginger','Ground Ginger Bulk','Fresh Turmeric (Manjano)','Dried Turmeric Fingers','Cardamom Pods (Iliki)','Black Peppercorns','Cinnamon Quills'],
    'Floriculture & Cut Flowers': ['Fresh Cut Roses','Chrysanthemums','Hypericum Stems','Carnations','Lilies','Ornamental Foliage','Eucalyptus Stems','Dried Flowers','Wedding Bouquet Bulk']
  },
  'CAT-04': {
    'Incubators & Poultry Equipment': ['Automatic Egg Incubator','Solar Egg Incubator','Manual Hatcher','Chick Brooder Lamp','Gas Brooder','Poultry Drinker (Nipple / Bell)','Poultry Feeder (Tube / Trough)','Egg Trays (30 Cells)','Layer Battery Cage','Debeaking Machine','Poultry Plucker Machine','Egg Candler'],
    'Kanga, Kwale & Game Birds': ['Guinea Fowl (Kanga)','Quail (Kwale)','Pigeons (Njiwa)','Peacock (Tausi)','Ostrich Chicks','Guinea Fowl Eggs','Quail Eggs','Geese (Bata Bukini)'],
    'Dairy Processing Equipment': ['Milk Pasteurizer','Cream Separator','Milk Cooling Tank','Stainless Steel Milk Can','Butter Churner','Yogurt Incubator','Lactometer','Milk Strainer & Filter','Cheese Press'],
    'Milking & Weighing Equipment': ['Portable Milking Machine','Bucket Milker','Teat Cup Liners','Digital Livestock Scale','Hanging Milk Scale','Weighing Sling','Cattle Crush / Chute','Milk Measuring Jug'],
    'Animal Housing & Cages': ['Rabbit Hutch / Cage','Goat Pen Panels','Pig Farrowing Crate','Calf Pen','Broiler Floor Slats','Poultry Mesh Enclosure','Portable Chicken Coop','Feed Trough (Metal / Plastic)']
  },
  'CAT-05': {
    'Samaki Waliochakatwa / Smoked & Salted Fish': ['Smoked Tilapia (Sato wa Moshi)','Smoked Catfish (Kambale)','Smoked Nile Perch (Sangara)','Salted Dried Fish (Nguru / Papa)','Fried Dagaa','Sun-Dried Sardines','Fish Maws (Mabondo)','Spiced Dried Fish'],
    'Ice & Insulated Fish Boxes': ['Insulated Cooler Box (50L–500L)','Flake Ice Block','Gel Ice Packs','HDPE Fish Crate','Perforated Catch Basket','Cold-Storage Fish Bin'],
    'Marine Safety & Navigation Gear': ['Life Jacket / PFD','Lifebuoy Ring','Marine VHF Radio','Handheld Marine GPS','Fish Finder / Sonar','Marine Distress Flares','Boat Anchor & Rope','Waterproof Dry Bag','Navigation Lights']
  },
  'CAT-06': {
    'Essential Oils & Plant Extracts': ['Eucalyptus Oil','Lemongrass Oil','Neem Oil','Baobab Seed Oil','Moringa Seed Oil','Clove Bud Oil','Ylang-Ylang Oil','Tea Tree Oil','Frankincense Resin Oil','Shea & Wild Butter'],
    'Briquettes & Clean Biomass': ['Charcoal Dust Briquettes','Sawdust Briquettes','Coconut Shell Charcoal','Rice Husk Pellets','Biomass Fuel Logs','Bamboo Charcoal','Carbonized Briquettes'],
    'Beeswax & Forest Honey Products': ['Raw Beeswax Block','Refined Yellow Beeswax','Propolis Tincture / Raw','Comb Honey','Forest Wildflower Honey','Miombo Woodland Honey','Pollen Granules']
  },
  'CAT-07': {
    'Kitenge & Khanga': ['Khanga Pair (Doti)','Wax Print Kitenge (6 Yards)','Super Wax Kitenge','Java Print Kitenge','Kikoi Fabric','Batik Hand-Dyed Cloth','Khanga ya Harusi','Kitenge Dress Set','Kitenge Shirt Fabric','Shuka ya Kimasai'],
    'Made-to-Measure / Custom Clothing': ['Custom Bespoke Suit','Tailored Kitenge Dress','Tailored Kanzu','Custom Bridal Gown','Custom Office Uniform','Custom Choir Robe','Made-to-Measure Shirt','Tailored Trouser','Custom Graduation Gown'],
    'Clothing Rental': ['Wedding Gown Rental','Groom Tuxedo Rental','Bridesmaid Dress Rental','Traditional Attire Rental','Evening Gown Rental','Graduation Gown Rental','Stage Costume Rental','Kids Party Suit Rental'],
    'Second-hand / Mitumba': ['Mitumba Bale (First Grade)','Mitumba T-Shirts','Mitumba Jeans & Trousers','Mitumba Dresses','Mitumba Shoes','Mitumba Handbags','Mitumba Kids Clothing','Mitumba Jackets & Coats','Mitumba Bed Sheets','Camera Grade Mitumba'],
    'Handmade / Local Made': ['Hand-Embroidered Dress','Crochet Top / Dress','Hand-Knitted Sweater','Beaded Leather Sandals','Hand-Painted T-Shirt','Tie-Dye / Batik Wear','Handwoven Scarf','Local Artisan Tote Bag'],
    'Watches & Timepieces': ['Analogue Wristwatch','Digital Watch','Chronograph Watch','Luxury Mechanical Watch','Couple Watch Set','Leather Strap Watch','Stainless Steel Watch','Kids Watch','Pocket Watch'],
    'Jewellery & Bijouterie': ['Gold Necklace','Silver Chain','Beaded Necklace','Stud Earrings','Hoop Earrings','Bracelet & Bangle','Anklet','Fashion Ring','Engagement Ring','Brooch & Pin'],
    'Eyewear & Sunglasses': ['Polarized Sunglasses','Aviator Sunglasses','Wayfarer Sunglasses','Blue-Light Glasses','Reading Glasses','Prescription Frame','Sports Eyewear','Eyeglass Case & Cloth'],
    'Socks, Belts & Ties': ['Leather Belt','Reversible Belt','Canvas Belt','Cotton Dress Socks','Sports Ankle Socks','No-Show Socks','Silk Necktie','Bow Tie','Cufflinks & Tie Clip','Suspenders'],
    'Luggage & Travel Bags': ['Hard-Shell Suitcase','Soft-Shell Trolley Bag','3-Piece Luggage Set','Cabin Carry-On Bag','Duffel Travel Bag','Travel Backpack','Laptop Travel Bag','Garment Suit Bag','Toiletry Wash Bag']
  },
  'CAT-08': {
    'Professional Beauty Supplies': ['Salon Shampoo (5L)','Deep Conditioning Mask (Bulk)','Hair Dye & Developer Kit','Keratin Treatment Kit','Gel Polish Salon Set','Acrylic Nail Powder & Liquid','Waxing Warmer & Beads','Barber Barbicide Disinfectant','Facial Steamer Solution','Lash Extension Tray'],
    'Beauty Services': ['Makeup Starter Package','Bridal Beauty Kit','Mobile Salon Kit','Home Manicure & Pedicure Kit','Home Waxing Kit','DIY Hair Relaxer Kit','Facial Care Bundle'],
    'Salon & Barber Equipment': ['Hydraulic Salon Chair','Barber Chair','Hood Hair Dryer','Shampoo Wash Basin','Rolling Trolley Cart','UV/LED Nail Lamp','Electric Nail Drill','Facial Steamer Machine','Ring Light for Makeup','Professional Hair Clipper','Sterilizer Cabinet'],
    'Tattoo, Piercing & Body Art Supplies': ['Henna Cones (Hina)','Temporary Tattoo Sheets','Body Glitter & Gems','Piercing Studs (Sterile)','Tattoo Machine Kit','Tattoo Ink Set','Aftercare Balm','Henna Stencils'],
    'Aromatherapy & Spa Products': ['Massage Oil','Bath Salts','Bath Bombs','Aroma Diffuser','Scented Spa Candles','Body Scrub / Exfoliator','Clay Detox Mask','Hot Stone Massage Set','Essential Oil Blends']
  },
  'CAT-09': {
    'Handmade & Traditional Home Products': ['Woven Sisal Basket','Makonde Wood Table Décor','Clay Cooking Pot (Chungu)','Hand-Carved Wooden Bowl','Woven Reed Mat (Mkeka)','Coconut Shell Lamp','Handcrafted Wall Hanging','Traditional Wooden Stool'],
    'Custom-Made Furniture': ['Custom Mninga Bed','Custom L-Shaped Sofa','Custom Kitchen Cabinets','Built-In Wardrobe','Custom Dining Set','Custom Reception Desk','Custom TV Showcase','Custom Bookshelf','Custom Study Desk'],
    'Home Sets': ['Complete Bedroom Set','Living Room Sofa + Table Set','Dining Table & Chairs Set','Complete Bedding Set (6pc)','Kitchen Utensil Starter Set','Bathroom Accessory Set','Outdoor Patio Set','New Home Starter Bundle'],
    'Furniture/Household Trade & Custom Orders': ['Hotel Room Furniture Bulk','Office Workstation Bulk','School Desks & Chairs Bulk','Restaurant Tables & Chairs Bulk','Apartment Furnishing Package','Wholesale Kitchenware Lot'],
    'Plasticware & Household Containers': ['Plastic Bucket (10L–50L)','Basin / Karai','Food Storage Container Set','Water Jerrycan (20L)','Laundry Basket','Plastic Drum (100L–220L)','Plastic Chair & Table','Spice Jar Set','Dish Drying Rack','Waste Bin with Lid'],
    'Laundry & Ironing Equipment': ['Ironing Board','Clothes Drying Rack','Clothesline Rope','Clothes Pegs (Pack)','Laundry Hamper Bag','Mesh Washing Bag','Garment Steamer Stand','Lint Roller'],
    'Garden & Balcony Décor': ['Flower Pots & Planters','Artificial Turf Mat','Solar Garden Lights','Hanging Planter Basket','Outdoor Bench','Watering Can','Garden Fountain','Balcony Privacy Screen']
  },
  'CAT-10': {
    'Bulk / Construction Trade': ['Cement Truckload / Bulk','Steel Rebar Bulk (Ton)','Corrugated Iron Sheets (Bundle)','Concrete Blocks (Bulk)','River Sand (Tipper Load)','Crushed Aggregates / Kokoto (Tipper)','Timber Batch (Sawn Bulk)','Paint Pails Wholesale'],
    'Taps, Mixers & Showers': ['Kitchen Sink Mixer Tap','Basin Pillar Tap','Hot & Cold Shower Mixer','Instant Electric Shower Head','Rain Shower Set','Bib Tap / Garden Tap','Angle Valve','Flexible Connector Hose','Bidet Shattaf Spray'],
    'Welding Consumables & Rods': ['Mild Steel Welding Rods (E6013)','Heavy Duty Electrodes (E7018)','Stainless Welding Rods','MIG Welding Wire Spool','Cutting Discs (4"/9")','Grinding Discs','Flap Discs','Welding Helmet Auto-Darkening','Leather Welding Gloves'],
    'Ladders & Access Equipment': ['Aluminium Step Ladder','Extension Ladder','Telescopic Ladder','Multipurpose Folding Ladder','Fibreglass Electrician Ladder','Mobile Step Stool','Work Platform'],
    'Solar & Exterior Building Fixtures': ['Gate Post Light','Exterior Wall Sconce','Aluminium Gutter & Downpipe','Polycarbonate Roofing Sheet','Outdoor Motion Floodlight','Driveway Paver Light','House Number Plaque']
  },
  'CAT-11': {
    'Replacement Electronic Parts': ['TV Mainboard','TV Power Supply Board','LED Backlight Strips','TV Remote Control','Fridge Compressor','Fridge Thermostat','Microwave Magnetron','AC Capacitor','Fan Motor','Washing Machine Drain Pump','Iron Element','Blender Blade & Coupler'],
    'Refrigerators & Freezers': ['Single Door Fridge','Double Door Fridge','Side-by-Side Fridge','French Door Fridge','Mini Bar Fridge','Chest Freezer','Upright Freezer','Commercial Display Chiller','Solar DC Fridge / Freezer'],
    'Gaming Consoles & Accessories': ['PlayStation 5 Console','PlayStation 4 Console','Xbox Series X / S','Nintendo Switch','Wireless Controller / Pad','Gaming Headset','Console Charging Dock','VR Headset','Physical Game Disc','Steering Wheel Controller'],
    'Musical Instruments & Pro Audio': ['Acoustic Guitar','Electric Guitar','Bass Guitar','Digital Keyboard / Piano','Drum Set','PA Speaker System','Audio Mixer Console','Wireless Microphone Set','Studio Monitor Speaker','Amplifier','SAX / Violin'],
    'Drones & Action Cameras': ['Camera Drone (4K)','Mini Foldable Drone','Agricultural Spray Drone','Action Camera (Waterproof)','360-Degree Camera','Gimbal Stabilizer','Drone Spare Batteries','Drone Propellers','Action Cam Mount Kit'],
    'Water Dispensers & Kettles': ['Hot & Cold Water Dispenser','Bottom-Loading Dispenser','Tabletop Water Dispenser','Electric Kettle (Stainless)','Cordless Glass Kettle','Vacuum Flask / Thermos','Instant Water Boiler','Electric Samovar']
  },
  'CAT-12': {
    'Tablets & Mobile Computing': ['Android Tablet','Apple iPad','Kids Learning Tablet','Drawing / Stylus Tablet','2-in-1 Detachable Tablet','Rugged Field Tablet','4G/5G SIM Tablet','E-Reader (Kindle)'],
    'Simu za Kawaida / Feature Phones': ['Dual SIM Keypad Phone','Long-Battery Feature Phone','Senior Big-Button Phone','4G KaiOS Feature Phone','Rugged Waterproof Feature Phone','Radio / Torch Feature Phone'],
    'Smartphones': ['Android Smartphone','Apple iPhone','5G Smartphone','Budget Smartphone','Flagship Smartphone','Gaming Smartphone','Dual SIM Smartphone','Refurbished Smartphone','Water-Resistant Smartphone','Camera Smartphone'],
    'Foldable & Specialty Phones': ['Foldable Book-Style Phone','Clamshell Flip Phone','Rugged Outdoor Smartphone','Satellite Phone','Thermal Camera Phone','Walkie-Talkie Smartphone'],
    'Network Equipment': ['4G LTE Router','5G CPE Router','Pocket MiFi','Fibre ONT Modem','Network Switch (8/16/24 Port)','Outdoor Wi-Fi Access Point','Point-to-Point Radio Bridge','Mesh Wi-Fi Kit','PoE Injector'],
    'SIM & eSIM Related Products': ['Prepaid SIM Starter Pack','Travel eSIM Voucher','SIM Card Adapter Kit','SIM Ejector Pin','Dual-SIM Extension Adapter','IoT Data SIM'],
    'IoT & M2M': ['4G IoT Gateway','Smart Asset Sensor','GSM Relay Controller','Smart Utility Logger','LoRaWAN Sensor Node','GPS Pet / Asset Tag'],
    'Phone Accessories': ['Phone Case / Back Cover','Tempered Glass Protector','Phone Ring / PopSocket','Car Phone Holder','Selfie Stick & Tripod','Stylus Pen','Camera Lens Protector','Waterproof Phone Pouch','OTG Adapter','Mobile Cooling Fan'],
    'Network Accessories': ['Ethernet Patch Cable (Cat6)','RJ45 Connectors (Pack)','Crimping Tool','Cable Tester','Wall Data Socket','Patch Panel','Wi-Fi Range Extender','External 4G/5G Antenna','Coaxial Pigtail Cable'],
    'Screen Protectors & Phone Cases': ['Clear Silicone Case','Shockproof Armor Case','Leather Flip Wallet Case','MagSafe Compatible Case','Privacy Tempered Glass','Full-Glue 9H Screen Glass','Hydrogel Film','Smartwatch Screen Guard'],
    'Headphones, Earbuds & Bluetooth Audio': ['True Wireless Earbuds (TWS)','Bluetooth Neckband','Over-Ear Noise Cancelling Headphones','Wired 3.5mm Earphones','USB-C Earphones','Portable Bluetooth Speaker','Conference Speakerphone','Bone Conduction Headphones'],
    'Power Banks & Charging Cables': ['10,000mAh Power Bank','20,000mAh Power Bank','30,000mAh+ Fast Power Bank','Solar Power Bank','MagSafe Wireless Power Bank','USB-C to USB-C Cable','USB-C to Lightning Cable','Micro-USB Cable','3-in-1 Charging Cable','GaN Fast Wall Charger (33W–100W)','Car Fast Charger'],
    'Smartwatches & Fitness Bands': ['Apple Watch','Samsung Galaxy Watch','Android Bluetooth Smartwatch','Fitness Tracker Band','GPS Sports Watch','Kids GPS Tracking Watch','Replacement Watch Strap','Smartwatch Magnetic Charger']
  },
  'CAT-13': {
    'All-in-One Computers': ['22" All-in-One PC','24" All-in-One PC','27" All-in-One PC','Apple iMac','Touchscreen All-in-One','POS All-in-One Terminal'],
    'Mini PCs': ['Intel NUC / Mini PC','Apple Mac Mini','Android Mini PC','Fanless Industrial Mini PC','Home Theatre Mini PC','Stick PC'],
    'Workstations': ['CAD / 3D Tower Workstation','Video Editing Workstation','Mobile Workstation Laptop','Dual-CPU Workstation','AI / GPU Workstation'],
    'Thin Clients': ['Desktop Thin Client','Zero Client Terminal','Cloud Terminal PC','Virtual Desktop Endpoint'],
    'Tablets/Hybrid Computers': ['Microsoft Surface','2-in-1 Convertible Laptop','Detachable Keyboard Tablet','Business Rugged Tablet'],
    'Computer Components': ['Internal Cooling Fan','Thermal Paste','PCIe Expansion Card','Sound Card','Capture Card','Optical DVD-RW Drive','CMOS Battery','Internal SATA Cable'],
    'CPUs & Processors': ['Intel Core i3 / i5','Intel Core i7 / i9','AMD Ryzen 5 / 7 / 9','Server Xeon / EPYC CPU','Workstation Threadripper','Pentium / Celeron CPU'],
    'Motherboards': ['ATX Motherboard','Micro-ATX Motherboard','Mini-ITX Motherboard','Gaming Motherboard','Server Motherboard','Laptop Replacement Motherboard'],
    'RAM & Memory': ['DDR4 Desktop RAM (8GB–32GB)','DDR5 Desktop RAM','DDR4 Laptop SODIMM','DDR5 Laptop SODIMM','DDR3 Legacy RAM','Server ECC RAM'],
    'Graphics Cards': ['Entry-Level GPU','NVIDIA GeForce RTX GPU','AMD Radeon RX GPU','Workstation Quadro / Pro GPU','External GPU Enclosure'],
    'Power Supplies': ['ATX PSU (450W–1000W)','Modular PSU','SFX Compact PSU','Server Redundant PSU','Laptop AC Adapter','Universal Laptop Charger'],
    'Computer Cases': ['Mid-Tower ATX Case','Full-Tower Gaming Case','Micro-ATX Case','Mini-ITX Case','Tempered Glass RGB Case','Rackmount Chassis'],
    'Monitors & Displays': ['19"–22" Office Monitor','24" Full HD IPS Monitor','27" QHD / 4K Monitor','Ultrawide Monitor','Curved Gaming Monitor (144Hz+)','Portable USB-C Monitor','Touchscreen Monitor','Dual Monitor Arm'],
    'Keyboards & Mice': ['Wired USB Keyboard','Wireless Keyboard & Mouse Combo','Mechanical Gaming Keyboard','Bluetooth Compact Keyboard','Optical Wired Mouse','Wireless Ergonomic Mouse','Gaming Mouse','Mouse Pad / Desk Mat'],
    'Printers': ['Ink Tank Multifunction Printer','LaserJet Mono Printer','Colour Laser Printer','Thermal Receipt Printer','Barcode Label Printer','Photo Printer','A3 Office Copier / MFP','Dot Matrix Printer'],
    'Scanners': ['Flatbed Document Scanner','High-Speed ADF Sheetfed Scanner','Portable Wand Scanner','1D/2D Barcode Scanner','Book & ID Card Scanner','Receipt Scanner'],
    'Projectors & Presentation': ['Full HD Business Projector','4K Home Cinema Projector','Mini Portable LED Projector','Short-Throw Classroom Projector','Projector Tripod Screen','Motorized Wall Screen','Wireless Presentation Clicker','Projector Ceiling Mount'],
    'UPS & Computer Power': ['650VA Line-Interactive UPS','1000VA–1500VA UPS','2000VA–3000VA UPS','Online Pure Sine Wave UPS','Surge Protector Power Strip','Automatic Voltage Regulator (AVR)','UPS Replacement Battery'],
    'Network/IT Infrastructure': ['Managed Gigabit Switch','Unmanaged Switch','Enterprise Firewall Router','Wi-Fi 6 Access Point','Server Cabinet Rack (6U–42U)','Fibre Optic Patch Cord','SFP Transceiver Module','Structured Cabling Kit'],
    'Cables & Adapters': ['HDMI Cable (4K/8K)','DisplayPort Cable','VGA Cable','USB-C Hub / Docking Station','USB-C to HDMI Adapter','SATA to USB Adapter','Power Cord (C13)','Printer USB-B Cable','KVM Switch'],
    'External Accessories': ['Laptop Bag / Backpack','Laptop Sleeve','Laptop Stand / Riser','Laptop Cooling Pad','USB Flash Drive','Memory Card Reader','Webcam Privacy Cover','Screen Cleaning Kit','Laptop Lock Cable'],
    'Servers & Data Center Equipment': ['Rackmount Server (1U/2U)','Tower Server','NAS Storage Enclosure','SAN Storage Array','Rackmount UPS','Power Distribution Unit (PDU)','KVM Console','Network Rack Accessories'],
    'Software & Licenses': ['Windows OS License','Microsoft Office License','Antivirus Security Suite','Accounting Software License','Design & CAD License','POS Software License','Backup & Recovery Software'],
    'Refurbished & Used IT': ['Refurbished Business Laptop','Refurbished Desktop Set','Used Office Monitor','Refurbished Laser Printer','Refurbished Server','Ex-UK / Ex-USA Laptop Lot'],
    'IT Trade / Bulk / Custom Builds': ['Custom Gaming PC Build','School Computer Lab Bundle','Office Workstation Bulk Lot','Cybercafe PC Package','Wholesale Laptop Cartons','Corporate IT Kit'],
    'Gaming PCs & Esports Gear': ['Pre-Built Gaming PC','Gaming Laptop','Gaming Chair','Gaming Desk','RGB Headset Stand','Flight Stick / Sim Rig','Stream Deck Controller'],
    'External Drives & Flash Storage': ['External HDD (1TB–5TB)','Portable NVMe SSD','Internal NVMe M.2 SSD','Internal 2.5" SATA SSD','USB 3.2 Flash Drive (16GB–256GB)','MicroSD Memory Card','SDXC Camera Card','HDD Enclosure'],
    'Webcams, Mics & Streaming Gear': ['1080p HD Webcam','4K Streaming Webcam','USB Condenser Microphone','Boom Arm & Pop Filter','HDMI Video Capture Card','LED Key Light','Green Screen Backdrop'],
    '3D Printers & Filaments': ['FDM 3D Printer','Resin SLA 3D Printer','PLA Filament Spool (1kg)','ABS / PETG Filament','3D Printer Resin','Replacement Nozzles','Build Plate Sheet']
  },
  'CAT-14': {
    'Magari Madogo': ['Sedan / Saloon','Hatchback (IST / Vitz / Fit)','Station Wagon (Fielder / Probox)','Compact City Car (Passo / Swift)','Coupe','Convertible','Kei Car'],
    'SUVs & 4x4': ['Compact SUV (RAV4 / X-Trail / Harrier)','Mid-Size SUV (Vanguard / Kluger)','Full-Size 4x4 (Land Cruiser / Prado)','Luxury SUV (Range Rover / Cayenne)','Crossover SUV','Safari Modified 4x4'],
    'Pickups': ['Single Cabin Pickup','Double Cabin 4x4 Pickup','Extra Cabin Pickup','Flatbed Utility Pickup','Mini Truck (Kirikuu / Carry / Hijet)'],
    'Vans & Minibuses': ['MPV Family Van (Noah / Alphard / Wish)','Passenger Minibus (Hiace)','Cargo Panel Van','Window Van','Camper Van','Chiller / Insulated Van'],
    'Buses': ['City Bus','Intercity Coach Bus','Coaster Bus (25–30 Seater)','School Bus','Airport Shuttle Bus','Tour Bus','Executive VIP Bus'],
    'Trucks': ['Light Truck (Canter / Dyna 2–4T)','Medium Truck (Fuso / Forward 5–10T)','Heavy Rigid Truck (10–25T)','Prime Mover / Tractor Head','Tipper / Dump Truck','Tanker Truck (Fuel / Water)','Refrigerated Truck','Concrete Mixer Truck','Box Body Truck'],
    'Trailers & Semi-Trailers': ['Flatbed Trailer','Box / Dry Van Trailer','Fuel / Liquid Tanker Trailer','Refrigerated Reefer Trailer','Low Loader / Lowbed Trailer','Dump / Tipper Trailer','Car Carrier Trailer','Skeletal Container Trailer'],
    'Motorcycles': ['Commuter Motorcycle (Boxer / Sanlg / TVS)','Sport Motorcycle','Cruiser Motorcycle','Off-Road / Dirt Bike','Adventure Touring Bike','Delivery Cargo Motorcycle','Electric Motorcycle'],
    'Tricycles': ['Passenger Bajaji (TVS / Bajaj RE)','Cargo Guta / Three-Wheeler','Electric Passenger Tricycle','Electric Cargo Tricycle','Tipper Cargo Tricycle','Mobility Tricycle'],
    'Electric Vehicles': ['Battery Electric Car (BEV)','Electric SUV','Electric Delivery Van','Electric Bus','Electric Utility Cart','Golf Cart'],
    'Agricultural Vehicles': ['Farm Tractor (2WD/4WD)','Walk-Behind Power Tiller','Combine Harvester','Self-Propelled Sprayer','Tractor Trailer','Mini Farm Tractor'],
    'Construction & Special Vehicles': ['Excavator','Wheel Loader','Backhoe Loader','Bulldozer','Motor Grader','Road Roller / Compactor','Mobile Crane','Skid Steer Loader','Telehandler'],
    'Emergency & Special Purpose Vehicles': ['Ambulance','Fire Engine Truck','Mobile Clinic Van','Tow / Recovery Truck','Refuse / Garbage Compactor','Vacuum / Cesspit Emptier','Armoured Cash Van'],
    'Recreational Vehicles': ['Quad Bike / ATV','Buggy / UTV','Motorhome / RV','Caravan Trailer','Jet Ski','Go-Kart'],
    'Commercial Vehicles': ['Mobile Food Truck','Mobile Shop Van','Courier Delivery Van','Cold-Chain Delivery Truck','Shuttle Van','Livestock Carrier Truck'],
    'Boats & Watercraft': ['Fishing Boat','Speed Boat','Passenger Boat','Cargo Boat','Ferry','Yacht','Canoe / Kayak','Dhow (Jahazi)','Inflatable Dinghy','Fibreglass Boat'],
    'Vehicle Accessories': ['Alloy Rims Set','Roof Rack & Crossbars','Bull Bar / Bumper Guard','Side Steps','Tonneau Cover','Snorkel Kit','Car Cover (Waterproof)','Tow Bar Hitch','Spare Wheel Cover'],
    'Vehicle Equipment': ['Hydraulic Winch','Vehicle GPS Tracker','Hydraulic Tail Lift','Roof-Top Tent','Vehicle Inverter','Dual Battery System','Air Compressor 12V','Fire Extinguisher Bracket'],
    'Used Vehicles': ['Locally Used Car','Ex-Japan Used Import','Ex-UK Used Import','Certified Pre-Owned Vehicle','Accident-Free Used Car','Used Commercial Truck','Used Motorcycle / Bajaji'],
    'Vehicle Trade / Import': ['Direct Japan Import Order','Direct Dubai Import Order','Bonded Warehouse Stock','Fleet Bulk Sale','Auction Import Vehicle','Duty-Paid Ready Unit'],
    'Vehicle Rental / Sale Context': ['Self-Drive Car Hire','Chauffeured Car Hire','Hire Purchase / Lipa Mdogo','Long-Term Corporate Lease','Safari 4x4 Rental','Wedding Car Rental','Truck Hire'],
    'Bicycles & E-Bikes': ['Mountain Bike (MTB)','Road Bike','City / Commuter Bicycle','Phoenix / Cargo Bicycle','Electric Bicycle (E-Bike)','Kids Bicycle','Folding Bicycle','BMX Bicycle'],
    'Scooters & Mopeds': ['Petrol Scooter (50cc–150cc)','Electric City Scooter','Kick E-Scooter','Delivery Scooter','Moped'],
    'Auto Rickshaws & Cargo Trikes': ['Covered Passenger Rickshaw','Open Bed Cargo Trike','Boxed Delivery Trike','Water Tank Cargo Trike'],
    'Forklifts & Yard Vehicles': ['Diesel Forklift (2–10T)','Electric Forklift','LPG Forklift','Reach Truck','Electric Pallet Stacker','Terminal Tractor']
  },
  'CAT-15': {
    'Engine Parts': ['Piston & Rings Set','Cylinder Head','Head Gasket Kit','Timing Belt / Chain Kit','Oil Pump','Crankshaft','Camshaft','Engine Mount','Turbocharger','Valve Cover Gasket','Complete Engine Block'],
    'Fuel System': ['Fuel Pump','Fuel Injector','Carburettor','Fuel Rail','Fuel Pressure Regulator','Fuel Tank','Throttle Body','Common Rail Pump'],
    'Starting & Charging': ['Starter Motor','Alternator','Alternator Belt','Starter Solenoid','Voltage Regulator','Car Battery Terminal','Ignition Switch'],
    'Wheels & Tyres': ['Passenger Car Tyre','SUV / 4x4 All-Terrain Tyre','Truck / Bus Tyre','Motorcycle Tyre','Bajaji Tyre','Tractor Tyre','Inner Tube','Alloy Wheel Rim','Steel Rim','Wheel Nuts & Bolts','Tyre Valve Stem'],
    'HVAC / Air Conditioning': ['AC Compressor','AC Condenser','AC Evaporator','Expansion Valve','Blower Motor','Cabin AC Filter','AC Hose & Pipe','Receiver Drier','AC Refrigerant Gas (R134a)'],
    'Filters': ['Oil Filter','Air Filter','Fuel Filter','Cabin / AC Filter','Transmission Filter','Hydraulic Filter','Water Separator Filter'],
    'EV & Hybrid Parts': ['Hybrid Traction Battery','Battery Module Cell','Battery Management System (BMS)','HV Inverter','Electric Drive Motor','On-Board Charger','DC-DC Converter','Charging Port & Cable'],
    'Trailer Parts': ['Trailer Axle','Fifth Wheel Coupling','Landing Gear Leg','Kingpin','Twist Lock','Air Brake Chamber','Leaf Spring Pack','Trailer Mudguard','Trailer Rear Lamp'],
    'Marine/Boat Parts': ['Outboard Engine','Inboard Marine Engine','Boat Propeller','Bilge Pump','Marine Steering Cable','Marine Fuel Tank','Navigation Light','Marine Battery Switch'],
    'Safety Equipment': ['Warning Triangle','Reflective Safety Vest','Car Fire Extinguisher','Car First Aid Kit','Seat Belt Assembly','Airbag Module','Wheel Chock','Reversing Beeper'],
    'Vehicle Accessories': ['Rubber Floor Mats','Leather Seat Covers','Steering Wheel Cover','Dash Camera','Sunshade Visor','Wind Deflector / Rain Guard','Roof Box','Mud Flaps','Car Phone Mount','Air Freshener'],
    'Tools & Workshop Equipment': ['OBD2 Diagnostic Scanner','Hydraulic Floor Jack','Bottle Jack','Jack Stands (Pair)','Torque Wrench','Engine Hoist','Battery Tester','Tyre Changer Machine','Wheel Balancer','Socket Wrench Set','Grease Gun'],
    'Consumables': ['Wiper Blades','Silicone Gasket Maker','Brake Cleaner Spray','Carb Cleaner Spray','WD-40 / Penetrating Oil','Radiator Flush','Fuel Injector Cleaner','Cable Ties & Fuses','Shop Rags'],
    'Used / Salvaged Parts': ['Used Half-Cut Engine','Used Gearbox / Transmission','Used Body Panel / Door','Used Headlight Assembly','Used Differential','Used Alloy Rims','Salvaged ECU Module'],
    'OEM Parts': ['Genuine Toyota Part','Genuine Nissan Part','Genuine Subaru Part','Genuine Honda Part','Genuine Mercedes / BMW Part','Genuine Scania / Howo Part','Genuine Isuzu / Mitsubishi Part'],
    'Aftermarket Parts': ['Aftermarket Brake Pads','Aftermarket Shock Absorber','Aftermarket Filter Kit','Aftermarket Clutch Kit','Aftermarket Timing Kit','Aftermarket Body Kit'],
    'Bulk / Trade Parts': ['Wholesale Filter Carton','Bulk Brake Pads Box','Bulk Tyre Container / Lot','Wholesale Engine Oil Drums','Garage Starter Spares Pack'],
    'Oils, Fluids & Coolants': ['Synthetic Engine Oil (5W-30 / 5W-40)','Mineral Engine Oil (15W-40 / 20W-50)','Automatic Transmission Fluid (ATF)','Gear Oil (80W-90)','Brake Fluid (DOT 3 / DOT 4)','Engine Coolant / Antifreeze','Power Steering Fluid','Hydraulic Oil','2T / 4T Motorcycle Oil','Distilled Battery Water'],
    'Car Audio, GPS & Dashcams': ['Android Car Stereo Screen','Bluetooth Radio Receiver','Door Coaxial Speakers','Car Subwoofer & Box','Car Amplifier','Front & Rear Dashcam','Reverse Camera Kit','Parking Sensors','4G Car GPS Tracker'],
    'Car Care & Detailing Products': ['Car Wash Shampoo','Dashboard Polish','Car Wax & Ceramic Coat','Tyre Shine Gel','Scratch Remover Compound','Leather Conditioner','Microfibre Drying Towel','Foam Cannon Sprayer','Headlight Restoration Kit'],
    'Car Batteries & Jump Starters': ['12V Maintenance-Free Battery (N40–N70)','Heavy Duty Truck Battery (N100–N200)','AGM Start-Stop Battery','Motorcycle 12V Battery','Portable Lithium Jump Starter','Heavy Duty Jumper Cables','Smart Battery Charger']
  },
  'CAT-16': {
    'Shipping Cartons & Packaging Boxes': ['Single-Wall Corrugated Carton','Double-Wall Heavy Duty Box','Moving & Relocation Box','E-Commerce Mailer Box','Export Produce Carton','Wine / Bottle Divider Box','Wardrobe Moving Box','Flat-Pack Archive Box'],
    'Pallets, Crates & Skids': ['Wooden Euro Pallet','Heat-Treated Export Pallet (ISPM-15)','Heavy Duty Plastic Pallet','Stackable Plastic Cargo Crate','Foldable Mesh Cage Pallet','Ventilated Agricultural Crate','Wooden Export Crate'],
    'Tarpaulins & Cargo Covers': ['Heavy Duty PVC Truck Tarpaulin','Waterproof PE Tarpaulin','Canvas Cargo Cover','Pickup Bed Cover','Shade Mesh Truck Cover','Custom Printed Truck Sheet','Eyelet Repair Kit'],
    'Ratchet Straps, Ropes & Tie-Downs': ['Heavy Duty Ratchet Strap (2T–10T)','Cam Buckle Strap','Bungee Cords Set','Cargo Lashing Chain & Binder','Nylon Braided Rope','Sisal Cargo Rope','Flat Webbing Lifting Sling','Corner Protectors'],
    'Courier Bags, Mailers & Pouches': ['Tamper-Evident Poly Mailer','Bubble Padded Envelope','Document Enclosed Pouch','Woven PP Cargo Sack','Waterproof Courier Backpack','Zip-Lock Dispatch Bag','Thermal Shipping Labels'],
    'Cold-Chain Boxes & Ice Packs': ['Insulated Medical Cooler Box','Vaccine Carrier Box','EPP Insulated Food Delivery Box','Gel Ice Pack (Reusable)','Dry Ice Insulated Chest','Thermal Pallet Blanket','Temperature Data Logger'],
    'GPS Trackers & Fleet Telematics': ['Hardwired 4G Vehicle GPS Tracker','OBD2 Plug-and-Play Tracker','Magnetic Asset GPS Tracker','Fuel Level Monitoring Sensor','Driver Fatigue / Fleet Dashcam','Speed Limiter / Governor','RFID Fleet Tag'],
    'Hand Trucks, Trolleys & Pallet Jacks': ['2-Wheel Sack Truck / Trolley','Foldable Platform Trolley','Heavy Duty Hydraulic Pallet Jack','Electric Pallet Truck','Stair-Climbing Hand Truck','Warehouse Roll Cage','Furniture Moving Dolly'],
    'Cargo Weighing Scales & Meters': ['Digital Platform Scale (100–500kg)','Heavy Duty Floor Scale (1–5T)','Hanging Crane Scale','Portable Luggage / Parcel Scale','Pallet Jack with Scale','Parcel Dimension Tape / Meter'],
    'Security Seals, Tags & Padlocks': ['High-Security Container Bolt Seal','Cable Security Seal','Numbered Plastic Tamper Seal','Barcoded Pull-Tight Seal','Tamper-Evident Security Tape','Heavy Duty Container Padlock','Cargo Lock Box'],
    'Shipping Containers & Storage Units': ['20ft Dry Shipping Container','40ft High-Cube Container','20ft/40ft Refrigerated Reefer','Modified Container Office / Shop','Flat Rack Container','IBC Liquid Tank (1000L)','Steel Storage Drum (200L)'],
    'Delivery Boxes & Rider Gear': ['Motorcycle Fibreglass Delivery Box','Insulated Thermal Rider Bag','Reflective Rain Suit','DOT Rider Helmet','Riding Gloves','Motorcycle Rack Bracket','Hi-Vis Courier Vest'],
    'Towing, Recovery & Roadside Kits': ['Heavy Duty Tow Rope / Strap','Rigid Steel Tow Bar','Recovery Traction Boards','Shackle / D-Ring Set','Portable Tire Inflator','Tyre Puncture Repair Kit','Reflective Traffic Cone','LED Emergency Beacon'],
    'Roof Racks, Cargo Carriers & Nets': ['Aluminium Roof Basket','Universal Crossbars','Waterproof Roof Cargo Bag','Aerodynamic Roof Box','Elastic Cargo Net','Rear Tow-Bar Cargo Carrier','Bicycle Carrier Rack']
  },
  'CAT-19': {
    'Used / Refurbished Medical Equipment': ['Refurbished Ultrasound Machine','Refurbished Patient Monitor','Used Hospital Bed','Refurbished Dental Chair','Refurbished Autoclave Sterilizer','Refurbished X-Ray Unit','Used Wheelchair','Refurbished Oxygen Concentrator','Refurbished Lab Microscope']
  },
  'CAT-27': {
    'Photography Products': ['Fine Art Photo Print','Framed Landscape Photograph','Wildlife Photography Print','Canvas Photo Wrap','Art Photography Book','Limited Edition Signed Print','Black & White Portrait Print'],
    'Art Collections & Sets': ['3-Piece Triptych Wall Art','Gallery Wall Framed Set','Collector Sculpture Set','Curated Miniature Series','Mixed Media Gift Box','Artist Edition Portfolio'],
    'DIY & Hobby Craft Kits': ['Paint-by-Numbers Kit','Resin Art Starter Kit','Beadwork Jewellery Kit','Candle Making Kit','Macramé Wall Hanging Kit','Embroidery Starter Kit','Origami Paper Kit','Pottery Clay Kit'],
    'Digital Art Prints & Framed Editions': ['Minimalist Poster Print','Typography Quote Print','African Heritage Print','Botanical Art Set','Custom Portrait Illustration','Metal Wall Art Print'],
    'Musical & Stage Props': ['Theatrical Mask','Dance Costume Accessory','Decorative Stage Backdrop','Replica Instrument Prop','Puppet / Marionette','Handmade Drum Prop']
  },
  'CAT-28': {
    'Traditional Food Products': ['Sun-Dried Mchicha / Mboga za Asili','Tamarind Paste (Ukwaju)','Baobab Candy (Ubuyu)','Cassava Flour (Udaga / Makopa)','Millet & Sorghum Porridge Mix','Bambara Nuts (Njugu Mawe)','Dried Sweet Potato (Michembe)','Smoked Traditional Meat','Natural Ghee (Samli ya Asili)'],
    'Traditional Beauty & Personal-care Products': ['Sandalwood Powder (Liwa)','Singa Herbal Scrub','Raw Shea Butter','Moringa Oil','Coconut Virgin Oil (Mafuta ya Nazi)','Natural Henna Powder (Hina)','African Black Soap','Clove & Rose Water (Marashi ya Asili)','Udi & Traditional Incense'],
    'Religious & Faith-Based Items': ['Prayer Mat (Msala)','Tasbih / Prayer Beads','Rosary','Bible / Quran Cover','Incense Burner (Chetezo)','Religious Wall Art','Altar Candle','Hymn & Scripture Book'],
    'Traditional Herbal Infusions & Spices': ['Hibiscus Flowers (Rozela)','Lemongrass Tea (Mchaichai)','Spiced Pilau Masala','Zanzibar Cloves & Cinnamon','Chai Masala Traditional Blend','Ginger & Honey Tonic','Moringa Leaf Tea'],
    'Kikoi, Shuka & Maasai Crafts': ['Original Maasai Shuka','Beaded Maasai Collar / Necklace','Maasai Beaded Sandals','Maasai Beaded Belt','Woven Kikoi Wrap','Beaded Keychain & Bracelet','Maasai Club (Rungu) Décor']
  },
  'CAT-29': {
    'Custom Event Products': ['Monogrammed Cake Topper','Custom Welcome Sign Board','Personalized Champagne Flutes','Custom Printed Napkins','Engraved Wedding Ring Box','Custom Seating Chart','Personalized Ribbon','Custom Guest Book'],
    'Event Bundles / Sets': ['Complete Birthday Party Pack','Bridal Shower Décor Bundle','Baby Shower Balloon & Table Set','Wedding Table Centerpiece Set','Graduation Celebration Kit','Anniversary Romantic Setup Kit'],
    'Tents, Canopies & Marquees': ['Folding Gazebo Canopy (3x3m)','Party Pole Tent (100-Seater)','Frame Marquee Tent','Transparent Clear-Span Tent','Stretch Bedouin Tent','Tent Sidewalls & Drapes','Tent Weight Sandbags'],
    'Sound & DJ Party Kits': ['Portable Party Speaker with Mic','Disco LED Party Lights','Fog / Smoke Machine','Confetti Cannon','Sparkler Fountain Machine','DJ Booth Facade','Wireless Karaoke Mic'],
    'Send-Off & Kitchen Party Items': ['Send-Off Gift Basket','Kitchen Party Souvenir Gift','Khanga Gift Wrap Pack','Ceremonial Tray & Basket','Bridal Stool & Cushion','Traditional Drum & Props','Money Gift Envelope / Box']
  },
  'CAT-30': {
    'Baby Safety Products': ['Outlet Socket Covers','Corner & Edge Guards','Safety Cabinet Locks','Baby Safety Stair Gate','Bed Rail Guard','Anti-Slip Bath Mat','Door Finger Pinch Guard','Baby Knee Pads','Child Safety Harness','Thermometer (Forehead / Bath)'],
    'School Uniforms & Kids Backpacks': ['Primary School Shirt / Blouse','School Skirt / Shorts / Trousers','School Sweater / Cardigan','School Tie & Socks','Kids Rolling Backpack','Character Preschool Bag','Insulated Kids Lunch Bag','School Black Leather Shoes'],
    'Kids Sports & Outdoor Toys': ['Kids Balance Bike','Kids Kick Scooter','Football / Basketball (Junior)','Inflatable Swimming Pool','Swimming Armbands & Ring','Skipping Rope','Sand & Beach Toy Set','Kids Play Tent','Bubble Blower Machine'],
    'Baby Formula & Weaning Supplies': ['Stage 1 Infant Formula','Stage 2 Follow-On Formula','Silicone Weaning Bib','Suction Divided Plate','Soft-Tip Baby Spoons','Sippy Straw Cup','Baby Food Masher / Mill','Fruit Feeder Pacifier']
  },
  'CAT-31': {
    'Pet Safety Products': ['Reflective Pet Collar','LED Night-Walk Collar','Dog Seatbelt Tether','Car Pet Barrier Net','Anti-Bite Muzzle','Protective Recovery Cone','GPS Pet Tracker Collar','Window Cat Safety Mesh','Pet First Aid Kit'],
    'Animal Housing & Farm-Pet Products': ['Wooden Dog House','Plastic Dog Kennel','Metal Wire Dog Crate','Multi-Tier Cat Cage','Bird Aviary Cage','Outdoor Rabbit Run','Hamster Habitat Cage','Turtle Tank Enclosure'],
    'Pet Product Bundles': ['New Puppy Starter Kit','New Kitten Starter Kit','Pet Grooming Care Set','Aquarium Starter Bundle','Bird Cage & Feed Combo','Travel Crate + Bowl Bundle'],
    'Horse & Equine Supplies': ['Leather Riding Saddle','Bridle & Reins','Horse Grooming Brush Kit','Saddle Pad','Hoof Pick & Care Oil','Horse Halter & Lead Rope','Equine Feed Bucket'],
    'Reptile & Exotic Pet Supplies': ['Glass Terrarium','UVB Heating Lamp','Terrarium Substrate','Reptile Water Dish','Hiding Cave Décor','Digital Hygrometer / Thermometer'],
    'Poultry & Backyard Coop Supplies': ['Backyard Wooden Chicken Coop','Nesting Box Pad','Ceramic Dummy Egg','Hanging Treat Feeder','Coop Disinfectant Spray','Leg ID Rings']
  },
  'CAT-32': {
    'Staplers & Staples': ['Desktop Standard Stapler','Heavy Duty Booklet Stapler','Mini Pocket Stapler','Long-Arm Stapler','No. 10 Staple Pins','24/6 & 26/6 Staple Pins','Heavy Duty 23/13 Staples','Staple Remover'],
    'Geometry & Mathematical Sets': ['Oxford-Style Metal Math Set','Compass & Divider Set','Protractor & Set Square','French Curve Ruler','Engineering Scale Ruler','Graph Pad & Isometric Book','Abacus & Counting Beads'],
    'Whiteboards & Writing Boards': ['Magnetic Wall Whiteboard','Mobile Stand Double-Sided Board','Glass Dry-Erase Board','Green Chalkboard','Cork Pin Notice Board','Flipchart Easel Stand','Whiteboard Markers & Duster','Monthly Planner Board'],
    'Calculators & Electronic Organizers': ['Scientific Calculator','Desktop 12-Digit Calculator','Financial Calculator','Graphing Calculator','Printing Calculator','Pocket Solar Calculator'],
    'Laboratory & Science School Kits': ['Student Microscope','Beaker & Flask Glassware Set','Test Tube Rack Set','Litmus & pH Paper Pack','Magnet & Electricity Kit','Anatomy Model','Lab Coat (Student)'],
    'Laminating & Binding Equipment': ['A4/A3 Thermal Laminator','Laminating Pouches (Pack)','Comb Binding Machine','Spiral Binding Coils','Binding Covers (PVC & Board)','Paper Guillotine Trimmer','Paper Shredder'],
    'Cash Boxes & Office Safes': ['Steel Key-Lock Cash Box','Petty Cash Tray','Digital Office Safe','Key Lock Cabinet','Fireproof Document Box','Money Counter Machine','UV Fake Note Detector']
  },
  'CAT-33': {
    'Used Industrial Machinery': ['Used Milling Machine','Used CNC Lathe','Used Injection Moulding Machine','Used Packaging Machine','Used Wood Planer','Used Hydraulic Press','Used Diesel Generator','Used Industrial Compressor'],
    'Refurbished Machinery': ['Refurbished Maize Mill','Refurbished Oil Expeller','Refurbished Bakery Oven','Refurbished Industrial Sewing Machine','Refurbished Printing Press','Refurbished Forklift','Refurbished Air Compressor'],
    'Attachments': ['Excavator Hydraulic Breaker','Bucket Attachment','Auger Drill Attachment','Forklift Extension Tines','Tractor Plough & Harrow','Rotary Tiller Attachment','Lathe Chuck & Tool Post','Welding Torch & Cable Assembly'],
    'Packaging & Bottling Machinery': ['Liquid Filling Machine','Automatic Water Bottling Line','Bottle Capping Machine','Shrink Wrap Tunnel','Vacuum Sealer (Commercial)','Pouch Form-Fill-Seal Machine','Date Coding Inkjet Printer','Carton Strapping Machine'],
    'Cold Rooms & Blast Freezers': ['Modular Walk-In Cold Room','Freezer Cold Room (-18°C)','Blast Chiller / Freezer','Cold Room Condensing Unit','Insulated PU Panels','Cold Room Hinged / Sliding Door','Strip Curtain Roll'],
    'Brick & Block Making Machines': ['Manual Interlocking Brick Press','Vibrating Concrete Block Machine','Hydraulic Automatic Block Line','Hollow Block Mould','Paving Block Vibrating Table','Pan Concrete Mixer'],
    'Sawmill & Carpentry Machinery': ['Band Sawmill','Table Panel Saw','Thickness Planer','Wood Lathe','Spindle Moulder','Edge Banding Machine','Dust Collector Extractor','Wood Router Table'],
    'Industrial Generators & Engines': ['Silent Diesel Generator (20–500kVA)','Open-Frame Industrial Generator','Automatic Transfer Switch (ATS)','Stationary Diesel Engine','Electric Industrial Motor (3-Phase)','Alternator Head']
  },
  'CAT-34': {
    'Solar Kits': ['Home Lighting Solar Kit','TV + Lights Solar Kit','3kW Off-Grid Solar Kit','5kW Hybrid Solar Kit','10kW Commercial Solar Kit','Portable Camping Solar Kit','Shop / Salon Solar Kit'],
    'Inverters & Backup Power': ['Pure Sine Wave Inverter','Hybrid Solar Inverter (3–15kW)','Modified Sine Wave Inverter','Micro-Inverter','Car 12V-to-220V Inverter','Home Backup Inverter + Battery Kit','Grid-Tie Inverter'],
    'Portable Power Stations': ['300Wh Portable Power Station','500Wh–1000Wh Power Station','1500Wh–2000Wh+ Power Station','LiFePO4 Solar Generator','Foldable Portable Solar Panel'],
    'Batteries — General': ['AGM Deep Cycle Battery','Gel Tubular Battery','Lithium LiFePO4 Battery (12V/24V/48V)','Alkaline AA / AAA / 9V Batteries','Rechargeable NiMH Batteries','18650 Lithium Cells','Button Coin Cells'],
    'Power Quality Equipment': ['Automatic Voltage Stabilizer','Harmonic Filter','Power Factor Correction Bank','Surge Protection Device (SPD)','Isolation Transformer','Phase Failure Relay','Fridge / TV Guard Protector'],
    'Energy-Related Consumables': ['MC4 Solar Connectors','Electrical Insulation Tape','Heat Shrink Tubing','Cable Lugs & Ferrules','Fuses (AC/DC)','Battery Terminal Grease','Distilled Acid / Water','Conduit Clips & Saddles'],
    'Street & Security Solar Lights': ['All-in-One Solar Street Light (60W–300W)','Solar LED Floodlight with Remote','Motion Sensor Wall Solar Light','Solar Bollard Pathway Light','Galvanized Street Light Pole','Solar Signboard Light'],
    'Biogas & Clean Cooking Stoves': ['Domestic Biodigester Kit','Biogas Cooking Stove','Improved Charcoal Jiko','Briquette / Pellet Stove','Solar Box / Parabolic Cooker','Ethanol / Bio-Gel Stove','LPG Gas Cylinder & Burner'],
    'DC Solar Home Systems': ['12V DC Ceiling / Standing Fan','12V DC LED Bulb Set','12V/24V DC Television','12V DC Hair Clipper','Solar Radio & Torch Hub','DC Water Kettle'],
    'Prepaid Meters & Smart Sub-Meters': ['Single-Phase Prepaid LUKU Sub-Meter','Three-Phase Prepaid Sub-Meter','Wi-Fi Smart Energy Meter','Din-Rail kWh Meter','CIU Keypad Display Unit','Current Transformer (CT) Clamp']
  },
  'CAT-35': {
    'Rainwater Harvesting Systems': ['Complete Roof Catchment Kit','First-Flush Diverter','Leaf Screen Filter','Downpipe Gutter System','Underground Cistern Tank','Rain Barrel (200L–1000L)','Overflow Siphon & Mesh'],
    'Water Pumps': ['Submersible Borehole Pump','Surface Centrifugal Pump','Solar DC Water Pump','Automatic Booster Pump','Petrol / Diesel Trash Pump','Sewage / Effluent Pump','Hand Water Pump','High-Pressure Car Wash Pump'],
    'Water Treatment Products': ['Reverse Osmosis (RO) System','UV Water Sterilizer','Water Softener Resin Tank','Sand & Carbon Media Filter','Chlorine Dosing Pump','Ultrafiltration (UF) Membrane','Alum & Coagulant Chemical','Water Treatment Tablets'],
    'Eco-Friendly Products': ['Reusable Cloth Shopping Bag','Bamboo Toothbrush','Stainless Steel Reusable Straw','Refillable Glass Bottle','Solar Powered Fan / Light','Natural Loofah Sponge','Eco Dishwashing Soap Bar','Compostable Garbage Bags'],
    'Water & Environment Kits': ['Household Safe Drinking Water Kit','School Handwashing Station','Water Quality Field Test Kit','Emergency Flood Water Kit','Home Composting Starter Kit','Garden Drip + Tank Combo'],
    'Borehole & Well Drilling Supplies': ['uPVC Borehole Casing Pipe','Slotted Screen Pipe','Submersible Drop Pipe','Borehole Control Box','Submersible Flat Cable','Wellhead Cap & Clamp','Gravel Pack Media','Water Level Dip Meter'],
    'Irrigation & Garden Hoses': ['Braided Garden Hose (15m–50m)','Heavy Duty Layflat Hose','Drip Tape Irrigation Roll','Sprinkler Nozzle & Tripod','Hose Reel Cart','Brass Spray Gun','Quick Hose Couplings'],
    'Solar Water Purifiers': ['Solar UV Disinfection Unit','Solar RO Desalination System','Portable Solar Filtration Pack','Gravity Ceramic Filter Bucket'],
    'Pest Control Traps & Repellents': ['Electric Mosquito Zapper','Solar Ultrasonic Pest Repeller','Rat / Rodent Snap & Cage Trap','Sticky Fly & Cockroach Traps','Mosquito Bed Net','Insect Screen Mesh']
  },
  'CAT-36': {
    'Physical Locks': ['Brass Padlock','Hardened Steel Heavy Padlock','Combination Padlock','Shutter Door Lock','Chain & Padlock Set','Bicycle U-Lock','Disc Brake Lock','Drawer & Cabinet Cam Lock','Hasps & Staples'],
    'Smart Locks': ['Fingerprint Smart Door Lock','PIN Keypad Door Lock','RFID Card Hotel Lock','Wi-Fi / Tuya App Smart Lock','Facial Recognition Smart Lock','Smart Glass Door Lock','Bluetooth Smart Padlock','Smart Rim Gate Lock'],
    'Security Camera Profile': ['Bullet Outdoor CCTV Camera','Dome Indoor Camera','PTZ 360° Pan-Tilt Camera','Solar 4G SIM Security Camera','Wi-Fi Baby / Home Camera','Hidden / Mini Spy Camera','ANPR License Plate Camera','Thermal Night-Vision Camera'],
    'Fire Extinguishers & Fire Fighting Gear': ['ABC Dry Powder Extinguisher (1–9kg)','CO2 Fire Extinguisher','Foam / Water Extinguisher','Fire Blanket','Smoke Detector Alarm','Heat & Gas Leak Detector','Fire Hose Reel','Fire Alarm Call Point','Emergency Exit Sign'],
    'First Aid & Evacuation Kits': ['Industrial First Aid Box','Office / Car First Aid Kit','Emergency Eye Wash Station','Folding Stretcher','Spill Response Kit','Emergency Whistle & Torch','Assembly Point Sign'],
    'Metal Detectors & Walk-Through Scanners': ['Handheld Security Wand Detector','Walk-Through Gate Metal Detector','Under-Vehicle Inspection Mirror','Baggage X-Ray Scanner','Security Baton / Torch'],
    'Electric Fence Systems': ['Electric Fence Energizer','Galvanized / Aluminium Wire','Wall-Top Bracket Posts','Warning Sign Plates','Bobbin & Strain Insulators','Fence Siren & Strobe Light','Surge Arrestor & Earth Rod','Digital Fence Fault Finder'],
    'Reflective Vests & Guard Uniforms': ['High-Visibility Reflective Vest','Security Guard Uniform Set','Tactical Boots','Security Belt & Holster','Rain Poncho (Hi-Vis)','Guard Cap / Beret','Hard Hat & Safety Goggles']
  },
  'CAT-37': {
    'Business Cards': ['Matte Laminated Business Card','Glossy Business Card','Spot UV Embossed Card','Kraft Eco Business Card','PVC Plastic Business Card','NFC Smart Digital Business Card','Foil Stamped Luxury Card'],
    'Flyers & Leaflets': ['A5 Single-Sided Flyer','A5 Double-Sided Flyer','A4 Promotional Flyer','A6 Handbill','DL Rack Card','Door Hanger Flyer'],
    'Brochures & Catalogues': ['Bi-Fold Brochure','Tri-Fold Brochure','Z-Fold Leaflet','Saddle-Stitched Catalogue','Perfect-Bound Company Profile','Product Price List Booklet'],
    'Roll-up Banners': ['Standard 85x200cm Roll-Up Banner','Wide-Base Heavy Roll-Up Banner','Double-Sided Roll-Up Banner','Tabletop Mini Roll-Up','X-Stand Banner','Replacement Printed Banner'],
    'Shop Signs': ['3D Acrylic Channel Letters','Alucobond Fascia Signboard','Lightbox Illuminated Shop Sign','Metal Engraved Plaque','A-Frame Sidewalk Board','Hanging Blade Sign','Open / Closed Sign'],
    'Branded Clothing': ['Screen-Printed T-Shirt','Embroidered Polo Shirt','Branded Hoodie / Jacket','Branded Baseball Cap','Printed Apron','Branded Reflective Vest','Custom Tote Uniform Set'],
    'Promotional Bottles & Mugs': ['Sublimation Ceramic Mug','Magic Colour-Changing Mug','Laser-Engraved Vacuum Flask','Branded Sports Water Bottle','Travel Coffee Tumbler','Coaster Set'],
    'Branded Boxes': ['Custom Printed Cake Box','Branded Takeaway Food Box','Custom E-Commerce Mailer Box','Luxury Rigid Gift Box','Cosmetic Product Box','Pizza Box (Printed)'],
    'Branded Tape': ['Custom Logo Packing Tape (PVC/BOPP)','Printed Kraft Paper Tape','Tamper-Evident Printed Tape','Fragile Warning Tape','Branded Ribbon Roll'],
    'Media Production Equipment': ['Teleprompter Rig','Camera Slider / Dolly','C-Stand & Softbox Kit','Wireless Video Transmitter','Clapperboard','Chroma Key Green Screen','Live Streaming Switcher (ATEM)'],
    'Photography Equipment': ['DSLR / Mirrorless Camera','Prime & Zoom Camera Lens','On-Camera Speedlite Flash','Studio Strobe Kit','Camera Tripod & Monopod','Reflector 5-in-1 Disc','Camera Bag / Hard Case','ND & Polarizing Lens Filters'],
    'Neon & LED Signs': ['Custom LED Neon Flex Sign','Programmable LED Scrolling Board','Open Neon Window Sign','Backlit Halo Logo Sign','LED Menu Board'],
    'Event Backdrops & Media Walls': ['Step-and-Repeat Press Wall','Curved Pop-Up Display Wall','Fabric Tension Tube Backdrop','Wooden / PVC Stage Arch','Truss Banner Frame'],
    'Vehicle Wraps & Fleet Branding': ['Full Vehicle Vinyl Wrap','Half Car Branding Wrap','Magnetic Car Door Sign','Perforated Rear Window Sticker','Boda / Bajaji Branding Decal','Reflective Safety Chevron'],
    'Lanyards, Wristbands & Event Passes': ['Printed Lanyard with Badge Holder','PVC Event VIP Pass','Tyvek Paper Wristband','Silicone Debossed Wristband','Woven Festival Wristband'],
    'Custom T-Shirt & Mug Printing Blanks': ['Plain Cotton T-Shirts (Bulk)','Sublimation Coated White Mugs','Heat Press Machine','Vinyl Cutter Plotter','Sublimation Transfer Paper','DTF Film & Powder','Heat Transfer Vinyl (HTV)']
  },
  'CAT-38': {
    'Mobile Apps': ['Android App Template / Source','iOS App Template / Source','Flutter Cross-Platform App','E-Commerce Mobile App','Delivery & Rider App','Booking & Salon App','Mobile Utility App'],
    'Desktop Software': ['Windows Productivity App','macOS Utility Software','Inventory Management Desktop App','School Management System','Clinic / Pharmacy Software','Hotel PMS Software'],
    'Web Applications': ['SaaS Starter Kit','E-Commerce Web Storefront','Real Estate Portal Script','Hospital / Lab Web System','HR & Payroll Web App','Microfinance / SACCOS Web App','Custom Landing Page'],
    'Software License': ['Single-User Perpetual License','Multi-User Team License','Annual Commercial License','Enterprise Volume Key','Educational Student License','OEM License Key'],
    'Digital Courses': ['Business & Entrepreneurship Course','Web Development Course','Graphic Design Course','Digital Marketing Course','Excel & Data Analytics Course','Accounting & Tax Course','Language Learning Course','Photography & Video Course'],
    'Spreadsheet Products': ['Business Budget & Cashflow Sheet','Inventory & Stock Tracker','Payroll & PAYE Calculator (TZ)','Invoice & Quotation Generator','Real Estate ROI Model','Personal Finance Planner','Project Gantt Chart'],
    'Digital Design Assets': ['Logo Template Pack','Social Media Post Templates','Flyer & Poster PSD / Canva Pack','Brand Guideline Kit','Mockup Bundle','Vector Illustration Pack','Wedding Invitation Templates'],
    'Stock Photography': ['East Africa Business Photos','Food & Hospitality Photo Pack','Wildlife & Safari Stock Pack','Fashion & Lifestyle Pack','Abstract Backgrounds Bundle','Editorial High-Res Photo'],
    'Digital Community Access': ['VIP Telegram / WhatsApp Group','Monthly Mastermind Membership','Paid Discord Server Access','Private Mentorship Circle','Industry Job Board Access'],
    'API Access': ['SMS Gateway API Credits','Payment Integration Sandbox / Key','Weather & Geo Data API','OCR & Document API','WhatsApp Business API Plan','AI Text / Image API Credits'],
    'Online Subscriptions & Streaming': ['Streaming Service Voucher','Music Subscription Card','Cloud Storage Plan (1TB)','Canva / Design Pro Plan','VPN Annual Subscription','Digital News Subscription'],
    'Domain, Hosting & Cloud Packages': ['.co.tz / .tz Domain Registration','.com / .org Domain Name','Shared cPanel Web Hosting','VPS Cloud Server Plan','Business Email Hosting','SSL Security Certificate'],
    'Accounting & POS Software': ['Retail POS Subscription','Restaurant POS Software','Pharmacy POS System','Cloud Accounting Suite','EFD / VFD Receipt Integration','Inventory Barcode Software'],
    'Video & Audio Editing Presets': ['LUT Colour Grading Pack','Premiere / CapCut Transitions','After Effects Intro Templates','Royalty-Free Music Track','Sound Effects (SFX) Pack','Lightroom Photo Presets'],
    'Mobile Airtime & Data Bundles': ['Vodacom Airtime / Bundle','Yas / Tigo Airtime / Bundle','Airtel Airtime / Bundle','Halotel Airtime / Bundle','TTCL / Zantel Voucher','International Top-Up']
  },
  'CAT-42': {
    'Viwanja': ['Surveyed Residential Plot (Kimepimwa)','Unsurveyed Plot','Corner Plot','Commercial Road-Front Plot','Industrial Plot','Beachfront Plot','Estate Gated Plot','Title Deed Plot (Hati Miliki)'],
    'Ardhi ya Kilimo': ['Irrigated Farmland','Rain-Fed Arable Land','Coffee / Tea Estate Land','Cashew / Sisal Farm Land','Horticulture Valley Land','Organic Virgin Farmland'],
    'Ardhi ya Makazi': ['Low-Density Residential Land','Medium-Density Residential Land','High-Density Residential Land','Hillside View Plot','Suburban Housing Land'],
    'Ardhi ya Biashara': ['CBD Commercial Plot','Highway Roadside Plot','Petrol Station Approved Plot','Shopping Complex Site','Mixed-Use Commercial Land'],
    'Ardhi ya Viwanda': ['Light Industrial Zone Plot','Heavy Industrial Zone Plot','EPZ / SEZ Industrial Land','Warehouse Development Site','Cold-Chain Yard Land'],
    'Ardhi ya Ufugaji': ['Cattle Grazing Land','Ranch Block Land','Dairy Farm Plot','Poultry Farm Plot','Mixed Agro-Pastoral Land'],
    'Ardhi ya Misitu / Asili': ['Pine / Eucalyptus Plantation Land','Natural Woodland Lot','Eco-Tourism Forest Land','Carbon / Conservation Land'],
    'Ardhi ya Taasisi / Community': ['School Site Land','Hospital / Clinic Site Land','Church / Mosque Plot','Sports Ground Land','NGO / Community Hall Plot'],
    'Nyumba': ['1–2 Bedroom House','3 Bedroom Family House','4+ Bedroom Standalone House','Double-Storey Maisonette','Bungalow','Executive Villa House','Incomplete / Shell House','Swahili Courtyard House'],
    'Apartments': ['Studio Apartment','1 Bedroom Apartment','2 Bedroom Apartment','3 Bedroom Apartment','Penthouse Apartment','Duplex Apartment','Furnished Apartment','Unfurnished Apartment'],
    'Vyumba / Rooms': ['Single Room (Chumba Kimoja)','Master Self-Contained Room','Room & Sitting Room (Chumba na Sebule)','Shared Flat Room','Furnished Room','Boys Quarters (SQ)'],
    'Villas': ['Luxury Beach Villa','Gated Estate Villa','Pool Villa','Safari Holiday Villa','Town Edge Executive Villa'],
    'Townhouses': ['3 Bedroom Townhouse','4 Bedroom Townhouse','Corner Duplex Townhouse','Compound Row House'],
    'Commercial Buildings': ['Multi-Storey Office Tower','Shopping Mall / Plaza','Retail Complex','Mixed-Use Commercial Building','Showroom Building','Business Centre','Bank / Corporate Building'],
    'Offices': ['Private Serviced Office','Open-Plan Office Floor','Co-Working Hot Desk','Executive Suite','Medical / Law Practice Suite','Virtual Office Address'],
    'Shops / Retail Spaces': ['Street-Front Shop (Fremu)','Mall Retail Unit','Kiosk / Stall Space','Showroom Space','Pharmacy / Clinic Unit','Restaurant / Café Space','Salon / Barber Space'],
    'Warehouses': ['Small Storage Godown','Large Logistics Warehouse','Cold Storage Warehouse','Bonded Warehouse Space','Open Yard + Godown','Distribution Depot'],
    'Workshops': ['Auto Garage Bay','Carpentry Workshop','Welding / Metal Fab Yard','Light Manufacturing Unit','Tailoring Workshop Space'],
    'Industrial Properties': ['Factory Building','Processing Plant Site','Milling & Silo Facility','Container Freight Depot','Industrial Park Unit'],
    'Farms': ['Developed Crop Farm','Poultry Farm Facility','Dairy Farm Facility','Fish Pond Aquaculture Farm','Greenhouse Farm','Orchard / Fruit Plantation'],
    'Ranches': ['Commercial Cattle Ranch','Game / Wildlife Ranch','Goat & Sheep Ranch','Mixed Livestock Ranch'],
    'Hotels / Lodges': ['City Business Hotel','Boutique Hotel','Beach Hotel / Resort','Safari Lodge / Tented Camp','Motel / Highway Inn','Eco-Lodge'],
    'Guest Houses': ['Budget Guest House','Executive Bed & Breakfast','Tourist Hostel / Backpackers','Furnished Holiday Cottage'],
    'Rental Properties': ['Monthly Residential Rental','Furnished Corporate Rental','Commercial Shop Rental','Warehouse Rental','Long-Term Land Lease'],
    'Property for Sale': ['Title Deed House for Sale','Surveyed Plot for Sale','Apartment for Sale','Commercial Building for Sale','Farm for Sale','Distress / Urgent Sale'],
    'Property for Lease': ['Commercial Lease (1–10 Yrs)','Agricultural Land Lease','Industrial Facility Lease','Hotel Management Lease','Joint Venture Land Lease'],
    'Property for Rent': ['House for Rent','Apartment for Rent','Self-Contained Room for Rent','Office for Rent','Fremu / Shop for Rent','Godown for Rent'],
    'Property Projects': ['Off-Plan Apartment Project','Gated Housing Estate','Master-Planned Plot Subdivision','Commercial Tower Development','Beach Resort Project'],
    'Property Investment Opportunities': ['Joint Venture Plot','Rental Income Block','Student Hostel Investment','Airbnb Turnkey Unit','Agro-Industrial Estate','REIT / Co-Investment Share'],
    'Serviced Apartments & Short Stays': ['Daily Airbnb Studio','1–2BR Serviced Apartment','3BR Holiday Apartment','Beachfront Short-Stay Villa','Executive Weekly Suite'],
    'Beach Plots & Coastal Land': ['First-Row Beachfront Plot','Second-Row Ocean View Plot','Island / Zanzibar Coastal Plot','Resort Development Beach Land','Cliffside Ocean Plot'],
    'Student Hostels & Boarding Rooms': ['University Single Hostel Room','Shared Twin Hostel Room','Private Boarding Block','Furnished Student Studio'],
    'Parking Spaces & Storage Units': ['Covered Car Parking Bay','Truck & Trailer Yard Parking','Self-Storage Locker Unit','Container Storage Bay'],
    'Petrol Stations & Special Use Property': ['Operating Petrol Station','Gas Filling Depot (LPG)','Car Wash Site','School Campus Building','Hospital / Clinic Building']
  },
  'CAT-43': {
    'Ores': ['Gold Ore','Copper Ore','Iron Ore','Nickel Ore','Tin / Cassiterite Ore','Manganese Ore','Lithium / Spodumene Ore','Lead / Zinc Ore','Cobalt Ore'],
    'Mineral Concentrates': ['Gold Concentrate','Copper Concentrate','Heavy Mineral Sands','Graphite Flake Concentrate','Rare Earth Concentrate','Nickel Sulphide Concentrate','Tin Concentrate'],
    'Refined Minerals & Metals': ['Refined Gold Bullion / Bar','Gold Nuggets / Dust','Refined Silver','Copper Cathode','Refined Nickel','Aluminium Ingot','Refined Tin'],
    'Aggregates & Stone Materials': ['Crushed Granite (Kokoto 1/2" / 3/4")','Ballast Stone','Quarry Dust','Hardcore / Mawe ya Msingi','River Pebbles','Cobblestone','Decorative Landscaping Stone','Marble Chips / Terrazzo'],
    'Sand, Gravel & Clay': ['Clean River Sand','Plastering Fine Sand','Silica Glass Sand','Laterite / Moram Gravel','Pea Gravel','Pottery / Kaolin Clay','Brick-Making Clay','Bentonite Clay'],
    'Gem Rough': ['Rough Tanzanite','Rough Ruby','Rough Sapphire','Rough Emerald','Rough Spinel','Rough Garnet (Tsavorite / Rhodolite)','Rough Tourmaline','Rough Aquamarine','Rough Diamond','Rough Amethyst / Quartz'],
    'Cut & Polished Gemstones': ['Faceted Tanzanite (AAA / AA)','Cut Ruby','Cut Sapphire','Cut Emerald','Cut Tsavorite Garnet','Cut Spinel','Cabochon Moonstone / Opal','Polished Agate / Quartz','Certified Loose Diamond'],
    'Mineral Trade Products': ['Export-Ready Mineral Lot','Artisanal Mining Parcel','Tender / Auction Lot','Assayed Sample Batch','Bulk Industrial Mineral Bag','FOB Port Shipment Lot'],
    'Salt & Industrial Brines': ['Sea Salt (Raw / Coarse)','Iodized Edible Salt Bulk','Rock Salt','Industrial Chemical Salt','Livestock Lick Salt Block','Soda Ash (Magadi)'],
    'Coal, Peat & Graphite': ['Thermal Steam Coal','Coking Coal','Coal Fines','Flake Graphite (Jumbo / Fine)','Amorphous Graphite','Peat Moss'],
    'Limestone, Gypsum & Kaolin': ['Agricultural Lime','Industrial Quicklime / Hydrated Lime','Raw Gypsum Rock','Calcined Gypsum / POP','Raw Limestone','Dolomite','Kaolin Powder','Feldspar & Mica'],
    'Tanzanite & Coloured Gemstones': ['Block D Blue-Violet Tanzanite','Bi-Colour Tanzanite','Mahenge Red Spinel','Winza Ruby','Longido Ruby-in-Zoisite','Tanga Tsavorite','Umba Sapphire','Alexandrite'],
    'Mining Tools & Assay Supplies': ['Gold Panning Kit','Sluice Box','Handheld Metal / Gold Detector','Jaw / Ball Mill Crusher','Digital Carat / Assay Scale','Gemstone Loupe (10x)','UV Gem Torch','Sample Bags & Hammer','Mining Helmet & Headlamp']
  }
});

/* Domain-level lower-level schema profiles (attributes, options, filters, features,
 * suggestedUnits, variantRule). Every filter label is strictly included in attributes. */
const CATEGORY_LOWER_LEVEL_PROFILES = Object.freeze({
  'CAT-01': {
    attributes: ['Brand','Origin','Weight / Volume','Pack Size','Shelf Life','Expiry Date','Storage Condition','Dietary Info','Packaging Type','Grade'],
    options: { 'Pack Size': ['250g','500g','1kg','2kg','5kg','10kg','25kg','Single Pack','Carton'], 'Packaging Type': ['Fresh / Loose','Sealed Bag','Bottle','Tin / Can','Box / Carton','Vacuum Pack'], 'Grade': ['Grade A / Premium','Standard','Organic'] },
    filters: ['Brand','Origin','Packaging Type','Grade','Dietary Info'],
    features: ['Fresh','Organic','Halal','Locally Sourced','No Preservatives','Ready to Eat','TBS Certified'],
    suggestedUnits: ['Kg','Gram','Litre','Ml','Piece','Pack','Bottle','Box','Carton','Bag'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Pack Size','Grade'] }
  },
  'CAT-02': {
    attributes: ['Brand','Active Ingredient','Crop Compatibility','Weight / Volume','Pack Size','Application Method','Expiry Date','Registration Number','Origin'],
    options: { 'Pack Size': ['100g','250g','500g','1kg','5kg','25kg','50kg','250ml','1L','5L','20L'], 'Application Method': ['Foliar Spray','Soil Application','Seed Treatment','Drip / Fertigation','Manual'] },
    filters: ['Brand','Crop Compatibility','Application Method','Origin'],
    features: ['Certified Seed','Organic Input','High Yield','Drought Tolerant','Fast Acting','Weather Resistant','TPRI / TOSCI Approved'],
    suggestedUnits: ['Kg','Gram','Litre','Ml','Bag','Bottle','Pack','Piece','Roll','Set'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Pack Size'] }
  },
  'CAT-03': {
    attributes: ['Crop Variety','Origin / Region','Grade','Moisture Content','Harvest Season','Packaging Type','Weight per Bag','Minimum Order (MOQ)','Processing State'],
    options: { 'Grade': ['Grade 1 (Export)','Grade 2 (Standard)','FAQ','Organic Certified'], 'Packaging Type': ['50kg Bag','90kg / 100kg Gunia','25kg Bag','Crate','Bulk Ton'], 'Processing State': ['Raw / Fresh','Sun-Dried','Cleaned & Sorted','Shelled / Hulled','Milled'] },
    filters: ['Origin / Region','Grade','Packaging Type','Processing State','Harvest Season'],
    features: ['Farm Direct','Export Quality','Sun-Dried','Cleaned & Sorted','Organic','Traceable Origin','Bulk Available'],
    suggestedUnits: ['Kg','Ton','Bag','Crate','Bunch','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Grade','Packaging Type'] }
  },
  'CAT-04': {
    attributes: ['Breed','Age','Gender','Weight','Health & Vaccination Status','Origin / Region','Feed Type','Production Purpose','Quantity Available'],
    options: { 'Gender': ['Male','Female','Mixed Lot'], 'Health & Vaccination Status': ['Fully Vaccinated','Dewormed','Vet Inspected','Standard'], 'Production Purpose': ['Dairy','Meat / Beef','Breeding','Layers / Eggs','Dual Purpose'] },
    filters: ['Breed','Gender','Origin / Region','Health & Vaccination Status','Production Purpose'],
    features: ['Vaccinated','Vet Inspected','Free Range / Kienyeji','Improved Breed','Healthy & Active','Bulk Available'],
    suggestedUnits: ['Piece','Pair','Kg','Litre','Tray','Bag','Set'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Gender','Production Purpose'] }
  },
  'CAT-05': {
    attributes: ['Species / Type','Source Water','Processing State','Catch / Harvest Date','Size / Cut','Weight / Pack','Storage Condition','Origin / Landing Site'],
    options: { 'Source Water': ['Freshwater','Marine / Ocean','Aquaculture / Farmed'], 'Processing State': ['Fresh Whole','Gutted & Cleaned','Fillet / Cuts','Frozen','Sun-Dried','Smoked','Salted'], 'Size / Cut': ['Small','Medium','Large','Jumbo'] },
    filters: ['Source Water','Processing State','Size / Cut','Origin / Landing Site'],
    features: ['Fresh Catch','Wild Caught','Cold-Chain Handled','Cleaned & Ready','No Chemicals','Export Grade'],
    suggestedUnits: ['Kg','Gram','Piece','Crate','Box','Bag','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size / Cut','Processing State'] }
  },
  'CAT-06': {
    attributes: ['Wood / Plant Species','Origin / Region','Dimensions (L×W×T)','Moisture Content','Treatment Status','Grade','Permit / Compliance','Packaging'],
    options: { 'Treatment Status': ['Untreated','Kiln-Dried','Pressure Treated','Tanalised','Polished / Finished'], 'Grade': ['Grade A / Select','Grade B / Construction','Industrial / Raw'] },
    filters: ['Wood / Plant Species','Origin / Region','Treatment Status','Grade'],
    features: ['Sustainably Harvested','Seasoned / Dry','Termite Resistant','Natural & Eco-Friendly','TFS Compliant','Bulk Available'],
    suggestedUnits: ['Piece','Meter','Kg','Ton','Bundle','Bag','Sheet','Litre'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Treatment Status','Grade'] }
  },
  'CAT-07': {
    attributes: ['Brand','Gender / Target','Size','Color','Material / Fabric','Pattern / Style','Fit','Season / Occasion','Condition','Origin'],
    options: { 'Size': ['XS','S','M','L','XL','XXL','XXXL','Free Size','EU 36','EU 38','EU 40','EU 42','EU 44'], 'Color': ['Black','White','Blue','Navy','Red','Green','Yellow','Brown','Grey','Beige','Pink','Multi-Color'], 'Material / Fabric': ['Cotton','Polyester','Kitenge / Wax Print','Linen','Denim','Silk / Satin','Leather','Wool / Knit','Synthetic'] },
    filters: ['Brand','Gender / Target','Size','Color','Material / Fabric','Condition'],
    features: ['Breathable','Washable','Handmade','Original Brand','Stretch Fit','Locally Made','Ready to Wear','Gift Ready'],
    suggestedUnits: ['Piece','Pair','Set','Yard','Meter','Dozen','Pack','Bale'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color'] }
  },
  'CAT-08': {
    attributes: ['Brand','Skin / Hair Type','Volume / Weight','Scent / Shade','Active Ingredients','Gender','Expiry Date','Origin','Batch Number'],
    options: { 'Volume / Weight': ['30ml','50ml','100ml','200ml','250ml','500ml','1L','50g','100g','250g'], 'Skin / Hair Type': ['All Types','Dry','Oily','Combination','Sensitive','Natural / Afro Hair','Treated Hair'] },
    filters: ['Brand','Skin / Hair Type','Gender','Origin'],
    features: ['Original / Authentic','Natural Ingredients','Dermatologist Tested','Alcohol-Free','Paraben-Free','Long Lasting','Unisex','TBS / TMDA Approved'],
    suggestedUnits: ['Piece','Bottle','Pack','Set','Box','Ml','Gram'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Volume / Weight','Scent / Shade'] }
  },
  'CAT-09': {
    attributes: ['Brand / Maker','Material','Color / Finish','Dimensions (L×W×H)','Room / Area','Style','Assembly Required','Weight Capacity','Condition','Warranty'],
    options: { 'Color / Finish': ['Natural Wood','Mahogany','Walnut','White','Black','Grey','Beige','Brown','Blue','Silver'], 'Material': ['Solid Wood (Mninga/Mkongo)','MDF / Engineered Wood','Metal / Steel','Plastic / HDPE','Fabric / Velvet','Leather','Glass','Ceramic','Rattan / Bamboo'] },
    filters: ['Material','Color / Finish','Room / Area','Style','Condition'],
    features: ['Durable','Handmade','Easy to Clean','Space Saving','Custom Orders Accepted','Water Resistant','Ready Assembled'],
    suggestedUnits: ['Piece','Set','Pair','Meter','Roll','Pack','Box'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Color / Finish','Size'] }
  },
  'CAT-10': {
    attributes: ['Brand','Material','Size / Gauge / Dimensions','Grade / Strength','Color / Finish','Weight','Standard / Spec','Application','Origin','Warranty'],
    options: { 'Size / Gauge / Dimensions': ['Standard','Small','Medium','Large','Gauge 28','Gauge 30','8mm','10mm','12mm','16mm','25kg','50kg'], 'Grade / Strength': ['Heavy Duty / Grade A','Commercial / Standard','32.5N','42.5N'] },
    filters: ['Brand','Material','Grade / Strength','Application','Origin'],
    features: ['Heavy Duty','Weather Resistant','Rust / Corrosion Proof','TBS Certified','Fire Retardant','Indoor & Outdoor','Wholesale Available'],
    suggestedUnits: ['Piece','Bag','Kg','Ton','Meter','Sheet','Roll','Litre','Box','Bundle','Set'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size / Gauge / Dimensions','Color / Finish'] }
  },
  'CAT-11': {
    attributes: ['Brand','Model','Power Rating (W)','Voltage / Frequency','Capacity / Size','Energy Rating','Color','Connectivity','Condition','Warranty'],
    options: { 'Color': ['Black','Silver / Inox','White','Grey','Gold'], 'Voltage / Frequency': ['220–240V AC','110–240V Dual','12V / 24V DC Solar'], 'Warranty': ['No Warranty','3 Months','6 Months','1 Year','2 Years'] },
    filters: ['Brand','Power Rating (W)','Energy Rating','Color','Condition','Warranty'],
    features: ['Original / Genuine','Energy Saving','Low Noise','Smart / Wi-Fi','Fast Cooling / Heating','Surge Protected','Warranty Included'],
    suggestedUnits: ['Piece','Set','Pair','Box','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Color','Capacity / Size'] }
  },
  'CAT-12': {
    attributes: ['Brand','Model','Storage Capacity','RAM','Screen Size','Network (4G/5G)','SIM Type','Battery Capacity','Color','Condition','Warranty'],
    options: { 'Storage Capacity': ['32GB','64GB','128GB','256GB','512GB','1TB'], 'RAM': ['2GB','3GB','4GB','6GB','8GB','12GB','16GB'], 'Color': ['Black','White','Blue','Silver','Gold','Green','Purple','Graphite'] },
    filters: ['Brand','Storage Capacity','RAM','Network (4G/5G)','Color','Condition','Warranty'],
    features: ['Dual SIM','5G Ready','Fast Charging','Fingerprint / Face ID','Water Resistant','Factory Unlocked','Original Seal','Warranty Included'],
    suggestedUnits: ['Piece','Set','Pack','Box'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Storage Capacity','Color'] }
  },
  'CAT-13': {
    attributes: ['Brand','Model','Processor (CPU)','RAM','Storage (SSD/HDD)','Screen Size','Graphics (GPU)','Operating System','Connectivity / Ports','Color','Condition','Warranty'],
    options: { 'RAM': ['4GB','8GB','16GB','32GB','64GB'], 'Storage (SSD/HDD)': ['128GB SSD','256GB SSD','512GB SSD','1TB SSD','1TB HDD','2TB'], 'Color': ['Black','Silver','Space Grey','White'] },
    filters: ['Brand','Processor (CPU)','RAM','Storage (SSD/HDD)','Condition','Warranty'],
    features: ['SSD Fast Boot','Backlit Keyboard','Full HD / 4K Display','USB-C / HDMI','Bluetooth & Wi-Fi','Long Battery Life','Warranty Included'],
    suggestedUnits: ['Piece','Set','Box','License'],
    variantRule: { mode: 'OPTIONAL', candidates: ['RAM','Storage (SSD/HDD)','Color'] }
  },
  'CAT-14': {
    attributes: ['Make / Brand','Model','Year of Manufacture','Engine Capacity (cc)','Fuel Type','Transmission','Mileage (km)','Drive Type','Body Color','Registration / Duty Status','Condition','Seating / Payload'],
    options: { 'Fuel Type': ['Petrol','Diesel','Hybrid','Electric','LPG / CNG'], 'Transmission': ['Automatic','Manual','CVT'], 'Drive Type': ['2WD','4WD / AWD'], 'Body Color': ['White','Silver','Black','Pearl','Grey','Blue','Red','Green'] },
    filters: ['Make / Brand','Year of Manufacture','Fuel Type','Transmission','Drive Type','Condition'],
    features: ['Duty Paid','Accident Free','AC Working','Low Mileage','Reverse Camera','Alloy Wheels','Clean Registration Card','Service History'],
    suggestedUnits: ['Piece','Unit','Set'],
    variantRule: { mode: 'NONE', candidates: [] }
  },
  'CAT-15': {
    attributes: ['Brand','Part Number / OEM Code','Compatible Vehicle Make','Compatible Model / Year','Part Type (OEM/Aftermarket)','Material / Spec','Position (Front/Rear/L/R)','Condition','Warranty'],
    options: { 'Part Type (OEM/Aftermarket)': ['Genuine OEM','Aftermarket New','Refurbished','Used / Salvaged'], 'Position (Front/Rear/L/R)': ['Universal','Front','Rear','Left','Right','Set (All)'] },
    filters: ['Brand','Compatible Vehicle Make','Part Type (OEM/Aftermarket)','Condition'],
    features: ['Genuine OEM','Exact Fit','Heavy Duty','Heat Resistant','Long Service Life','Warranty Included'],
    suggestedUnits: ['Piece','Pair','Set','Litre','Box','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size / Spec','Position (Front/Rear/L/R)'] }
  },
  'CAT-16': {
    attributes: ['Brand','Material','Dimensions (L×W×H)','Load / Weight Capacity','Color','Weather / Water Rating','Usage Type','Lock / Seal Type','Condition','Minimum Order (MOQ)'],
    options: { 'Size': ['Small','Medium','Large','Extra Large','20ft','40ft'], 'Material': ['Corrugated Cardboard','HDPE Plastic','Wood (ISPM-15)','PVC Tarpaulin','Steel / Metal','Nylon Webbing'], 'Load / Weight Capacity': ['Up to 50kg','50–250kg','250kg–1T','1T–5T','5T+'] },
    filters: ['Material','Size','Load / Weight Capacity','Condition'],
    features: ['Heavy Duty','Waterproof','Stackable','Reusable','Tamper-Evident','Export Compliant','Lightweight','Bulk Available'],
    suggestedUnits: ['Piece','Pack','Roll','Set','Bundle','Box','Unit'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color'] }
  },
  'CAT-19': {
    attributes: ['Product Type','Generic Name','Brand','Active Ingredient','Strength / Dosage','Pack Size','Manufacturer','Registration Number','Batch/Lot','Manufacture Date','Expiry Date','Prescription Status','Storage Condition','Intended Use','Condition','Warranty'],
    options: { 'Pack Size': ['Single Unit','Strip (10)','Box (30)','Box (100)','Bottle (100ml)','Bottle (500ml)','Kit'], 'Prescription Status': ['OTC (Over-the-Counter)','Prescription Only (POM)','Medical Device / Non-Drug'] },
    filters: ['Brand','Product Type','Prescription Status','Intended Use','Condition'],
    features: ['TMDA Registered','Sterile','Disposable','Reusable','Sealed Original Pack','CE / ISO Certified','Cold-Chain Safe'],
    suggestedUnits: ['Piece','Pack','Box','Bottle','Tablet','Set','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Pack Size','Size'] },
    complianceProfile: 'HEALTH_PRODUCT_CONDITIONAL'
  },
  'CAT-27': {
    attributes: ['Artist / Maker','Medium / Material','Dimensions','Style / Theme','Framing Status','Edition (Original/Print)','Color Palette','Year Created','Origin'],
    options: { 'Framing Status': ['Unframed','Wooden Frame','Canvas Stretched','Glass Framed'], 'Size': ['Small (A4)','Medium (A3/A2)','Large (A1+)','Custom Size'] },
    filters: ['Medium / Material','Style / Theme','Framing Status','Edition (Original/Print)'],
    features: ['Original Artwork','Handmade','Signed by Artist','Ready to Hang','Limited Edition','Custom Orders Accepted','Gift Ready'],
    suggestedUnits: ['Piece','Set','Pair','Pack'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Framing Status'] }
  },
  'CAT-28': {
    attributes: ['Origin / Tribe / Region','Material','Artisan / Maker','Size / Dimensions','Color / Pattern','Use / Occasion','Care Instructions','Authenticity'],
    options: { 'Size': ['Small','Medium','Large','Standard','Custom'], 'Color / Pattern': ['Traditional Multi-Color','Red / Blue','Black / White','Earth Tones','Natural'] },
    filters: ['Origin / Tribe / Region','Material','Use / Occasion'],
    features: ['100% Handmade','Authentic Heritage','Natural Materials','Locally Crafted','Eco-Friendly','Fair Trade','Souvenir Ready'],
    suggestedUnits: ['Piece','Pair','Set','Kg','Gram','Bottle','Pack'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color / Pattern'] }
  },
  'CAT-29': {
    attributes: ['Event Type','Theme / Style','Color','Material','Size / Capacity','Pack Quantity','Personalization Available','Condition / Rental'],
    options: { 'Event Type': ['Wedding','Send-Off','Kitchen Party','Birthday','Graduation','Baby Shower','Corporate Event','Religious'], 'Color': ['White','Gold','Silver','Ivory','Rose Gold','Red','Royal Blue','Emerald','Multi-Color'] },
    filters: ['Event Type','Color','Material','Personalization Available'],
    features: ['Customizable','Reusable','Luxury Finish','Ready to Use','Photo-Ready','Set / Bundle Available'],
    suggestedUnits: ['Piece','Set','Pack','Box','Dozen','Roll'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Color','Size / Capacity'] }
  },
  'CAT-30': {
    attributes: ['Brand','Age Group','Gender','Size','Color','Material','Safety Standard','Expiry Date (if consumable)','Condition'],
    options: { 'Age Group': ['Newborn (0–3m)','Infant (3–12m)','Toddler (1–3 yrs)','Kids (4–8 yrs)','Junior (9–14 yrs)','Maternity / Mom'], 'Gender': ['Unisex','Boy','Girl','Mother'], 'Color': ['White','Pink','Blue','Yellow','Mint','Grey','Multi-Color'] },
    filters: ['Brand','Age Group','Gender','Material','Condition'],
    features: ['BPA-Free','Soft & Skin-Safe','Hypoallergenic','Washable','Non-Toxic','Safety Certified','Easy to Clean'],
    suggestedUnits: ['Piece','Pack','Set','Pair','Box','Tin','Bottle'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Color','Age Group'] }
  },
  'CAT-31': {
    attributes: ['Brand','Pet Species','Life Stage','Size','Flavor / Material','Weight / Volume','Color','Expiry Date','Origin'],
    options: { 'Pet Species': ['Dog','Cat','Bird','Fish / Aquarium','Rabbit / Small Pet','Horse','Poultry'], 'Size': ['Small','Medium','Large','Extra Large'], 'Life Stage': ['Puppy / Kitten','Adult','Senior','All Ages'] },
    filters: ['Brand','Pet Species','Life Stage','Size'],
    features: ['Vet Recommended','Natural Ingredients','Durable','Washable','Safe & Non-Toxic','High Protein'],
    suggestedUnits: ['Piece','Kg','Gram','Pack','Bag','Tin','Bottle','Set'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size','Weight / Volume'] }
  },
  'CAT-32': {
    attributes: ['Brand','Product Type','Paper Size / Dimensions','Color / Ink Color','Material','Pack Quantity','Ruling / GSM','Target Use'],
    options: { 'Paper Size / Dimensions': ['A3','A4','A5','A6','B5','Standard'], 'Color / Ink Color': ['Blue','Black','Red','Green','White','Assorted'], 'Pack Quantity': ['Single','Pack of 5','Pack of 10','Pack of 12 (Dozen)','Ream (500)','Box / Carton'] },
    filters: ['Brand','Paper Size / Dimensions','Color / Ink Color','Target Use'],
    features: ['Smooth Finish','Refillable','Acid-Free','Durable Cover','School Approved','Bulk Discount Available'],
    suggestedUnits: ['Piece','Pack','Box','Dozen','Ream','Set','Carton'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Color / Ink Color','Pack Quantity'] }
  },
  'CAT-33': {
    attributes: ['Brand','Model','Power Source','Power Rating (kW/HP)','Voltage (Single/3-Phase)','Production Capacity','Dimensions','Weight (kg)','Material (e.g. Stainless 304)','Condition','Warranty'],
    options: { 'Power Source': ['Electric 3-Phase','Electric Single-Phase','Diesel Engine','Petrol Engine','Manual','Hydraulic','Pneumatic'], 'Warranty': ['No Warranty','6 Months','1 Year','2 Years'] },
    filters: ['Brand','Power Source','Voltage (Single/3-Phase)','Condition','Warranty'],
    features: ['Heavy Duty','Food-Grade Stainless','High Efficiency','Low Maintenance','Spare Parts Available','Installation Support','Warranty Included'],
    suggestedUnits: ['Unit','Piece','Set','Kg','Pair'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Power Source','Capacity'] }
  },
  'CAT-34': {
    attributes: ['Brand','Model','Rated Power (W/kW/kVA)','Voltage (V)','Battery Chemistry / Ah','Efficiency','IP Weather Rating','Dimensions','Certification','Condition','Warranty'],
    options: { 'Voltage (V)': ['12V DC','24V DC','48V DC','220–240V AC','380–415V 3-Phase'], 'Warranty': ['6 Months','1 Year','2 Years','5 Years','10+ Years'] },
    filters: ['Brand','Rated Power (W/kW/kVA)','Voltage (V)','Condition','Warranty'],
    features: ['Pure Sine Wave','Weatherproof (IP65+)','Energy Saving','Deep Cycle','Fast Charging','Overload Protected','TBS / CE Certified','Warranty Included'],
    suggestedUnits: ['Piece','Set','Unit','Meter','Roll','Box','Pair'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Rated Power (W/kW/kVA)','Voltage (V)'] }
  },
  'CAT-35': {
    attributes: ['Brand','Material','Capacity / Flow Rate','Pipe Size / Diameter','Pressure Rating','Power Source','Color','Certification','Condition','Warranty'],
    options: { 'Material': ['Food-Grade HDPE','uPVC','PPR','Stainless Steel','Brass','Galvanized Iron','Eco / Biodegradable'], 'Color': ['Black','Blue','White','Green','Grey','Silver'] },
    filters: ['Brand','Material','Power Source','Condition'],
    features: ['UV Stabilized','Food-Grade Safe','Leak Proof','Rust Resistant','Eco-Friendly','Easy Installation','TBS Certified'],
    suggestedUnits: ['Piece','Litre','Meter','Roll','Set','Unit','Kg','Pack'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Capacity / Flow Rate','Pipe Size / Diameter'] }
  },
  'CAT-36': {
    attributes: ['Brand','Model','Security Type','Resolution / Rating','Connectivity','Power Source','Indoor / Outdoor','IP Weather Rating','Material','Condition','Warranty'],
    options: { 'Connectivity': ['Wired','Wi-Fi','4G SIM','Bluetooth','RFID / NFC','Standalone'], 'Indoor / Outdoor': ['Indoor','Outdoor Weatherproof','Indoor & Outdoor'] },
    filters: ['Brand','Security Type','Connectivity','Indoor / Outdoor','Condition'],
    features: ['Night Vision','Motion Alert','Mobile App View','Weatherproof','Tamper Proof','Battery Backup','Easy Setup','Warranty Included'],
    suggestedUnits: ['Piece','Set','Kit','Pair','Roll','Box','Unit'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Resolution / Rating','Connectivity'] }
  },
  'CAT-37': {
    attributes: ['Product / Material Type','Size / Dimensions','Print Finish','Color Mode','Minimum Order (MOQ)','Lead Time','Customization Included','Indoor / Outdoor'],
    options: { 'Print Finish': ['Matte','Gloss','Spot UV','Embroidered','Screen Printed','Laser Engraved','Vinyl Sticker'], 'Indoor / Outdoor': ['Indoor','Outdoor Weatherproof','Both'] },
    filters: ['Product / Material Type','Print Finish','Indoor / Outdoor','Customization Included'],
    features: ['Custom Logo / Design','Full Colour HD Print','Waterproof','UV Fade Resistant','Fast Turnaround','Bulk Pricing'],
    suggestedUnits: ['Piece','Pack','Set','Roll','Meter','Box','Sqm'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Size / Dimensions','Print Finish'] }
  },
  'CAT-38': {
    attributes: ['Platform / OS','License Type','Duration / Billing','Delivery Format','File Format','Number of Users / Devices','Version / Updates','Language','Support Included'],
    options: { 'License Type': ['Personal Use','Commercial Use','Multi-User / Team','Resale / Extended'], 'Duration / Billing': ['Lifetime / One-Time','Monthly','Quarterly','Annual'] },
    filters: ['Platform / OS','License Type','Duration / Billing','Delivery Format','Language'],
    features: ['Instant Download','Verified License Key','Free Updates','Commercial Rights','Editable Template','Beginner Friendly','Support Included'],
    suggestedUnits: ['License','Piece','Unit','Pack','Month','Year'],
    variantRule: { mode: 'OPTIONAL', candidates: ['License Type','Duration / Billing'] }
  },
  'CAT-42': {
    attributes: ['Listing Purpose (Sale/Rent/Lease)','Property Size / Area','Unit (Sqm/Acre/Ha)','Bedrooms','Bathrooms','Title Deed / Ownership Status','Location / Ward','Furnishing Status','Utilities (Water/Electricity)','Parking Spaces','Year Built'],
    options: { 'Listing Purpose (Sale/Rent/Lease)': ['For Sale','For Rent','For Lease','Short Stay / Daily','Joint Venture'], 'Title Deed / Ownership Status': ['Title Deed (Hati Miliki)','Offer Letter','Surveyed / Beaconed','Customary / Sale Agreement'], 'Furnishing Status': ['Unfurnished','Semi-Furnished','Fully Furnished'] },
    filters: ['Listing Purpose (Sale/Rent/Lease)','Title Deed / Ownership Status','Furnishing Status','Bedrooms','Location / Ward'],
    features: ['Title Deed Ready','Tarmac Road Access','Water & LUKU Connected','Fenced / Walled','24/7 Security','Parking Available','Negotiable','Direct Owner'],
    suggestedUnits: ['Sqm','Acre','Hectare','Plot','Unit','Month','Day'],
    variantRule: { mode: 'NONE', candidates: [] }
  },
  'CAT-43': {
    attributes: ['Mineral / Stone Type','Origin / Mine Area','Grade / Purity / Assay','Weight / Carat','Clarity / Colour','Form / Cut','Moisture Content','Certification / License','Minimum Order (MOQ)','Packaging'],
    options: { 'Form / Cut': ['Raw / Rough','Concentrate','Crushed / Aggregate','Powder / Fine','Refined Bar / Ingot','Faceted / Cut','Cabochon'], 'Grade / Purity / Assay': ['AAA / Premium','AA / High Grade','A / Standard','Commercial / Industrial'] },
    filters: ['Mineral / Stone Type','Origin / Mine Area','Form / Cut','Grade / Purity / Assay'],
    features: ['Assay Report Available','Licensed Dealer','Direct from Mine','Export Compliant','Certified Authentic','Natural / Untreated','Bulk Supply'],
    suggestedUnits: ['Gram','Kg','Ton','Carat','Bag','Tipper','Piece'],
    variantRule: { mode: 'OPTIONAL', candidates: ['Grade / Purity / Assay','Form / Cut'] }
  }
});

module.exports = { EXTRA_SUBCATEGORIES, EXTRA_PRODUCT_TYPES, CATEGORY_LOWER_LEVEL_PROFILES };
