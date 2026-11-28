/* [SEO 2026-11-28] Public discovery and information pages: /bidhaa/, /huduma/, /usafiri/, /ulinzi/,
 * /usimamizi-wa-biashara/ — rendered by tools/build_seo.mjs with its own page shell (one SEO system, no second one).
 *
 * Content rules (owner directive 2026-11-28):
 *  - every statement is true of the production system as it works today; Phase 2 functions (SokoPay, escrow, paid
 *    checkout, payment verification, refunds and settlements, paid transport booking and dispatch) are named as
 *    NOT active; nothing claims that SokoHai removes all fraud or that every seller is verified;
 *  - listings shown are the real public listings read by build_seo.mjs (no invented inventory, prices or ratings);
 *  - app functions are opened with /?fungua=<action> (js/app/134-deep-links.js); protected actions go through the
 *    normal login, which then returns the user to that function. These links are rel="nofollow" and robots.txt keeps
 *    them out of search: the public page is the search result, the app is the destination.
 */

export const TRANSPORT_RE = /usafiri|usafirishaji|mizigo|transport|logistic|courier|delivery|boda|bajaji|taxi|teksi|lori|truck|movers|kuhamisha/i;

const act = (action, label, ghost) => '<a class="sp-btn' + (ghost ? ' sp-btn--ghost' : '') + '" href="/?fungua=' + action + '" rel="nofollow">' + label + '</a>';
const list = (items) => '<ul class="sp-points">' + items.map(([t, d]) => '<li><b>' + t + '</b>' + (d ? '<span>' + d + '</span>' : '') + '</li>').join('') + '</ul>';
const en = (html) => '<section class="sp-sec sp-en" lang="en"><h2>In English</h2>' + html + '</section>';
const related = (here) => '<section class="sp-sec"><h2>Sehemu nyingine za SokoHai</h2><ul class="sp-cats">' + [
  ['/bidhaa/', 'Gundua Bidhaa'], ['/huduma/', 'Gundua Huduma'], ['/usafiri/', 'Usafiri na Usafirishaji'], ['/ulinzi/', 'Ulinzi wa Wanunuzi na Wauzaji'],
  ['/usimamizi-wa-biashara/', 'Usimamizi wa Biashara'], ['/soko/', 'Soko kwa kategoria'], ['/mwongozo/', 'Miongozo'], ['/about.html', 'Kuhusu SokoHai'],
].filter(([p]) => p !== here).map(([p, t]) => '<li><a href="' + p + '">' + t + '</a></li>').join('') + '</ul></section>';

/** @returns {{path:string,title:string,description:string,h1:string,kicker:string,lead:string,body:string,crumbs:Array,jsonld:Array,ogImage?:string}[]} */
export function landingPages(h) {
  const { esc, grid, itemListLd, abs, SP, listings, services, catEntries, catLabel, MIN_LIST } = h;
  const products = listings.filter(d => d.collectionName === 'products');
  const newest = (arr) => arr.slice().sort((a, b) => h.ts(b.createdAt || b.timestamp) - h.ts(a.createdAt || a.timestamp));
  const svcKind = (d) => String(d.serviceType || d.specialization || catLabel(d.category) || d.category || '').trim();
  const transport = services.filter(d => TRANSPORT_RE.test([d.serviceType, d.specialization, catLabel(d.category), d.category, d.title, d.serviceTitle].filter(Boolean).join(' ')));
  const pages = [];
  const page = (o) => pages.push(Object.assign({ jsonld: [] }, o, {
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: o.h1, description: o.description, url: abs(o.path), inLanguage: 'sw',
      isPartOf: { '@type': 'WebSite', '@id': abs('/#website'), name: 'SokoHai', url: abs('/') } }].concat(o.jsonld || []) }));

  // ---------------------------------------------------------------- /bidhaa/
  {
    const recent = newest(products).slice(0, 16);
    const cats = catEntries.slice(0, 24);
    const body =
      '<section class="sp-sec"><h2>Unachoweza kufanya hapa</h2>' + list([
        ['Tafuta na chuja', 'Tafuta kwa jina, kategoria, aina, bei na eneo. Kila tangazo lina picha, maelezo na eneo la muuzaji (mkoa tu kwenye kurasa za umma).'],
        ['Wasiliana na muuzaji', 'Uliza maswali na kubaliana kupitia chat ya SokoHai. Namba za simu na barua pepe hazionyeshwi kwenye kurasa za umma.'],
        ['Hifadhi bidhaa', 'Ukiwa umeingia, unaweza kuhifadhi bidhaa unazopenda na kuzirudia baadaye.'],
        ['Ripoti tangazo', 'Tangazo linalotia shaka linaweza kuripotiwa, na msimamizi wa SokoHai hulikagua.'],
      ]) + '<p class="sp-cta">' + act('bidhaa', 'Fungua soko la bidhaa') + act('ongeza-bidhaa', 'Tangaza bidhaa yako', true) + '</p></section>'
      + (cats.length ? '<section class="sp-sec"><h2>Kategoria za bidhaa</h2><ul class="sp-cats">' + cats.map(([c, it]) => '<li><a href="' + SP.category(c) + '">' + esc(c) + ' <small>' + it.length + '</small></a></li>').join('') + '</ul>'
        + (catEntries.length > cats.length ? '<p class="sp-note"><a href="/soko/">Kategoria zote →</a></p>' : '') + '</section>' : '')
      + (recent.length ? '<section class="sp-sec"><h2>Bidhaa zilizoongezwa karibuni</h2>' + grid(recent) + '</section>'
        : '<p class="sp-empty">Bidhaa za umma zitaonekana hapa zikishachapishwa. ' + act('ongeza-bidhaa', 'Tangaza bidhaa ya kwanza') + '</p>')
      + '<section class="sp-sec"><h2>Kabla ya kulipa</h2><p>Kwa sasa SokoHai haishikilii malipo ya wanunuzi (escrow na malipo ndani ya mfumo hayajawashwa). Kagua bidhaa kabla ya kulipa na usome <a href="/mwongozo/">miongozo ya kununua kwa usalama</a> na <a href="/ulinzi/">jinsi SokoHai inavyolinda pande zote mbili</a>.</p></section>'
      + en('<p>Discover products from many sellers on SokoHai. Search by category, type, price and location, then contact the seller through SokoHai chat. In-app payment and escrow are not active yet: inspect an item before you pay.</p>')
      + related('/bidhaa/');
    page({ path: '/bidhaa/', title: 'Gundua Bidhaa | SokoHai', description: 'Gundua bidhaa kutoka kwa wauzaji mbalimbali kwenye SokoHai. Tafuta bidhaa kwa makundi, aina, bei, eneo na sifa zake, kisha wasiliana na muuzaji.',
      h1: 'Gundua Bidhaa', kicker: 'SokoHai · Bidhaa', lead: 'Bidhaa za umma ' + products.length + ' kutoka kwa wauzaji wa SokoHai. Tafuta kwa kategoria, aina, bei na eneo, kisha wasiliana na muuzaji.',
      body, crumbs: [['/', 'SokoHai'], ['/bidhaa/', 'Bidhaa']], jsonld: recent.length ? [itemListLd(recent, 'Bidhaa zilizoongezwa karibuni')] : [] });
  }

  // ---------------------------------------------------------------- /huduma/
  {
    const recent = newest(services).slice(0, 16);
    const kinds = new Map(); services.forEach(d => { const k = svcKind(d); if (k) kinds.set(k, (kinds.get(k) || 0) + 1); });
    const kindList = [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
    const body =
      '<section class="sp-sec"><h2>Unachoweza kufanya hapa</h2>' + list([
        ['Tafuta mtoa huduma', 'Mafundi, wataalamu na watoa huduma wa aina mbalimbali: huduma za mahali ulipo, mtandaoni, chakula na ukodishaji.'],
        ['Linganisha', 'Angalia maelezo ya huduma, eneo linalohudumiwa (mkoa) na wasifu wa mtoa huduma.'],
        ['Wasiliana', 'Eleza unachohitaji na ukubaliane na mtoa huduma kupitia chat ya SokoHai.'],
      ]) + '<p class="sp-cta">' + act('huduma', 'Fungua huduma kwenye SokoHai') + act('ongeza-huduma', 'Anza kutoa huduma', true) + '</p></section>'
      + (kindList.length ? '<section class="sp-sec"><h2>Aina za huduma zilizopo</h2><nav class="sp-chips">' + kindList.map(([k, n]) => '<span class="sp-chip">' + esc(k) + ' <small>' + n + '</small></span>').join('') + '</nav>'
        + (services.length >= MIN_LIST ? '<p class="sp-note"><a href="/soko/huduma/">Orodha kamili ya huduma →</a></p>' : '') + '</section>' : '')
      + (recent.length ? '<section class="sp-sec"><h2>Huduma zilizoongezwa karibuni</h2>' + grid(recent) + '</section>'
        : '<p class="sp-empty">Huduma za umma zitaonekana hapa zikishachapishwa. ' + act('ongeza-huduma', 'Tangaza huduma yako') + '</p>')
      + '<section class="sp-sec"><h2>Kuchagua fundi au mtaalamu</h2><p>Omba maelezo ya kazi na bei kabla ya kuanza, na usome <a href="/mwongozo/">miongozo yetu</a>. Malipo ya huduma hayapiti SokoHai kwa sasa.</p></section>'
      + en('<p>Find services and connect with craftspeople, professionals and service providers on SokoHai. Compare service descriptions, the areas they serve and provider profiles, then talk through SokoHai chat.</p>')
      + related('/huduma/');
    page({ path: '/huduma/', title: 'Gundua Huduma | Watoa Huduma SokoHai', description: 'Tafuta huduma mbalimbali na ungana na mafundi, wataalamu na watoa huduma kupitia SokoHai. Chunguza aina za huduma, maeneo yanayohudumiwa na taarifa za watoa huduma.',
      h1: 'Gundua Huduma', kicker: 'SokoHai · Huduma', lead: 'Watoa huduma ' + services.length + ' wenye matangazo ya umma kwenye SokoHai.',
      body, crumbs: [['/', 'SokoHai'], ['/huduma/', 'Huduma']], jsonld: recent.length ? [itemListLd(recent, 'Huduma zilizoongezwa karibuni')] : [] });
  }

  // ---------------------------------------------------------------- /usafiri/
  {
    const recent = newest(transport).slice(0, 16);
    const body =
      '<section class="sp-sec"><h2>Usafiri kwenye SokoHai</h2>' + list([
        ['Watoa huduma za usafiri', 'Wasafirishaji wa watu na wa mizigo wanaweza kutangaza huduma zao: aina ya chombo, maeneo wanayohudumia na maelezo ya huduma.'],
        ['Tafuta na wasiliana', 'Tafuta usafiri ndani ya SokoHai na uwasiliane na msafirishaji kupitia chat kukubaliana safari na bei.'],
        ['Tangaza usafiri wako', 'Ukiwa msafirishaji, chapisha tangazo lako la usafiri na usimamie matangazo yako kutoka akaunti yako.'],
      ]) + '<p class="sp-cta">' + act('usafiri', 'Fungua usafiri kwenye SokoHai') + act('ongeza-usafiri', 'Tangaza usafiri wako', true) + act('usafiri-wangu', 'Simamia usafiri wangu', true) + '</p></section>'
      + (recent.length ? '<section class="sp-sec"><h2>Matangazo ya usafiri</h2>' + grid(recent) + '</section>' : '')
      + '<section class="sp-sec"><h2>Kisichopatikana bado</h2><p>Kuweka nafasi ya safari na kulipia ndani ya SokoHai, kupangiwa dereva kiotomatiki na ufuatiliaji wa oda za usafirishaji ni sehemu ya <b>awamu ya pili</b> na hazijawashwa. Kwa sasa makubaliano na malipo hufanywa moja kwa moja kati yako na msafirishaji.</p></section>'
      + en('<p>Find passenger and goods transport providers on SokoHai: vehicle types, service areas and contact through SokoHai chat. Paid booking, dispatch and delivery tracking are Phase 2 and are not active yet.</p>')
      + related('/usafiri/');
    page({ path: '/usafiri/', title: 'Gundua Usafiri na Usafirishaji | SokoHai', description: 'Tafuta huduma za usafiri na usafirishaji wa mizigo kupitia SokoHai. Gundua watoa huduma, aina za usafiri, maeneo wanayohudumia na taarifa za huduma zao.',
      h1: 'Usafiri na Usafirishaji', kicker: 'SokoHai · Usafiri', lead: 'Watoa huduma za usafiri wa watu na usafirishaji wa mizigo kwenye SokoHai.',
      body, crumbs: [['/', 'SokoHai'], ['/usafiri/', 'Usafiri']], jsonld: recent.length ? [itemListLd(recent, 'Matangazo ya usafiri')] : [] });
  }

  // ---------------------------------------------------------------- /ulinzi/
  {
    const body =
      '<section class="sp-sec"><h2>Pande zote mbili zinazingatiwa</h2><p>SokoHai inalenga kupunguza utapeli na udanganyifu mtandaoni kwa kulinda <b>mnunuzi na muuzaji kwa pamoja</b>: mnunuzi apate taarifa za kweli na njia ya kuripoti, na muuzaji alindwe dhidi ya maagizo na mawasiliano ya udanganyifu. Hakuna mfumo unaoweza kuondoa utapeli wote; tahadhari zako bado ni muhimu.</p></section>'
      + '<section class="sp-sec sp-status sp-status--on"><h2>Inayofanya kazi sasa</h2>' + list([
        ['Akaunti na usalama wa kuingia', 'Kuingia kwa barua pepe na nenosiri au akaunti ya Google, na kubadili nenosiri kupitia kiungo cha barua pepe.'],
        ['Kuripoti tangazo', 'Kila tangazo lina kitufe cha "Ripoti"; ripoti hufika kwa msimamizi wa SokoHai.'],
        ['Usimamizi wa matangazo', 'Msimamizi anaweza kuficha tangazo linalokiuka sera; tangazo likifichwa au kufutwa haliwi tena kwenye kurasa za umma.'],
        ['Kuzuia mtu kwenye chat', 'Unaweza kumzuia mtu asiendelee kukutumia ujumbe.'],
        ['Faragha kwenye kurasa za umma', 'Kurasa za umma zinaonyesha mkoa tu, si anwani kamili, na huondoa namba za simu na barua pepe kwenye maandishi ya tangazo.'],
        ['Sheria za ufikiaji wa data', 'Kila mtumiaji anaweza kubadilisha data yake tu; data binafsi za wengine hazisomeki.'],
        ['Msaada na sera', 'Kituo cha msaada, <a href="/community-guidelines.html">miongozo ya jamii</a>, <a href="/seller-policy.html">sera ya wauzaji</a> na <a href="/refund-policy.html">sera ya kughairi na migogoro</a>.'],
      ]) + '</section>'
      + '<section class="sp-sec sp-status sp-status--part"><h2>Inapatikana kwa sehemu</h2>' + list([
        ['Uthibitisho wa wauzaji', 'Muuzaji anaweza kuomba kuthibitishwa. Alama ya "amethibitishwa" huonekana tu kwa wauzaji waliothibitishwa na SokoHai; <b>si kila muuzaji amethibitishwa</b>.'],
        ['Kumbukumbu za usimamizi', 'Msimamizi ana kituo cha udhibiti cha watumiaji, majukumu na idhini. Kumbukumbu kamili za ukaguzi na mipaka ya matumizi (rate limits) zimejaribiwa na zinasubiri kuwashwa.'],
      ]) + '</section>'
      + '<section class="sp-sec sp-status sp-status--off"><h2>Awamu ya pili (haijawashwa)</h2>' + list([
        ['SokoPay na escrow', 'Kushikilia malipo hadi mnunuzi apokee bidhaa. <b>Haijawashwa</b>: SokoHai haishikilii pesa za wanunuzi kwa sasa.'],
        ['Malipo ndani ya mfumo', 'Checkout, uthibitisho wa malipo, marejesho (refunds) na malipo kwa wauzaji.'],
        ['Kuweka nafasi ya usafiri kwa malipo', 'Kulipia na kupangiwa usafiri ndani ya SokoHai.'],
      ]) + '<p class="sp-note">Mpaka sehemu hizi ziwashwe: kagua bidhaa au huduma kabla ya kulipa, kutana mahali salama, na usitume pesa kwa mtu usiyemfahamu.</p></section>'
      + '<section class="sp-sec"><h2>Ukikutana na tatizo</h2><p>Ripoti tangazo moja kwa moja kutoka ukurasa wake, mzuie mtu kwenye chat, au wasiliana na <a href="/support.html">kituo cha msaada</a>. Kwa maombi rasmi au ya kisheria tumia <a href="/contact.html">ukurasa wa mawasiliano</a>.</p>'
      + '<p class="sp-cta">' + act('jisajili', 'Fungua akaunti') + act('ingia', 'Ingia', true) + '</p></section>'
      + en('<p>SokoHai aims to reduce online fraud by protecting buyers and sellers together. Active today: account sign-in, listing reports reviewed by administrators, listing moderation, blocking in chat, privacy on public pages and data-access rules. Seller verification is partial: not every seller is verified. SokoPay escrow, in-app payment, refunds and paid transport booking are Phase 2 and are not active.</p>')
      + related('/ulinzi/');
    page({ path: '/ulinzi/', title: 'Ulinzi wa Wanunuzi na Wauzaji | SokoHai', description: 'Fahamu namna SokoHai inavyolenga kupunguza utapeli mtandaoni na kuimarisha ulinzi, uwazi na usimamizi wa shughuli za kibiashara kwa wanunuzi na wauzaji.',
      h1: 'Ulinzi wa Wanunuzi na Wauzaji', kicker: 'SokoHai · Ulinzi', lead: 'Kinachofanya kazi sasa, kinachopatikana kwa sehemu, na kilicho kwenye awamu ya pili — bila ahadi zisizo za kweli.',
      body, crumbs: [['/', 'SokoHai'], ['/ulinzi/', 'Ulinzi']] });
  }

  // ---------------------------------------------------------------- /usimamizi-wa-biashara/
  {
    const body =
      '<section class="sp-sec"><h2>Business OS ya SokoHai</h2><p>Baada ya kufungua duka lako, akaunti yako inapata <b>Business OS</b>: sehemu moja ya kusimamia matangazo na shughuli za biashara. Zana zilizoorodheshwa hapa ndizo zilizopo kwenye mfumo leo.</p></section>'
      + '<section class="sp-sec sp-status sp-status--on"><h2>Zana zinazopatikana</h2>' + list([
        ['Dashibodi kuu', 'Muhtasari wa duka lako na matangazo yako.'],
        ['Bidhaa Zangu', 'Ongeza, hariri, rudisha kwenye rasimu au ondoa bidhaa; bidhaa zilizoondolewa zinakaa kwenye pipa la kurejesha.'],
        ['Huduma na usafiri', 'Watoa huduma wana Huduma Hub yao, na wasafirishaji wana sehemu ya kusimamia matangazo ya usafiri.'],
        ['Stoo na hifadhi', 'Idadi ya bidhaa, kuingiza na kutoa stoo, wasambazaji na uhamisho kati ya matawi.'],
        ['Uchambuzi', 'Utendaji wa bidhaa, maarifa ya mauzo, mahitaji ya soko (wanunuzi wanatafuta nini) na kulinganisha bidhaa.'],
        ['POS — mauzo ya dukani', 'Kurekodi mauzo ya dukani; orodha ya bidhaa huhifadhiwa kwenye kifaa ili kutafuta kuendelee hata mtandao ukiwa dhaifu.'],
        ['Matumizi, gharama na wafanyakazi', 'Kurekodi matumizi ya biashara na kusimamia wafanyakazi.'],
        ['Wasifu wa biashara', 'Jina la duka, maelezo na eneo vinavyoonekana kwa wanunuzi.'],
      ]) + '<p class="sp-cta">' + act('dashibodi', 'Fungua Business OS') + act('bidhaa-zangu', 'Simamia bidhaa zangu', true) + act('ongeza-bidhaa', 'Ongeza bidhaa', true) + act('huduma-zangu', 'Simamia huduma', true) + act('wasifu', 'Wasifu wangu', true) + '</p>'
      + '<p class="sp-note">Viungo hivi vinafungua sehemu husika ndani ya SokoHai. Usipokuwa umeingia, utaombwa kuingia kwanza kisha utapelekwa moja kwa moja. Kama bado hujafungua duka, utaonyeshwa fomu ya kufungua duka.</p></section>'
      + '<section class="sp-sec"><h2>Mtandao dhaifu</h2>' + list([
        ['Kuchapisha bila mtandao', 'Mtandao ukikatika wakati wa kuchapisha bidhaa, tangazo huhifadhiwa kwenye kifaa na kutumwa lenyewe mtandao ukirudi (bila kuunda nakala).'],
        ['Kufungua app', 'Toleo la mwisho la app lililofunguliwa huhifadhiwa kwenye kifaa; bila mtandao utaona ukurasa wa "hakuna mtandao" badala ya kosa.'],
        ['Kinachohitaji mtandao', 'Kutafuta matangazo mapya, chat na kuingia kwenye akaunti vinahitaji mtandao.'],
      ]) + '</section>'
      + '<section class="sp-sec sp-status sp-status--off"><h2>Awamu ya pili (haijawashwa)</h2><p>Malipo ya SokoPay, escrow, checkout, marejesho, maombi ya usafirishaji wa oda na ufuatiliaji wa safari kwa malipo vipo kwenye mfumo lakini <b>havijawashwa</b>.</p></section>'
      + '<section class="sp-sec"><h2>Anza</h2><p class="sp-cta">' + act('jisajili', 'Fungua akaunti ya biashara') + act('ongeza-bidhaa', 'Anza kutangaza bidhaa', true) + act('ongeza-huduma', 'Anza kutoa huduma', true) + act('ongeza-usafiri', 'Anza kutangaza usafiri', true) + '</p></section>'
      + en('<p>SokoHai Business OS: a dashboard, product management (add, edit, unpublish, remove), service and transport listing hubs, stock and inventory, product and demand insights, an in-store POS, expenses, staff and a business profile. Listings can be saved on the device when the connection drops and are sent when it returns. Payments, escrow and paid delivery are Phase 2 and not active.</p>')
      + related('/usimamizi-wa-biashara/');
    page({ path: '/usimamizi-wa-biashara/', title: 'Usimamizi wa Biashara | SokoHai Business Tools', description: 'Simamia biashara yako kupitia SokoHai. Fahamu namna ya kusimamia bidhaa, huduma, matangazo, wasifu wa biashara na shughuli nyingine za kibiashara kupitia zana zinazopatikana kwenye mfumo.',
      h1: 'Usimamizi wa Biashara', kicker: 'SokoHai · Business OS', lead: 'Zana za kusimamia bidhaa, huduma, usafiri, stoo na shughuli za kila siku za biashara yako.',
      body, crumbs: [['/', 'SokoHai'], ['/usimamizi-wa-biashara/', 'Usimamizi wa Biashara']] });
  }
  return pages;
}
