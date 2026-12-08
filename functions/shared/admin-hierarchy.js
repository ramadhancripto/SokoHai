/* ============================================================================
 * shared/admin-hierarchy.js — Canonical Administrative Location Hierarchy
 * & Structured Matching (Tanzania 31 Regions -> Districts -> Wards/Locations)
 * ----------------------------------------------------------------------------
 * UMD module shared between browser UI (`html/08-modal-transport.html`,
 * service request modal, provider registration) and Cloud Functions
 * (`functions/shared/admin-hierarchy.js` via `functions/build-shared.js`).
 *
 * Supplements Firestore `location_directory` (when verified records exist) so
 * Region -> District -> Ward/Location selectors always work out of the box
 * without requiring free-text-only location matching.
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SKHAdminHierarchy = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* 31 Tanzania regions (matching shared/admin-regions.js) -> official districts */
  var TZ_DISTRICTS = {
    'Arusha': ['Arusha City', 'Arusha DC', 'Karatu', 'Longido', 'Meru', 'Monduli', 'Ngorongoro'],
    'Dar es Salaam': ['Ilala', 'Kinondoni', 'Temeke', 'Ubungo', 'Kigamboni'],
    'Dodoma': ['Dodoma City', 'Bahi', 'Chamwino', 'Chemba', 'Kondoa', 'Kondoa TC', 'Kongwa', 'Mpwapwa'],
    'Geita': ['Geita TC', 'Geita DC', 'Bukombe', 'Chato', 'Mbogwe', 'Nyang\'hwale'],
    'Iringa': ['Iringa MC', 'Iringa DC', 'Kilolo', 'Mafinga TC', 'Mufindi'],
    'Kagera': ['Bukoba MC', 'Bukoba DC', 'Biharamulo', 'Karagwe', 'Kyerwa', 'Missenyi', 'Muleba', 'Ngara'],
    'Katavi': ['Mpanda MC', 'Mlele', 'Mpimbwe', 'Nsimbo', 'Tanganyika'],
    'Kigoma': ['Kigoma Ujiji MC', 'Buhigwe', 'Kakonko', 'Kasulu TC', 'Kasulu DC', 'Kibondo', 'Kigoma DC', 'Uvinza'],
    'Kilimanjaro': ['Moshi MC', 'Moshi DC', 'Hai', 'Mwanga', 'Rombo', 'Same', 'Siha'],
    'Lindi': ['Lindi MC', 'Kilwa', 'Liwale', 'Mtama', 'Nachingwea', 'Ruangwa'],
    'Manyara': ['Babati TC', 'Babati DC', 'Hanang', 'Kiteto', 'Mbulu TC', 'Mbulu DC', 'Simanjiro'],
    'Mara': ['Musoma MC', 'Musoma DC', 'Bunda TC', 'Bunda DC', 'Butiama', 'Rorya', 'Serengeti', 'Tarime TC', 'Tarime DC'],
    'Mbeya': ['Mbeya City', 'Mbeya DC', 'Busokelo', 'Chunya', 'Kyela', 'Mbarali', 'Rungwe'],
    'Morogoro': ['Morogoro MC', 'Morogoro DC', 'Gairo', 'Ifakara TC', 'Kilombero', 'Kilosa', 'Malinyi', 'Mlimba', 'Mvomero', 'Ulanga'],
    'Mtwara': ['Mtwara Mikindani MC', 'Mtwara DC', 'Masasi TC', 'Masasi DC', 'Nanyamba TC', 'Nanyumbu', 'Newala TC', 'Newala DC', 'Tandahimba'],
    'Mwanza': ['Ilemela MC', 'Nyamagana MC', 'Buchosa', 'Kwimba', 'Magu', 'Misungwi', 'Sengerema', 'Ukerewe'],
    'Njombe': ['Njombe TC', 'Njombe DC', 'Ludewa', 'Makambako TC', 'Makete', 'Wanging\'ombe'],
    'Pwani': ['Kibaha TC', 'Kibaha DC', 'Bagamoyo', 'Chalinze', 'Kibiti', 'Kisarawe', 'Mafia', 'Mkuranga', 'Rufiji'],
    'Rukwa': ['Sumbawanga MC', 'Sumbawanga DC', 'Kalambo', 'Nkasi'],
    'Ruvuma': ['Songea MC', 'Songea DC', 'Madaba', 'Mbinga TC', 'Mbinga DC', 'Namtumbo', 'Nyasa', 'Tunduru'],
    'Shinyanga': ['Shinyanga MC', 'Shinyanga DC', 'Kahama MC', 'Kishapu', 'Msalala', 'Ushetu'],
    'Simiyu': ['Bariadi TC', 'Bariadi DC', 'Busega', 'Itilima', 'Maswa', 'Meatu'],
    'Singida': ['Singida MC', 'Singida DC', 'Ikungi', 'Iramba', 'Itigi', 'Manyoni', 'Mkalama'],
    'Songwe': ['Ileje', 'Mbozi', 'Momba', 'Songwe DC', 'Tunduma TC'],
    'Tabora': ['Tabora MC', 'Igunga', 'Kaliua', 'Nzega TC', 'Nzega DC', 'Sikonge', 'Urambo', 'Uyui'],
    'Tanga': ['Tanga City', 'Bumbuli', 'Handeni TC', 'Handeni DC', 'Kilindi', 'Korogwe TC', 'Korogwe DC', 'Lushoto', 'Mkinga', 'Muheza', 'Pangani'],
    'Mjini Magharibi': ['Mjini', 'Magharibi A', 'Magharibi B'],
    'Unguja Kaskazini': ['Kaskazini A', 'Kaskazini B'],
    'Unguja Kusini': ['Kati', 'Kusini'],
    'Pemba Kaskazini': ['Micheweni', 'Wete'],
    'Pemba Kusini': ['Chake Chake', 'Mkoani']
  };

  /* Common wards / shehias / commercial hubs by district (users may also enter any ward/location) */
  var TZ_WARDS = {
    'Ilala': ['Kariakoo', 'Kivukoni', 'Upanga Mashariki', 'Upanga Magharibi', 'Kisutu', 'Gerezani', 'Jangwani', 'Buguruni', 'Ilala', 'Vingunguti', 'Tabata', 'Segerea', 'Kinyerezi', 'Ukonga', 'Gongo la Mboto', 'Pugu', 'Chanika', 'Msongola', 'Mchikichini', 'Kipawa', 'Kiwalani'],
    'Kinondoni': ['Mwenge', 'Mikocheni', 'Msasani', 'Oysterbay', 'Masaki', 'Kawe', 'Mbezi Juu', 'Kunduchi', 'Bunju', 'Wazo', 'Kinondoni', 'Magomeni', 'Mwananyamala', 'Tandale', 'Kijitonyama', 'Hananasif', 'Makumbusho', 'Ndugumbi', 'Mabwepande', 'Makongo'],
    'Temeke': ['Temeke', 'Chang\'ombe', 'Keko', 'Kurasini', 'Mtoni', 'Tandika', 'Mbagala', 'Mbagala Kuu', 'Chamazi', 'Charambe', 'Toangoma', 'Yombo Vituka', 'Azimio', 'Sandali', 'Buza', 'Kilakala', 'Kibondemaji'],
    'Ubungo': ['Ubungo', 'Sinza', 'Manzese', 'Mabibo', 'Kimara', 'Mbezi', 'Msigani', 'Kibamba', 'Kwembe', 'Goba', 'Makuburi', 'Makurumla', 'Mburahati', 'Saranga'],
    'Kigamboni': ['Kigamboni', 'Kibada', 'Kimbiji', 'Kisarawe II', 'Mjimwema', 'Pembamnazi', 'Somangila', 'Tungi', 'Vijibweni'],
    'Arusha City': ['Sekei', 'Kaloleni', 'Kati', 'Levolosi', 'Ngarenaro', 'Unga Ltd', 'Sombetini', 'Daraja Mbili', 'Themi', 'Njiro', 'Kimandolu', 'Sakina', 'Elerai', 'Olasiti', 'Moshono', 'Baraa', 'Muriet', 'Terrat'],
    'Arusha DC': ['Ilboru', 'Ngaramtoni', 'Kisongo', 'Mateves', 'Oltrumet', 'Oljoro', 'Usa River'],
    'Meru': ['Usa River', 'Tengeru', 'Kikwe', 'Maji ya Chai', 'Akheri', 'King\'ori', 'Poli'],
    'Dodoma City': ['Madukani', 'Uhuru', 'Viwandani', 'Makole', 'Majengo', 'Kikuyu Kusini', 'Kikuyu Kaskazini', 'Kilimani', 'Nkuhungu', 'Nzuguni', 'Miyuji', 'Ihumwa', 'Dodoma Makulu', 'Tambukareli', 'Chamwino', 'Chang\'ombe', 'Kizota', 'Msalato'],
    'Nyamagana MC': ['Nyamagana', 'Pamba', 'Mirongo', 'Isamilo', 'Mbugani', 'Igogo', 'Mkuyuni', 'Butimba', 'Mkolani', 'Nyegezi', 'Buhongwa', 'Igoma', 'Mahina', 'Lwanhima'],
    'Ilemela MC': ['Kirumba', 'Kitangiri', 'Pasiansi', 'Nyakato', 'Buswelu', 'Ilemela', 'Buzuruga', 'Kiseke', 'Kawekamo', 'Nyamanoro', 'Mecco', 'Bugogwa'],
    'Mbeya City': ['Mwanjelwa', 'Iyunga', 'Sisimba', 'Maendeleo', 'Majengo', 'Ruanda', 'Forest', 'Sinde', 'Isyesye', 'Uyole', 'Iganzo', 'Nsalaga', 'Ilemi', 'Ilomba'],
    'Morogoro MC': ['Boma', 'Mji Mkuu', 'Mji Mpya', 'Sabasaba', 'Mazimbu', 'Kihonda', 'Kihonda Maghorofani', 'Kilakala', 'Kingolwira', 'Bigwa', 'Msamvu', 'Mwembesongo', 'Mlimani', 'Mafiga'],
    'Moshi MC': ['Mawenzi', 'Bondeni', 'Kiusa', 'Majengo', 'Kilimanjaro', 'Rau', 'Shanty Town', 'Soweto', 'Pasua', 'Msaranga', 'Njoro', 'Kiboriloni', 'Longuo B', 'Korongoni'],
    'Tanga City': ['Central', 'Ngamiani Kaskazini', 'Ngamiani Kati', 'Ngamiani Kusini', 'Chumbageni', 'Majengo', 'Makorora', 'Mabawa', 'Mzingani', 'Mwanzange', 'Msambweni', 'Nguvumali', 'Raskazone', 'Duga', 'Pongwe'],
    'Kibaha TC': ['Maili Moja', 'Tumbi', 'Picha ya Ndege', 'Kongowe', 'Msangani', 'Mkuza', 'Pangani', 'Visiga', 'Tangini'],
    'Bagamoyo': ['Dunda', 'Magomeni', 'Nianjema', 'Zinga', 'Kerege', 'Mapinga', 'Kiromo'],
    'Chalinze': ['Bwilingu', 'Msoga', 'Lugoba', 'Chalinze', 'Vigwaza', 'Ubenazomozi'],
    'Iringa MC': ['Gangilonga', 'Kihesa', 'Mkwawa', 'Mwangata', 'Makorongoni', 'Kitanzini', 'Ilala', 'Mshindo', 'Ruaha', 'Ipogolo'],
    'Tabora MC': ['Gongoni', 'Kanyenye', 'Chemchem', 'Ipuli', 'Isevya', 'Kiloleni', 'Kitete', 'Mboka', 'Ng\'ambo'],
    'Kahama MC': ['Kahama Mjini', 'Majengo', 'Malunga', 'Nyasubi', 'Nyahanga', 'Mhongolo', 'Zongomera'],
    'Shinyanga MC': ['Mjini', 'Ngokolo', 'Ndala', 'Kambarage', 'Ibinzamata', 'Kitangili', 'Lubaga'],
    'Mtwara Mikindani MC': ['Shangani', 'Reli', 'Majengo', 'Chikongola', 'Rahaleo', 'Vigaeni', 'Magengeni', 'Mikindani'],
    'Songea MC': ['Mjini', 'Majengo', 'Lizaboni', 'Bombambili', 'Matarawe', 'Mfaranyaki', 'Msamala', 'Ruvuma'],
    'Singida MC': ['Ipembe', 'Majengo', 'Mitunduruni', 'Mingaa', 'Kindai', 'Mughanga', 'Utemini', 'Misuna'],
    'Kigoma Ujiji MC': ['Kigoma', 'Mwanga Kaskazini', 'Mwanga Kusini', 'Gungu', 'Bangwe', 'Katubuka', 'Ujiji', 'Kibirizi'],
    'Bukoba MC': ['Bilele', 'Bakoba', 'Hamugembe', 'Kashai', 'Miembeni', 'Rwamishenye', 'Nshambya', 'Kitendaguro'],
    'Musoma MC': ['Mukendo', 'Kitaji', 'Mwigobero', 'Nyamatare', 'Nyakato', 'Iringo', 'Kamunyonge', 'Bweri'],
    'Sumbawanga MC': ['Kizwite', 'Chanji', 'Katandala', 'Majengo', 'Malangali', 'Mazwi', 'Msua', 'Izía'],
    'Njombe TC': ['Njombe Mjini', 'Ramadhani', 'Mji Mwema', 'Kifanya', 'Yakobi', 'Uwemba'],
    'Makambako TC': ['Makambako', 'Mjimwema', 'Mwembetogwa', 'Lyamkena', 'Mlowa', 'Kitandililo'],
    'Tunduma TC': ['Kaloleni', 'Majengo', 'Mpemba', 'Sogea', 'Mwaka', 'Chipaka', 'Chapwa'],
    'Geita TC': ['Kalangalala', 'Nyankumbu', 'Buhalahala', 'Bombambili', 'Mtakuja'],
    'Babati TC': ['Babati', 'Bagara', 'Maisaka', 'Nangara', 'Sigino'],
    'Mjini': ['Stone Town / Mji Mkongwe', 'Darajani', 'Malindi', 'Vikokotoni', 'Kikwajuni', 'Michensani', 'Jang\'ombe', 'Mwembeladu', 'Mlandege'],
    'Magharibi A': ['Bububu', 'Mtoni', 'Mbuzini', 'Mwera', 'Mfenesini', 'Kama'],
    'Magharibi B': ['Chukwani', 'Fumba', 'Fuoni', 'Kiembesamaki', 'Mwanakwerekwe', 'Mbweni', 'Tomondo'],
    'Chake Chake': ['Chake Chake', 'Tibirinzi', 'Machomane', 'Wawi', 'Gombani']
  };

  /* Alias map for free-text / legacy region names */
  var REGION_ALIASES = {
    'dar': 'Dar es Salaam', 'dsm': 'Dar es Salaam', 'dar-es-salaam': 'Dar es Salaam', 'dar es salaam': 'Dar es Salaam',
    'moro': 'Morogoro', 'dom': 'Dodoma', 'mza': 'Mwanza', 'ars': 'Arusha', 'mby': 'Mbeya',
    'kili': 'Kilimanjaro', 'moshi': 'Kilimanjaro', 'coast': 'Pwani', 'pwani': 'Pwani',
    'zanzibar': 'Mjini Magharibi', 'unguja': 'Mjini Magharibi', 'pemba': 'Pemba Kusini',
    'bukoba': 'Kagera', 'songea': 'Ruvuma', 'sumbawanga': 'Rukwa', 'musoma': 'Mara',
    'babati': 'Manyara', 'mpanda': 'Katavi', 'kahama': 'Shinyanga', 'tunduma': 'Songwe'
  };

  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s'-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function listRegions(country) {
    var c = String(country || 'TZ').toUpperCase();
    if (c === 'TZ') return Object.keys(TZ_DISTRICTS);
    return Object.keys(TZ_DISTRICTS);
  }

  function resolveRegion(name) {
    var raw = String(name || '').trim();
    if (!raw) return '';
    var k = norm(raw);
    if (REGION_ALIASES[k]) return REGION_ALIASES[k];
    var regions = Object.keys(TZ_DISTRICTS);
    for (var i = 0; i < regions.length; i++) {
      if (norm(regions[i]) === k) return regions[i];
    }
    for (var j = 0; j < regions.length; j++) {
      var rk = norm(regions[j]);
      if (k.indexOf(rk) !== -1 || rk.indexOf(k) !== -1) return regions[j];
    }
    return raw;
  }

  function listDistricts(region) {
    var canon = resolveRegion(region);
    return (TZ_DISTRICTS[canon] || []).slice();
  }

  function listWards(district) {
    var dRaw = String(district || '').trim();
    if (!dRaw) return [];
    if (TZ_WARDS[dRaw]) return TZ_WARDS[dRaw].slice();
    var dk = norm(dRaw);
    var keys = Object.keys(TZ_WARDS);
    for (var i = 0; i < keys.length; i++) {
      if (norm(keys[i]) === dk) return TZ_WARDS[keys[i]].slice();
    }
    return [];
  }

  function resolveDistrict(region, district) {
    var raw = String(district || '').trim();
    if (!raw) return '';
    var list = listDistricts(region);
    var dk = norm(raw);
    for (var i = 0; i < list.length; i++) {
      if (norm(list[i]) === dk) return list[i];
    }
    for (var j = 0; j < list.length; j++) {
      var lk = norm(list[j]).replace(/\b(city|mc|dc|tc)\b/g, '').trim();
      var dkClean = dk.replace(/\b(city|mc|dc|tc)\b/g, '').trim();
      if (lk && dkClean && (lk === dkClean || lk.indexOf(dkClean) !== -1 || dkClean.indexOf(lk) !== -1)) {
        return list[j];
      }
    }
    return raw;
  }

  function formatLocationLabel(loc) {
    if (!loc) return '';
    if (typeof loc === 'string') return loc.trim();
    var parts = [loc.ward, loc.district, loc.region].map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    var unique = [];
    parts.forEach(function (p) {
      if (!unique.some(function (u) { return norm(u) === norm(p); })) unique.push(p);
    });
    if (loc.addressNote && String(loc.addressNote).trim()) {
      var note = String(loc.addressNote).trim();
      if (!unique.some(function (u) { return norm(u) === norm(note); })) unique.unshift(note);
    }
    return unique.join(', ');
  }

  var OTHER_WARD_VALUE = '__other__';

  /**
   * [HARDENING B4 2026-12-07] Validate a manually entered ward/shehia name when
   * an official ward is not yet listed in the compact starter dataset.
   * Rejects URLs, phone numbers, emails, control chars, or excessive length.
   */
  function validateManualWard(raw) {
    var s = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || s.length < 2) {
      return { ok: false, error: 'ward_manual_too_short', message: 'Andika jina la Kata / Eneo lenye angalau herufi 2.' };
    }
    if (s.length > 60) {
      return { ok: false, error: 'ward_manual_too_long', message: 'Jina la Kata / Eneo lisizidi herufi 60.' };
    }
    if (/(?:https?:\/\/|www\.|@)/i.test(s) || /\+?\d[\d\s\-]{6,}\d/.test(s)) {
      return { ok: false, error: 'ward_manual_invalid_chars', message: 'Usiweke namba ya simu, barua pepe au kiungo kwenye jina la Kata.' };
    }
    if (!/^[A-Za-z0-9\u00C0-\u024F\s'\-\.\/(),]+$/.test(s)) {
      return { ok: false, error: 'ward_manual_invalid_chars', message: 'Tumia herufi na namba za kawaida kwa jina la Kata.' };
    }
    return { ok: true, ward: s };
  }

  /**
   * [HARDENING B4 2026-12-07] Hook to register official lazy-loaded per-region ward
   * datasets at runtime without inflating the initial frontend bundle.
   * map: { "<District Name>": ["Ward 1", "Ward 2", ...] }
   */
  function registerRegionWards(districtWardsMap) {
    if (!districtWardsMap || typeof districtWardsMap !== 'object') return 0;
    var added = 0;
    Object.keys(districtWardsMap).forEach(function (dist) {
      var list = districtWardsMap[dist];
      if (!Array.isArray(list) || !list.length) return;
      var cur = Array.isArray(TZ_WARDS[dist]) ? TZ_WARDS[dist].slice() : [];
      var seen = new Set(cur.map(norm));
      list.forEach(function (w) {
        var cw = String(w || '').trim();
        if (cw && !seen.has(norm(cw))) { cur.push(cw); seen.add(norm(cw)); added++; }
      });
      TZ_WARDS[dist] = cur;
    });
    return added;
  }

  /**
   * Normalize and validate a structured administrative location:
   *   { country?, region, district, ward?, wardCustom?, manualWard?, addressNote?, locationId? }
   * Returns { ok, error?, location }
   */
  function validateAdminLocation(input, opts) {
    opts = opts || {};
    if (!input || typeof input !== 'object') {
      return { ok: false, error: 'location_required', message: 'Chagua Mkoa na Wilaya.' };
    }
    var country = String(input.country || 'TZ').toUpperCase().slice(0, 4);
    var rawRegion = String(input.region || '').trim();
    var rawDistrict = String(input.district || '').trim();
    var rawWard = String(input.ward || input.location || input.shehia || '').trim();
    var rawCustomWard = String(input.wardCustom || input.manualWard || '').trim();
    var isManualWard = rawWard === OTHER_WARD_VALUE || (!rawWard && !!rawCustomWard) || input.wardSource === 'manual';
    var ward = '';
    var wardSource = 'none';
    if (isManualWard) {
      var targetCustom = rawWard === OTHER_WARD_VALUE ? rawCustomWard : (rawCustomWard || rawWard);
      if (targetCustom) {
        var mw = validateManualWard(targetCustom);
        if (!mw.ok) return mw;
        ward = mw.ward;
        wardSource = 'manual';
      } else if (rawWard === OTHER_WARD_VALUE) {
        return { ok: false, error: 'ward_manual_required', message: 'Umechagua "Kata nyingine" — tafadhali andika jina la Kata / Eneo.' };
      }
    } else if (rawWard) {
      ward = rawWard.slice(0, 120);
      wardSource = 'official';
    }
    var addressNote = String(input.addressNote || input.landmark || input.street || '').trim().slice(0, 180);
    var locationId = input.locationId ? String(input.locationId).trim().slice(0, 120) : null;

    var region = resolveRegion(rawRegion).slice(0, 80);
    if (!region || region.length < 2) {
      return { ok: false, error: 'region_required', message: 'Mkoa unahitajika.' };
    }
    if (country === 'TZ' && opts.strictRegion !== false && !Object.prototype.hasOwnProperty.call(TZ_DISTRICTS, region)) {
      return { ok: false, error: 'region_invalid', message: 'Chagua Mkoa halali wa Tanzania.' };
    }
    var district = resolveDistrict(region, rawDistrict).slice(0, 80);
    if (opts.requireDistrict !== false && (!district || district.length < 2)) {
      return { ok: false, error: 'district_required', message: 'Wilaya inahitajika.' };
    }
    if (country === 'TZ' && district && TZ_DISTRICTS[region]) {
      var known = TZ_DISTRICTS[region].some(function (d) { return norm(d) === norm(district); });
      if (!known) {
        if (opts.strictDistrict) {
          return { ok: false, error: 'district_invalid', message: 'Wilaya haiendani na Mkoa uliochaguliwa.' };
        }
        // Reject when the given district officially belongs to a DIFFERENT TZ region
        var dkCheck = norm(district);
        var otherRegs = Object.keys(TZ_DISTRICTS);
        for (var oi = 0; oi < otherRegs.length; oi++) {
          if (otherRegs[oi] === region) continue;
          if (TZ_DISTRICTS[otherRegs[oi]].some(function (od) { return norm(od) === dkCheck; })) {
            return { ok: false, error: 'district_mismatch', message: 'Wilaya "' + district + '" iko mkoa wa ' + otherRegs[oi] + ', si ' + region + '.' };
          }
        }
      }
    }
    var knownWards = district ? listWards(district) : [];
    if (ward && wardSource === 'official' && knownWards.length > 0) {
      var matchedPreset = knownWards.find(function (kw) { return norm(kw) === norm(ward); });
      if (matchedPreset) {
        ward = matchedPreset;
      } else {
        // Accept non-preset ward names safely if they pass manual validation
        var mwFallback = validateManualWard(ward);
        if (!mwFallback.ok) return mwFallback;
        ward = mwFallback.ward;
        wardSource = 'manual';
      }
    } else if (ward && wardSource === 'official' && knownWards.length === 0) {
      var mwNoPreset = validateManualWard(ward);
      if (!mwNoPreset.ok) return mwNoPreset;
      ward = mwNoPreset.ward;
      wardSource = 'manual';
    }
    if (opts.requireWard === true && !ward) {
      return { ok: false, error: 'ward_required', message: 'Kata / Eneo linahitajika.' };
    }
    var loc = {
      country: country,
      region: region,
      district: district,
      ward: ward,
      wardSource: wardSource,
      addressNote: addressNote,
      locationId: locationId,
      hasPresetWards: knownWards.length > 0,
      label: formatLocationLabel({ region: region, district: district, ward: ward, addressNote: addressNote })
    };
    return { ok: true, location: loc };
  }

  /* Parse capacity text/number into kg */
  function parseCapacityKg(val) {
    if (val == null || val === '') return null;
    if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : null;
    var s = String(val).toLowerCase().replace(/,/g, '').trim();
    var m = s.match(/(\d+(?:\.\d+)?)\s*(tani|tons?|tonnes?|t\b|kg|kilo|kilograms?|g\b)?/);
    if (!m) return null;
    var num = parseFloat(m[1]);
    if (!Number.isFinite(num) || num <= 0) return null;
    var unit = m[2] || 'kg';
    if (unit === 't' || unit.indexOf('ton') === 0 || unit === 'tani') return num * 1000;
    if (unit === 'g') return num / 1000;
    return num;
  }

  /* Flexible vehicle type grouping */
  var VEHICLE_GROUPS = {
    boda: ['boda', 'bodaboda', 'pikipiki', 'motorcycle', 'motorbike', 'bike', 'bicycle', 'courier', 'foot courier', 'bicycle / courier'],
    bajaji: ['bajaji', 'bajaj', 'tuk tuk', 'tuktuk', 'three wheeler', 'tricycle', 'guta'],
    car: ['car', 'taxi', 'sedan', 'gari', 'gari ndogo', 'saloon', 'suv', 'bolt', 'cab', 'noah', 'alphard', 'noah / alphard'],
    pickup: ['pickup', 'pick-up', 'kirikuu', 'townace', 'hiace', 'hiace / minibus', 'van', 'mini van', 'minivan', 'suzuki carry'],
    truck_small: ['canter', 'dyna', 'light truck', 'lori dogo', 'box truck', '2 ton', '3 ton', '4 ton'],
    truck_heavy: ['fuso', 'scania', 'semi', 'trailer', 'lori', 'truck', 'malori', 'cargo truck', 'freight', 'howo', 'tipper', 'tanker', 'flatbed', 'lowbed', 'flatbed / lowbed', 'refrigerated truck', 'reefer', 'tow truck'],
    bus: ['bus', 'basi', 'coaster', 'shuttle', 'express', 'parcel bus'],
    marine: ['boat', 'ferry', 'jahazi', 'dhow', 'boat / ferry']
  };

  function vehicleFamily(v) {
    var k = norm(v);
    if (!k || k === 'any' || k === 'yoyote' || k === 'all') return 'any';
    if (k === 'truck' || k === 'lori' || k === 'malori') return 'truck_any';
    var fams = Object.keys(VEHICLE_GROUPS);
    // Exact match first
    for (var i = 0; i < fams.length; i++) {
      if (VEHICLE_GROUPS[fams[i]].indexOf(k) !== -1) return fams[i];
    }
    // Substring match second
    for (var i2 = 0; i2 < fams.length; i2++) {
      var arr = VEHICLE_GROUPS[fams[i2]];
      for (var j = 0; j < arr.length; j++) {
        if (k.indexOf(arr[j]) !== -1 || arr[j].indexOf(k) !== -1) return fams[i2];
      }
    }
    return k;
  }

  function vehiclesCompatible(providerVehicle, requestedVehicle) {
    var rf = vehicleFamily(requestedVehicle);
    if (rf === 'any') return true;
    var pf = vehicleFamily(providerVehicle);
    if (pf === 'any') return true; // provider accepts general requests if unspecified
    if (pf === rf) return true;
    if (rf === 'truck_any' && (pf === 'truck_small' || pf === 'truck_heavy' || pf === 'truck_any')) return true;
    if (pf === 'truck_any' && (rf === 'truck_small' || rf === 'truck_heavy')) return true;
    if (rf === 'truck_small' && pf === 'truck_heavy') return true; // heavy truck can carry light truck load
    // Allow raw token substring match too
    var pn = norm(providerVehicle), rn = norm(requestedVehicle);
    return pn.indexOf(rn) !== -1 || rn.indexOf(pn) !== -1;
  }

  function toArray(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') return v.split(/[,;>|→\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return [];
  }

  function collectProviderGeo(provider) {
    var regions = new Set();
    var districts = new Set();
    var wards = new Set();
    var textChunks = [];

    toArray(provider.serviceRegions).concat(toArray(provider.regions), toArray(provider.coveredRegions), toArray(provider.activeRegions)).forEach(function (r) {
      if (norm(r) === 'nationwide') return;
      var cr = resolveRegion(r);
      if (cr) regions.add(norm(cr));
      textChunks.push(r);
    });
    ['region', 'pickupRegion', 'fromRegion', 'toRegion', 'originRegion', 'destinationRegion', 'baseRegion'].forEach(function (k) {
      if (provider[k]) {
        var cr = resolveRegion(provider[k]);
        if (cr) regions.add(norm(cr));
        textChunks.push(provider[k]);
      }
    });
    toArray(provider.serviceDistricts).concat(toArray(provider.districts)).forEach(function (d) {
      if (d) districts.add(norm(d));
      textChunks.push(d);
    });
    ['district', 'fromDistrict', 'toDistrict', 'baseDistrict'].forEach(function (k) {
      if (provider[k]) { districts.add(norm(provider[k])); textChunks.push(provider[k]); }
    });
    toArray(provider.serviceWards).concat(toArray(provider.wards)).forEach(function (w) {
      if (w) wards.add(norm(w));
      textChunks.push(w);
    });
    ['ward', 'fromWard', 'toWard', 'baseWard'].forEach(function (k) {
      if (provider[k]) { wards.add(norm(provider[k])); textChunks.push(provider[k]); }
    });
    toArray(provider.serviceAreas).concat(toArray(provider.routes), toArray(provider.routeStops), toArray(provider.hubs)).forEach(function (item) {
      if (item && typeof item === 'object') {
        if (item.region) regions.add(norm(resolveRegion(item.region)));
        if (item.fromRegion) regions.add(norm(resolveRegion(item.fromRegion)));
        if (item.toRegion) regions.add(norm(resolveRegion(item.toRegion)));
        if (item.district) districts.add(norm(item.district));
        if (item.fromDistrict) districts.add(norm(item.fromDistrict));
        if (item.toDistrict) districts.add(norm(item.toDistrict));
        if (item.ward) wards.add(norm(item.ward));
        if (item.from) textChunks.push(item.from);
        if (item.to) textChunks.push(item.to);
        if (item.label) textChunks.push(item.label);
      } else if (item) {
        textChunks.push(String(item));
      }
    });
    ['fromLocation', 'toLocation', 'fullRoute', 'route', 'location', 'area', 'city', 'operatingArea', 'title'].forEach(function (k) {
      if (provider[k]) textChunks.push(String(provider[k]));
    });

    var blob = ' ' + norm(textChunks.join(' | ')) + ' ';
    var allRegs = Object.keys(TZ_DISTRICTS);
    for (var i = 0; i < allRegs.length; i++) {
      var rk = norm(allRegs[i]);
      if (blob.indexOf(' ' + rk + ' ') !== -1) regions.add(rk);
    }
    Object.keys(REGION_ALIASES).forEach(function (alias) {
      if (alias.length >= 3 && blob.indexOf(' ' + alias + ' ') !== -1) {
        regions.add(norm(REGION_ALIASES[alias]));
      }
    });
    return {
      regions: regions,
      districts: districts,
      wards: wards,
      blob: blob,
      nationwide: provider.nationwide === true || blob.indexOf(' nationwide ') !== -1 || blob.indexOf(' tanzania nzima ') !== -1 || blob.indexOf(' mikoa yote ') !== -1
    };
  }

  function endpointMatchLevel(geo, loc) {
    if (!loc || !loc.region) return { hit: false, level: 'none', points: 0 };
    if (geo.nationwide) return { hit: true, level: 'nationwide', points: 20 };
    var rk = norm(resolveRegion(loc.region));
    var dk = norm(loc.district || '');
    var dkCore = dk.replace(/\b(city|mc|dc|tc)\b/g, '').trim();
    var wk = norm(loc.ward || '');

    var wardHit = Boolean(wk && (geo.wards.has(wk) || (wk.length >= 3 && geo.blob.indexOf(' ' + wk + ' ') !== -1)));
    var distHit = Boolean(dk && (
      geo.districts.has(dk)
      || (dkCore && Array.from(geo.districts).some(function (gd) { return gd === dkCore || gd.replace(/\b(city|mc|dc|tc)\b/g, '').trim() === dkCore; }))
      || (dkCore && dkCore.length >= 3 && geo.blob.indexOf(' ' + dkCore + ' ') !== -1)
    ));
    var regHit = Boolean(rk && (geo.regions.has(rk) || geo.blob.indexOf(' ' + rk + ' ') !== -1));

    if (wardHit) return { hit: true, level: 'ward', points: 60 };
    if (distHit) return { hit: true, level: 'district', points: 45 };
    if (regHit) return { hit: true, level: 'region', points: 30 };
    return { hit: false, level: 'none', points: 0 };
  }

  /**
   * Evaluate whether a transport provider matches a structured request.
   * req: { pickup, destination, vehicleType?, cargoWeightKg?, excludeUid?, serviceCategory? }
   */
  function matchTransportProvider(provider, req) {
    if (!provider || typeof provider !== 'object') return { eligible: false, reason: 'invalid_provider' };
    var uid = String(provider.uid || provider.userId || provider.ownerId || '').trim();
    if (!uid) return { eligible: false, reason: 'missing_uid' };
    if (req && req.excludeUid && uid === String(req.excludeUid)) return { eligible: false, reason: 'self_request' };

    // Account active check
    if (provider.suspended === true || provider.isSuspended === true || provider.banned === true) {
      return { eligible: false, reason: 'account_suspended' };
    }
    var accSt = norm(provider.accountStatus || '');
    if (accSt && ['suspended', 'banned', 'disabled', 'deleted', 'inactive'].indexOf(accSt) !== -1) {
      return { eligible: false, reason: 'account_inactive' };
    }
    var listSt = norm(provider.status || '');
    if (listSt && ['paused', 'archived', 'deleted', 'rejected', 'inactive', 'suspended', 'hidden'].indexOf(listSt) !== -1) {
      return { eligible: false, reason: 'listing_inactive' };
    }
    if (provider.adminHidden === true) return { eligible: false, reason: 'listing_hidden' };

    // Availability check
    var availSt = norm(provider.availabilityStatus || '');
    if (provider.online === false || provider.available === false || availSt === 'offline' || availSt === 'unavailable' || availSt === 'busy') {
      return { eligible: false, reason: 'provider_unavailable' };
    }

    // Vehicle type check
    var reqVeh = req && req.vehicleType ? String(req.vehicleType).trim() : '';
    if (reqVeh && !vehiclesCompatible(provider.vehicleType || provider.vehicle || '', reqVeh)) {
      return { eligible: false, reason: 'vehicle_mismatch' };
    }

    // Capacity check
    var needKg = Number((req && (req.cargoWeightKg || req.weight)) || 0);
    var capKg = parseCapacityKg(provider.maxWeightKg != null ? provider.maxWeightKg : (provider.maxWeight || provider.capacity));
    if (needKg > 0 && capKg != null && capKg < needKg) {
      return { eligible: false, reason: 'capacity_insufficient', capKg: capKg, needKg: needKg };
    }

    // Route & service-area check
    var geo = collectProviderGeo(provider);
    var pMatch = endpointMatchLevel(geo, req && req.pickup);
    var dMatch = endpointMatchLevel(geo, req && req.destination);
    var sameRegion = req && req.pickup && req.destination
      && norm(resolveRegion(req.pickup.region)) === norm(resolveRegion(req.destination.region));

    // Must cover BOTH endpoints for inter-region, OR pickup/local area for same-region
    // (For inter-region with explicit direct route check: allow both-endpoints exact OR registered corridor)
    var routeHit = false;
    var matchType = 'none';
    if (pMatch.hit && dMatch.hit) {
      routeHit = true;
      matchType = sameRegion ? 'local_' + pMatch.level : 'corridor_' + pMatch.level + '_' + dMatch.level;
    } else if (sameRegion && (pMatch.hit || dMatch.hit)) {
      routeHit = true;
      matchType = 'same_region_partial';
    } else if (!sameRegion && pMatch.hit && (provider.acceptsInterRegion === true || geo.nationwide)) {
      routeHit = true;
      matchType = 'origin_inter_region';
    }

    if (!routeHit) {
      return { eligible: false, reason: 'area_mismatch', pickupLevel: pMatch.level, destinationLevel: dMatch.level };
    }

    var score = pMatch.points + dMatch.points;
    if (pMatch.hit && dMatch.hit) score += 30;
    if (reqVeh && vehicleFamily(provider.vehicleType) === vehicleFamily(reqVeh)) score += 15;
    if (provider.verified === true || provider.isVerified === true || provider.verificationStatus === 'verified') score += 10;
    score += Math.min(25, (Number(provider.rating) || 0) * 5);

    return {
      eligible: true,
      uid: uid,
      score: Math.round(score),
      exact: pMatch.hit && dMatch.hit,
      matchType: matchType,
      pickupLevel: pMatch.level,
      destinationLevel: dMatch.level,
      capacityKg: capKg
    };
  }

  /**
   * Evaluate whether a published service matches an open two-way service request.
   */
  function matchServiceProvider(service, req) {
    if (!service || typeof service !== 'object') return { eligible: false, reason: 'invalid_service' };
    var uid = String(service.userId || service.ownerId || service.uid || '').trim();
    if (!uid) return { eligible: false, reason: 'missing_uid' };
    if (req && req.excludeUid && uid === String(req.excludeUid)) return { eligible: false, reason: 'self_request' };
    if (service.adminHidden === true || service.deleted === true) return { eligible: false, reason: 'hidden' };
    var st = norm(service.status || 'active');
    if (['paused', 'archived', 'deleted', 'rejected', 'inactive', 'suspended', 'hidden'].indexOf(st) !== -1) {
      return { eligible: false, reason: 'paused' };
    }
    if (service.suspended === true || service.isSuspended === true || service.banned === true) {
      return { eligible: false, reason: 'account_suspended' };
    }
    if (service.available === false || norm(service.availabilityStatus || '') === 'offline') {
      return { eligible: false, reason: 'unavailable' };
    }

    // Category / keyword match
    var reqCat = norm((req && req.category) || '');
    var reqTitle = norm((req && (req.title || req.query)) || '');
    var svcBlob = ' ' + norm([
      service.category, service.categoryId, service.subcategory, service.groupType,
      service.section, service.title, service.name, service.description,
      toArray(service.tags).join(' '), toArray(service.skills).join(' ')
    ].filter(Boolean).join(' ')) + ' ';

    var catScore = 0;
    if (reqCat && reqCat !== 'all' && reqCat !== 'other' && reqCat !== 'nyingine') {
      var catTokens = reqCat.split(' ').filter(function (w) { return w.length >= 3; });
      if (svcBlob.indexOf(' ' + reqCat + ' ') !== -1 || norm(service.category || '') === reqCat || norm(service.categoryId || '') === reqCat) {
        catScore = 50;
      } else if (catTokens.some(function (t) { return svcBlob.indexOf(t) !== -1; })) {
        catScore = 30;
      } else {
        return { eligible: false, reason: 'category_mismatch' };
      }
    } else {
      catScore = 15;
    }
    if (reqTitle) {
      var titleWords = reqTitle.split(' ').filter(function (w) { return w.length >= 3; });
      var wordHits = titleWords.filter(function (w) { return svcBlob.indexOf(w) !== -1; }).length;
      catScore += Math.min(25, wordHits * 8);
    }

    // Location check (online/remote services match nationwide!)
    var isOnline = norm(service.groupType || service.section || service.serviceMode || '') === 'online' || service.remoteAvailable === true;
    var locScore = 0;
    var locLevel = 'none';
    if (req && req.mode === 'online') {
      if (!isOnline && service.travelAvailable !== true) {
        locScore = 10; locLevel = 'flexible';
      } else {
        locScore = 40; locLevel = 'online';
      }
    } else if (req && req.location && req.location.region) {
      if (isOnline && req.allowRemote !== false) {
        locScore = 20; locLevel = 'online';
      } else {
        var geo = collectProviderGeo(service);
        var em = endpointMatchLevel(geo, req.location);
        if (!em.hit) {
          return { eligible: false, reason: 'area_mismatch' };
        }
        locScore = em.points;
        locLevel = em.level;
      }
    } else {
      locScore = 15; locLevel = 'any';
    }

    var score = catScore + locScore + (service.providerVerified === true ? 10 : 0) + Math.min(20, (Number(service.rating) || 0) * 4);
    return { eligible: true, uid: uid, serviceId: service.id || null, score: Math.round(score), locLevel: locLevel };
  }

  /**
   * [HARDENING A3 2026-12-07] Build normalized Firestore query index fields for a
   * transport provider document (`drivers`, `transport_profiles`, `logistics_companies`).
   */
  function buildTransportIndexFields(provider) {
    provider = provider || {};
    var geo = collectProviderGeo(provider);
    var activeRegions = [];
    if (geo.nationwide) {
      activeRegions.push('nationwide');
    }
    var allOfficial = Object.keys(TZ_DISTRICTS);
    geo.regions.forEach(function (rk) {
      var match = allOfficial.find(function (r) { return norm(r) === rk; });
      if (match && activeRegions.indexOf(norm(match)) === -1) activeRegions.push(norm(match));
      else if (rk && activeRegions.indexOf(rk) === -1) activeRegions.push(rk);
    });
    // Also detect official region names mentioned inside free-text routes/location
    if (geo.blob && activeRegions.length < 32) {
      for (var i = 0; i < allOfficial.length; i++) {
        var rn = norm(allOfficial[i]);
        if (rn && geo.blob.indexOf(' ' + rn + ' ') !== -1 && activeRegions.indexOf(rn) === -1) {
          activeRegions.push(rn);
          if (activeRegions.length >= 32) break;
        }
      }
    }
    var rawAvail = norm(provider.availabilityStatus || '');
    var avail = 'available';
    if (provider.online === false || provider.available === false || rawAvail === 'offline' || rawAvail === 'unavailable') {
      avail = 'offline';
    } else if (rawAvail === 'busy') {
      avail = 'busy';
    }
    return {
      availabilityStatus: avail,
      activeRegions: activeRegions.slice(0, 32),
      vehicleFamily: vehicleFamily(provider.vehicleType || provider.vehicle || ''),
      maxWeightKg: parseCapacityKg(provider.maxWeightKg != null ? provider.maxWeightKg : (provider.maxWeight || provider.capacity))
    };
  }

  /**
   * [HARDENING A3 2026-12-07] Build normalized Firestore query index fields for a
   * published service document (`services`).
   */
  function buildServiceIndexFields(service) {
    service = service || {};
    var isOnline = norm(service.groupType || service.section || service.serviceMode || '') === 'online' || service.remoteAvailable === true;
    var geo = collectProviderGeo(service);
    var activeRegions = [];
    if (isOnline || geo.nationwide) activeRegions.push('nationwide');
    var allOfficial = Object.keys(TZ_DISTRICTS);
    geo.regions.forEach(function (rk) {
      if (rk && activeRegions.indexOf(rk) === -1) activeRegions.push(rk);
    });
    if (geo.blob && activeRegions.length < 32) {
      for (var i = 0; i < allOfficial.length; i++) {
        var rn = norm(allOfficial[i]);
        if (rn && geo.blob.indexOf(' ' + rn + ' ') !== -1 && activeRegions.indexOf(rn) === -1) {
          activeRegions.push(rn);
          if (activeRegions.length >= 32) break;
        }
      }
    }
    var rawAvail = norm(service.availabilityStatus || '');
    var avail = (service.available === false || rawAvail === 'offline' || rawAvail === 'unavailable')
      ? 'unavailable'
      : (rawAvail === 'busy' ? 'busy' : (rawAvail || 'available'));
    var serviceKey = norm(service.categoryId || service.category || service.subCategory || service.section || 'other').slice(0, 80) || 'other';
    return {
      availabilityStatus: avail,
      activeRegions: activeRegions.slice(0, 32),
      serviceKey: serviceKey
    };
  }

  return {
    TZ_DISTRICTS: TZ_DISTRICTS,
    TZ_WARDS: TZ_WARDS,
    REGION_ALIASES: REGION_ALIASES,
    VEHICLE_GROUPS: VEHICLE_GROUPS,
    OTHER_WARD_VALUE: OTHER_WARD_VALUE,
    norm: norm,
    listRegions: listRegions,
    listDistricts: listDistricts,
    listWards: listWards,
    registerRegionWards: registerRegionWards,
    resolveRegion: resolveRegion,
    resolveDistrict: resolveDistrict,
    formatLocationLabel: formatLocationLabel,
    validateManualWard: validateManualWard,
    validateAdminLocation: validateAdminLocation,
    parseCapacityKg: parseCapacityKg,
    vehicleFamily: vehicleFamily,
    vehiclesCompatible: vehiclesCompatible,
    buildTransportIndexFields: buildTransportIndexFields,
    buildServiceIndexFields: buildServiceIndexFields,
    matchTransportProvider: matchTransportProvider,
    matchServiceProvider: matchServiceProvider,
    VERSION: '2026-12-07.2'
  };
});
