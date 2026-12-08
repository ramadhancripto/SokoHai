/* Product Builder: UI adapter for the existing seller/edit writers and uploader.
 * No collection, product writer or stock authority lives in this module. */
import { skh } from './00-bootstrap.js';
import { getProductSuggestions, getSellerSubcategories, getSellerCategoryOptions, ensureTaxonomyDefinitions, taxonomyDefinitionsLoaded } from '../../shared/product-taxonomy-bridge.mjs';
import { channelsFromVisibility, legacyFlagsFor } from '../../shared/product-listing-core.mjs';
import { canonicalKey } from '../../shared/attribute-alias-core.mjs';
import { normalizeAttributes, normalizeOptions, normalizeFeatures, normalizeAdditionalInfo, normalizeFilters, imageList, generateCombinations, combinationKey, suggestCustom } from '../../shared/product-upload-data-core.mjs';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy = v => JSON.parse(JSON.stringify(v));
const uid = (prefix = 'variant') => prefix + '_' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
const key = v => String(v).trim().toLowerCase();
// [2026-11-01] Attribute/selector NAMES compare by canonical attribute (Colour = Color); values and filter keys keep key().
const nameKey = v => canonicalKey(v) || key(v);
const array = v => Array.isArray(v) ? v : [];
let mode = 'create', pending = 0, suggestionRows = [], session = 0;
let state, createState;
function empty() { return { original: {}, productSku: '', options: [], variants: [], attributes: [], features: [], additionalInfo: [], filters: {}, images: [], canonical: true, selectorsDirty: false, variantsDirty: false, stockDeltas: {}, removed: [], metadataVersion: 0 }; }
state = empty();
function notice(text, error = false) { const el = $('spbNotice'); if (el) { el.textContent = text; el.className = error ? 'spb-error' : 'spb-notice'; } }
function value(id) { return $(id)?.value?.trim() || ''; }
function baseUnit() { return value(mode === 'edit' ? 'editBaseUnit' : 'prodBaseUnit') || 'Piece'; }
function basePrice() { return Number(value(mode === 'edit' ? 'editPrice' : 'prodPrice')) || 0; }
function btn(action, label, data = '', disabled = false) { return `<button type="button" data-spb="${action}" data-index="${data}" ${disabled ? 'disabled' : ''}>${label}</button>`; }
function img(url, alt = '') { return `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy">`; }
function media(item, target) { return `<div class="spb-media">${imageList(item.images).map((url, i) => `<span>${img(url)}${btn('remove-image', '×', target + ':' + i)}</span>`).join('')}${btn('attach', '＋ Image', target)}</div>`; }
function exportState() { window.skhProductBuilderExport = { attributes: state.attributes, options: state.options, features: state.features, additionalInfo: state.additionalInfo, [state.canonical ? 'variantCombinations' : 'variantsStructured']: state.variants }; }
// MUANZILISHI WA CATEGORY. Canonical taxonomy inaanzisha kila section kabla ya
// seller kuongeza chochote; "＋ Add ..." inabaki kama nyongeza ya hiari baada ya
// mapendekezo. Rows hizi ni DRAFT tu — hakuna kinachohifadhiwa mpaka Use/Edit,
// na Skip inaondoa pendekezo bila kugusa data ya seller.
function seedAccepted(r) {
  const field = { option:'options', attribute:'attributes', feature:'features', additional:'additionalInfo' }[r.kind];
  if (field) return state[field].some(x => nameKey(x.name) === nameKey(r.name));
  if (r.kind === 'filter') return state.attributes.some(a => (nameKey(a.name) === nameKey(r.name) || key(a.filterKey) === key(r.name)) && a.filterable)
    || Object.keys(state.filters || {}).some(n => nameKey(n) === nameKey(r.name));
  return false;
}
function seedRows(kind) { return suggestionRows.map((r, i) => [r, i]).filter(([r]) => r.kind === kind && r.state !== 'skipped' && !seedAccepted(r)); }
function seedBlock(kind) {
  const rows = seedRows(kind);
  if (!rows.length) return '';
  return `<div class="spb-seed"><small class="spb-seed-head">Mapendekezo ya category · thibitisha</small>${rows.map(([r, i]) => `<div class="spb-row spb-seed-row"><span><small>${r.kind === 'option' ? 'Selector' : esc(r.kind)}</small><b>${esc(r.name)}</b>${r.value ? `<small>${esc(String(r.value))}</small>` : ''}${r.guidance ? `<small>Suggested values (choose or customize): ${esc(r.guidance)}</small>` : ''}</span>${btn('suggest-use', 'Use', i)}${btn('suggest-edit', 'Edit', i)}${btn('suggest-skip', 'Skip', i)}</div>`).join('')}</div>`;
}
/* ============================================================================
 * MTAZAMO WA MNUNUZI (buyer preview) — variants
 * Inaonyesha chips + picha za kila chaguo + bei/stock kama kwenye ukurasa wa
 * bidhaa. Hii ni PREVIEW tu: haibadilishi data ya bidhaa wala haihifadhiwi.
 * ========================================================================== */
let vpSelection = {};   // { optionName: valueLabel }

function vpBasePrice() {
  const raw = value(mode === 'edit' ? 'editPrice' : 'prodPrice');
  return Number(String(raw).replace(/[^\d.]/g, '')) || 0;
}

function vpBaseStock() {
  const raw = value(mode === 'edit' ? 'editStock' : 'prodStock');
  return raw === '' ? null : Number(String(raw).replace(/[^\d.-]/g, ''));
}

function vpMainImage() {
  // picha kuu ya bidhaa: hero ya Picha Studio, kisha state.images
  const hero = document.querySelector('#prodImagePreviews .skh-ps-hero img');
  if (hero && hero.getAttribute('src')) return hero.getAttribute('src');
  if (mode === 'edit') {
    const el = document.querySelector('#spbEditImages img');
    if (el && el.getAttribute('src')) return el.getAttribute('src');
  }
  return imageList(state.images)[0] || '';
}

function vpProductName() {
  return value(mode === 'edit' ? 'editName' : 'prodName') || 'Jina la bidhaa';
}

function vpUnitLabel() {
  const map = { Piece: 'kwa kipande', Kg: 'kwa kilo', Gram: 'kwa gramu', Litre: 'kwa lita', Ml: 'kwa ml', Meter: 'kwa mita', Pair: 'kwa jozi', Tablet: 'kwa kidonge', Bottle: 'kwa chupa' };
  return map[baseUnit()] || '';
}

function vpMoney(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// pata variant inayolingana na chaguo zilizochaguliwa
function vpMatchVariant(sel) {
  const active = state.variants.filter(v => !v.removed);
  if (!active.length) return null;
  const entries = Object.entries(sel);
  if (!entries.length) return null;
  return active.find(v => {
    const opts = v.options || {};
    const keys = Object.keys(opts);
    if (keys.length !== entries.length) return false;
    return entries.every(([k, val]) => String(opts[k]).trim().toLowerCase() === String(val).trim().toLowerCase());
  }) || null;
}

function vpImageFor(sel, groups) {
  // 1) picha ya value iliyochaguliwa (selector ya picha)
  let firstValueImg = '';
  groups.forEach(g => {
    const chosen = sel[g.name];
    const v = (g.values || []).find(x => String(x.value || x.label) === String(chosen));
    if (v && Array.isArray(v.images) && v.images.length) {
      if (!firstValueImg) firstValueImg = v.images[0];
    }
  });
  if (firstValueImg) return firstValueImg;
  // 2) picha ya variant iliyolingana
  const mv = vpMatchVariant(sel);
  if (mv && Array.isArray(mv.images) && mv.images.length) return mv.images[0];
  // 3) picha kuu ya bidhaa
  return vpMainImage();
}

function renderBuyerPreview() {
  const host = $('spbBuyerPreview');
  if (!host) return;

  const groups = state.options
    .filter(o => o && o.display !== false && Array.isArray(o.values) && o.values.length)
    .map(o => ({ name: o.name || 'Chaguo', values: o.values.filter(v => v && String(v.value || v.label || '').trim()) }))
    .filter(g => g.values.length);
  const hasVariants = state.variants.some(v => !v.removed);

  if (!groups.length && !hasVariants) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;

  // safisha chaguo zisizopo tena
  const sel = {};
  groups.forEach(g => {
    const prev = vpSelection[g.name];
    const stillThere = g.values.some(v => String(v.value || v.label) === String(prev));
    sel[g.name] = stillThere ? prev : String(g.values[0].value || g.values[0].label);
  });
  vpSelection = sel;

  const matched = vpMatchVariant(sel);
  const price = matched && matched.price !== undefined && matched.price !== '' ? Number(matched.price) : vpBasePrice();
  const stock = matched && matched.stock !== undefined && matched.stock !== '' ? Number(matched.stock) : vpBaseStock();
  const off = !!(matched && (matched.status === 'INACTIVE' || matched.available === false));
  const imgUrl = vpImageFor(sel, groups);

  const groupsHtml = groups.map(g => {
    const chips = g.values.map(v => {
      const label = String(v.value || v.label);
      const on = String(sel[g.name]) === label;
      const im = Array.isArray(v.images) && v.images.length ? `<img src="${esc(v.images[0])}" alt="">` : '';
      return `<button type="button" class="skh-vp-chip" aria-pressed="${on}" aria-disabled="false"
                data-vp-group="${esc(g.name)}" data-vp-value="${esc(label)}">${im}${esc(label)}</button>`;
    }).join('');
    return `<div class="skh-vp-group"><div class="skh-vp-label">${esc(g.name)}</div><div class="skh-vp-chips">${chips}</div></div>`;
  }).join('');

  const stockTag = (stock === null || isNaN(stock))
    ? ''
    : (stock > 0
      ? `<span class="skh-vp-tag" data-tone="ok">Ipo · ${stock}</span>`
      : `<span class="skh-vp-tag" data-tone="off">Imeisha</span>`);
  const skuTag = matched && matched.sku ? `<span class="skh-vp-tag">SKU ${esc(matched.sku)}</span>` : '';
  const offTag = off ? `<span class="skh-vp-tag" data-tone="off">Haipatikani</span>` : '';
  const comboTxt = Object.keys(sel).length ? Object.entries(sel).map(([k, v]) => `${k}: ${v}`).join(' · ') : '';

  // kadi ya soko (Standard v1) — inatumia nafasi pana badala ya kuiacha tupu
  const marketCard =
    `<div class="skh-vp-market">` +
      `<div class="skh-vp-market-head">Kadi sokoni</div>` +
      `<article class="skh-vp-mcard">` +
        `<div class="skh-vp-mimg">` +
          (imgUrl ? `<img src="${esc(imgUrl)}" alt="Kadi ya bidhaa sokoni">` : `<span class="skh-vp-mempty">Picha</span>`) +
          (off ? `<span class="skh-vp-mflag">Imeisha</span>` : '') +
        `</div>` +
        `<div class="skh-vp-mbody">` +
          `<h4>${esc(vpProductName())}</h4>` +
          `<div class="skh-vp-mprice"><span class="cur">TSh</span>${vpMoney(price)}</div>` +
          `<div class="skh-vp-munit">${esc(vpUnitLabel() || '&nbsp;')}</div>` +
          `<div class="skh-vp-mmeta"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg> ${esc(value('prodLocation') || 'Eneo la bidhaa')}</div>` +
        `</div>` +
      `</article>` +
      `<p class="skh-vp-mnote">Hivi ndivyo kadi yako itakavyoonekana kwenye soko (Picha 1:1, haikatwi).</p>` +
    `</div>`;

  host.innerHTML =
    `<div class="skh-vp-head"><b>Mtazamo wa mnunuzi</b><span>PREVIEW</span></div>` +
    `<div class="skh-vp-grid">` +
    `<div class="skh-vp-main">` +
    `<div class="skh-vp-card">` +
      `<div class="skh-vp-imgbox">` +
        (imgUrl ? `<img src="${esc(imgUrl)}" alt="Picha ya chaguo lililochaguliwa">` : `<div class="skh-vp-empty">Ongeza picha ya chaguo<br>ili ionekane hapa</div>`) +
        (off ? `<span class="skh-vp-flag skh-vp-flag--off">Haipatikani</span>` : '') +
      `</div>` +
      `<div class="skh-vp-side">` +
        `<div class="skh-vp-name">${esc(vpProductName())}</div>` +
        groupsHtml +
        `<div class="skh-vp-price"><span class="cur">TSh</span>${vpMoney(price)}</div>` +
        `<div class="skh-vp-meta">${stockTag}${offTag}${skuTag}` +
          `<span class="skh-vp-tag">${esc(vpUnitLabel() || 'kipimo')}</span></div>` +
        `<div class="skh-vp-actions">` +
          `<span class="skh-vp-cta">Ongeza kwenye kikapu</span>` +
          `<span class="skh-vp-cta skh-vp-cta--ghost">Uza / Nego</span>` +
        `</div>` +
        `<div class="skh-vp-summary">` +
          (Object.keys(sel).length
            ? `<b>Umechagua:</b> ${esc(Object.entries(sel).map(([k, v]) => k + ': ' + v).join(' · '))}` +
              (stock !== null && !isNaN(stock) ? ` — ${stock > 0 ? 'zipo ' + stock : 'hazipo'} ${esc(vpUnitLabel()).replace('kwa ', '')}` : '')
            : 'Chagua sifa ili kuona bei na upatikanaji.') +
          (off ? ' · <b style="color:#B4442F">Haipatikani</b>' : '') +
        `</div>` +
      `</div>` +
    `</div>` +
    `</div>` + marketCard + `</div>` +
    `<p class="skh-vp-note">Hivi ndivyo mnunuzi atakavyoona bidhaa: akibonyeza chaguo lolote, picha na bei hubadilika.` +
      (comboTxt ? ` Umechagua <b>${esc(comboTxt)}</b>.` : '') +
      (groups.length && !hasVariants ? ' Ongeza variants (mchanganyiko) ili bei na stock ya kila chaguo vionekane.' : '') +
    `</p>`;

  host.querySelectorAll('.skh-vp-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      vpSelection[chip.getAttribute('data-vp-group')] = chip.getAttribute('data-vp-value');
      renderBuyerPreview();
    });
  });
}

function render() {
  if($('spbProductSku')){$('spbProductSku').value=state.productSku || state.original.sku || '';$('spbProductSku').readOnly=!!state.original.sku;}
  if (!$('productBuilder')) return;
  if($('spbSelectorDetails'))$('spbSelectorDetails').hidden=!state.options.length&&!state.variants.length&&!seedRows('option').length;
  if($('spbCombinationSection'))$('spbCombinationSection').hidden=!state.options.length&&!state.variants.length;
  if($('spbBulkApply'))$('spbBulkApply').hidden=!state.variants.some(v=>!v.removed);
  if($('spbSkipVariants'))$('spbSkipVariants').disabled=!!state.options.length||!!state.variants.length;
  $('spbOptions').innerHTML = state.options.map((o, i) => `<article class="spb-card"><div class="spb-row"><b>${esc(o.name)}</b><small>${esc(o.selectorType)}</small>${btn('edit-option','Edit',i)}${btn('up-option','↑',i,i===0)}${btn('down-option','↓',i,i===state.options.length-1)}${btn('remove-option','Remove',i)}</div><div class="spb-values">${o.values.map((v,j) => `<div class="spb-value"><b>${esc(v.label || v.value)}</b>${media(v,`value:${i}:${j}`)}<div class="spb-actions">${btn('edit-value','Edit',`${i}:${j}`)}${btn('up-value','↑',`${i}:${j}`,j===0)}${btn('down-value','↓',`${i}:${j}`,j===o.values.length-1)}${btn('remove-value','Remove',`${i}:${j}`)}</div></div>`).join('')}</div>${btn('add-value','＋ Add value',i)}</article>`).join('') + seedBlock('option') || '<p class="spb-empty">No selectors. Simple products are welcome.</p>';
  $('spbVariants').innerHTML = (state.variants.length ? `<p>${state.variants.filter(v=>!v.removed).length} combinations · ${state.variants.filter(v=>v.status==='ACTIVE' && !v.removed).length} enabled</p>` : '<p class="spb-empty">Generate combinations or add one manually.</p>') + state.variants.map((v,i) => {
    if (v.removed) return '';
    const saved = array(state.original.variantCombinations).some(x=>x.variantId===v.variantId);
    const legacy = !state.canonical && array(state.original.variantsStructured).some(x=>x.variantId===v.variantId);
    return `<article class="spb-card spb-variant"><label class="spb-check"><input type="checkbox" data-field="enabled" data-row="${i}" ${v.status==='ACTIVE' && v.available!==false?'checked':''}> Enable · <b>${esc(Object.values(v.options || {}).join(' / '))}</b></label><div class="spb-grid">${['sku','barcode','price','stock','unitId'].map(field => {
      const numeric = field==='price'||field==='stock';
      return `<label>${({sku:'SKU',barcode:'Barcode',price:'Price',stock:saved?'Current stock':'Opening stock',unitId:'Unit'})[field]}<input aria-label="${field}" data-field="${field}" data-row="${i}" value="${esc(v[field] ?? '')}" ${numeric?'type="number" min="0"':''} ${field==='stock'?'step="1"':''} ${saved && ['sku','unitId','stock'].includes(field) || legacy && field==='stock'?'readonly':''}></label>`;
    }).join('')}${saved?`<label>Adjust stock by (+ / −)<input type="number" step="1" data-field="stockDelta" data-row="${i}" value="${state.stockDeltas[v.variantId] || 0}"></label>`:''}</div>${saved?'<small>SKU / unit identity retained. Stock changes are audited adjustments.</small>':legacy?'<small>Legacy stock snapshot — inventory changes use the product stock adjustment above.</small>':''}${media(v,`variant:${i}`)}${btn('edit-variant','Edit combination',i)}${btn('remove-variant','Remove',i)}</article>`;
  }).join('');
  [['attributes','spbAttributes','attribute'],['features','spbFeatures','feature'],['additionalInfo','spbAdditional','additional']].forEach(([field,host,kind])=>{
    $(host).innerHTML = state[field].map((a,i)=>`<div class="spb-row"><div><b>${esc(a.name)}</b><small>${esc(Array.isArray(a.value)?a.value.join(', '):a.value)}${a.type?' · '+esc(a.type):''}</small></div>${btn('edit-'+kind,'Edit',i)}${btn('remove-'+kind,'Remove',i)}</div>`).join('') + seedBlock(kind) || '<p class="spb-empty">Nothing added yet.</p>';
  });
  $('spbFilters').innerHTML = state.attributes.map((a,i)=>`<label class="spb-check"><input type="checkbox" data-filter-attr="${i}" ${a.filterable?'checked':''}> ${esc(a.name)} · ${esc(Array.isArray(a.value)?a.value.join(', '):a.value)}</label>`).join('') + Object.entries(state.filters).map(([name,val],i)=>`<div class="spb-row"><span>${esc(name)}: ${esc(val)}</span>${btn('edit-filter','Edit',i)}${btn('remove-filter','Remove',i)}</div>`).join('') + seedBlock('filter');
  if (mode === 'edit' && $('spbEditImages')) $('spbEditImages').innerHTML = state.images.map((u,i)=>`<span class="spb-general">${img(u)}${btn('up-general','←',i,i===0)}${btn('remove-general','Remove',i)}</span>`).join('');
  try { renderBuyerPreview(); } catch (e) { console.warn('buyer preview:', e && e.message); }
  exportState();
}
function closeEditor() { $('spbEditor').hidden = true; $('spbEditor').innerHTML = ''; }
function editor(title, fields, save) {
  const host = $('spbEditor'); host.hidden = false;
  host.innerHTML = `<div class="spb-editor" role="group" aria-label="${esc(title)}"><h4>${esc(title)}</h4>${fields}<p id="spbEditorError" role="alert"></p><div class="spb-actions"><button type="button" id="spbEditorSave">Use / Save</button><button type="button" id="spbEditorCancel">Cancel</button></div></div>`;
  $('spbEditorCancel').onclick = closeEditor;
  $('spbEditorSave').onclick = () => { try { save(); closeEditor(); render(); } catch(e) { $('spbEditorError').textContent = e.message; } };
  host.scrollIntoView?.({block:'nearest',behavior:'smooth'}); host.querySelector('input,select,textarea')?.focus();
}
const input = (id,label,val='',type='text') => `<label>${label}<input id="${id}" type="${type}" value="${esc(val)}"></label>`;
function requireName(name, list, index) { if (!name) throw Error('Jina linahitajika.'); if (list.some((a,i)=>i!==index && nameKey(a.name)===nameKey(name))) throw Error('Jina hili tayari lipo.'); }
function showEditor(kind, index = -1, suggestion = {}) {
  const field = {attribute:'attributes',option:'options',feature:'features',additional:'additionalInfo'}[kind];
  const current = index >= 0 ? state[field][index] : suggestion;
  const types = ['text','number','boolean','single_select','multi_select','measurement','custom'];
  const selectors = ['button','color','image','dropdown','swatch','text'];
  editor(`${index<0?'Add':'Edit'} ${kind==='option'?'Selector':kind}`,input('spbEditName','Name',current.name) + (kind !== 'option' || index < 0 ? input('spbEditValue',kind==='option'?'Values (comma-separated)': 'Value (multiple: comma-separated)',Array.isArray(current.value)?current.value.join(', '):current.value ?? ''):'') + (kind==='attribute'?`<label>Type<select id="spbEditType">${types.map(t=>`<option ${t===(current.type || 'text')?'selected':''}>${t}</option>`).join('')}</select></label><small>Boolean: true / false. Number: e.g. 5000. Multiple: Leather, Cotton.</small>`:'') + (kind==='option'?`<label>Presentation<select id="spbEditSelector">${selectors.map(t=>`<option ${t===(current.selectorType || 'button')?'selected':''}>${t}</option>`).join('')}</select></label>`:''),()=>{
    const name=value('spbEditName'), raw=value('spbEditValue'); requireName(name,state[field],index);
    const data={...current,id:current.id || uid(kind),name,source:current.source || 'SELLER',display:current.display!==false};
    delete data.kind;
    if (kind==='option') {
      data.selectorType=value('spbEditSelector'); data.values=current.values || [];
      if (index<0) data.values=[...new Set(raw.split(/[,;\n]/).map(v=>v.trim()).filter(Boolean))].map(v=>({id:uid('value'),label:v,value:v,images:[]}));
      if (index>=0 && name!==current.name) state.variants.forEach(v=>{ if (Object.hasOwn(v.options,current.name)) { v.options[name]=v.options[current.name]; delete v.options[current.name]; } });
      state.selectorsDirty=true;
    } else {
      data.value=raw;
      if (kind==='attribute') {
        data.type=value('spbEditType'); data.filterable=current.filterable===true; data.filterKey=current.filterKey || key(name).replace(/\s+/g,'_');
        if (data.type==='number') { if (!raw || !Number.isFinite(Number(raw))) throw Error('Weka namba halali.'); data.value=Number(raw); }
        if (data.type==='boolean') { if (!/^(true|false|yes|no|ndiyo|hapana)$/i.test(raw)) throw Error('Tumia true / false.'); data.value=/^(true|yes|ndiyo)$/i.test(raw); }
        if (data.type==='multi_select') data.value=[...new Set(raw.split(/[,;\n]/).map(v=>v.trim()).filter(Boolean))];
      }
      if (kind==='feature') data.value=raw===''||raw==='true'?true:raw==='false'?false:raw;
      if (kind==='additional' && !raw) throw Error('Value inahitajika.');
    }
    if (index<0) state[field].push(data); else state[field][index]=data;
  });
}
function editValue(oi,vi=-1) {
  const o=state.options[oi], old=o.values[vi] || {};
  editor(`${vi<0?'Add':'Edit'} ${o.name} value`,input('spbValue','Value',old.value || ''),()=>{
    const val=value('spbValue'); if (!val) throw Error('Value inahitajika.');
    if (o.values.some((v,i)=>i!==vi && key(v.value)===key(val))) throw Error('Value tayari ipo.');
    const v={...old,id:old.id||uid('value'),value:val,label:val,images:old.images||[]};
    if (vi<0) o.values.push(v); else { o.values[vi]=v; state.variants.forEach(row=>{if(row.options[o.name]===old.value)row.options[o.name]=val;}); }
    state.selectorsDirty=true;
  });
}
function manual(index=-1) {
  if (!state.options.length || state.options.some(o=>!o.values.length)) { notice('Ongeza selectors na values kwanza.',true); return; }
  const current=state.variants[index];
  editor(index<0?'Add Variant Manually':'Edit combination',state.options.map((o,i)=>`<label>${esc(o.name)}<select id="spbManual${i}">${o.values.map(v=>`<option value="${esc(v.value)}" ${current?.options[o.name]===v.value?'selected':''}>${esc(v.label || v.value)}</option>`).join('')}</select></label>`).join(''),()=>{
    const options=Object.fromEntries(state.options.map((o,i)=>[o.name,value('spbManual'+i)]));
    const match=state.variants.find((v,i)=>i!==index && combinationKey(v.options)===combinationKey(options));
    if (match && !match.removed) throw Error('Combination tayari ipo.');
    if (match) { match.removed=false; match.status='INACTIVE'; match.available=false; }
    else if (current) current.options=options;
    else state.variants.push(newVariant(options));
    state.variantsDirty=true;
  });
}
function newVariant(options) { const variantId=uid(); return {variantId,sku:'SKU-'+variantId.slice(-12),barcode:'',unitId:baseUnit(),price:basePrice(),stock:0,options,images:[],status:'INACTIVE',available:false}; }
function generate() {
  try {
    state.variants=generateCombinations(state.options,state.variants,()=>uid(),{unitId:baseUnit(),price:basePrice(),stock:0,barcode:''}).map(v=>({...v,sku:v.sku || 'SKU-'+v.variantId.slice(-12)}));
    state.variantsDirty=true;
    notice('Generated. Review kila combination kisha Enable unazouza. IDs zilizopo zimehifadhiwa.'); render();
  } catch(e) { notice(e.message,true); }
}
function filterEditor(index=-1) {
  const [name='',val='']=Object.entries(state.filters)[index] || [];
  editor('Discovery filter',input('spbFilterName','Name',name)+input('spbFilterValue','Value',val),()=>{
    const n=value('spbFilterName'),v=value('spbFilterValue'); if(!n||!v)throw Error('Name na value zinahitajika.');
    const a=state.attributes.find(a=>nameKey(a.name)===nameKey(n) || key(a.filterKey)===key(n));
    if (a) { a.filterable=true; notice('Filter imeunganishwa na attribute '+a.name+'. Badili value kwenye attribute.'); }
    else { if(n!==name && Object.hasOwn(state.filters,n))throw Error('Filter tayari ipo.'); state.filters[n]=v; }
    if (name && (n!==name || a)) delete state.filters[name];
  });
}
function categorySuggestions() {
  const cat=value(mode==='edit'?'editCategory':'prodCategory'), sub=value(mode==='edit'?'editSubCategory':'prodSubCategory');
  // [R11] definitions are fetched on first use (seller form only); re-run once they arrive.
  if(!taxonomyDefinitionsLoaded()){if(cat||sub)ensureTaxonomyDefinitions().then(()=>categorySuggestions()).catch(()=>notice('Mapendekezo ya taxonomy hayakupakia. Angalia mtandao kisha chagua kategoria tena.'));return;}
  const bridge=getProductSuggestions(cat,sub,skh.advancedCategories?.[cat]);
  suggestionRows=[];
  const add=(kind,name,values)=>{ if (typeof name==='string' && name && !/^(others?|nyingine)$/i.test(name) && !suggestionRows.some(x=>x.kind===kind&&nameKey(x.name)===nameKey(name))) suggestionRows.push({kind,name,value:Array.isArray(values)?values.join(', '):values || '',selectorType:/colou?r|rangi/i.test(name)?'color':'button'}); };
  Object.entries(bridge.options || {}).forEach(([n,v])=>add('option',n,v));
  (bridge.attributes || []).forEach(n=>{add('attribute',n,'');const row=suggestionRows.find(r=>r.kind==='attribute'&&r.name===n);if(row)row.guidance=bridge.attributeValues?.[n]?.join(' / ') || '';});
  (bridge.features || []).forEach(n=>add('feature',n,true));
  (bridge.filters || []).forEach(n=>{add('filter',n,'');const row=suggestionRows.find(r=>r.kind==='filter'&&r.name===n);if(row)row.attributeReference=(bridge.attributes||[]).includes(n);});
  // [UX 2026-10-31] The taxonomy says this leaf has buyer choices: show it on the collapsed group.
  SEED.opt=suggestionRows.filter(r=>r.kind==='option').length;
  (bridge.additionalInfo || []).forEach(n=>add('additional',typeof n==='string'?n:n.name,typeof n==='object'?n.value:''));
  (bridge.suggestedUnits || []).forEach(n=>add('unit',n,n));
  $('productBuilder').dataset.schema=bridge.profileId || bridge.source;
  let hint=$('spbSchemaHint');if(!hint){hint=document.createElement('p');hint.id='spbSchemaHint';$('spbSuggestions').before(hint);}
  SEED.cat=cat;SEED.sub=sub;SEED.fields=bridge.variantCapableFields.slice();SEED.unitNote=bridge.unitGuidance?bridge.unitGuidance.note:'';
  // Source gaps remain in schema provenance/audit, not a false seller validation error.
  // Sections zenyewe ndizo zinabeba mapendekezo (muanzilishi). Panel hii inabaki
  // kwa muhtasari na kwa aina zisizo na section yake, mfano Suggested unit.
  const sectioned=new Set(['option','attribute','feature','filter','additional']);
  const loose=suggestionRows.map((r,i)=>[r,i]).filter(([r])=>!sectioned.has(r.kind)&&!r.state);
  const pending=suggestionRows.filter(r=>sectioned.has(r.kind)&&!r.state).length;
  SEED.pending=pending;
  $('spbSuggestions').innerHTML=(pending?`<p class="spb-seed-summary"></p>`:'')
    +loose.map(([r,i])=>`<div class="spb-row"><span><small>${esc(r.kind)}</small><b>${esc(r.name)}</b></span>${btn('suggest-use','Use',i)}${btn('suggest-edit','Edit',i)}${btn('suggest-skip','Skip',i)}</div>`).join('')
    ||'<p class="spb-empty"></p>';
  seedTexts();
  render();
}
/* [I18N 2026-11-22] Texts of the suggestion panel follow the language (they carry counts, so the phrase dictionary cannot
 * translate them). Re-rendered on a language change WITHOUT recomputing the suggestions, so the seller's Use/Edit/Skip
 * choices stay. Taxonomy names go through skhTaxLabel (display only). */
const SEED={opt:0,pending:0,cat:'',sub:'',fields:[],unitNote:''};
const EN=()=>!!(window.SokoHaiLMS&&window.SokoHaiLMS.lang==='en');
const TL=(v)=>typeof window.skhTaxLabel==='function'?window.skhTaxLabel(v):v;
function seedTexts(){
  const en=EN(),d=$('sellerVariantsDetails'),sm=d&&d.querySelector('summary');
  if(sm&&mode==='create')sm.textContent=(en?'6 · Colour, size, variants and product details · optional':'6 · Rangi, saizi, variants na sifa za bidhaa · hiari')+(SEED.opt?(en?' · '+SEED.opt+' suggestions for this category':' · mapendekezo '+SEED.opt+' kwa kategoria hii'):'');
  const sp=document.querySelector('#spbSuggestions .spb-seed-summary');
  if(sp)sp.textContent=en?SEED.pending+' suggestions from the taxonomy were placed in the sections below. Confirm with Use / Edit, or Skip.':'Mapendekezo '+SEED.pending+' kutoka taxonomy yamewekwa kwenye sections hapa chini. Thibitisha kwa Use / Edit, au Skip.';
  const em=document.querySelector('#spbSuggestions .spb-empty');
  if(em)em.textContent=en?'No category suggestion for this route. Add your own below; the taxonomy is a guide, not a barrier.':'Hakuna pendekezo la category kwa njia hii. Ongeza custom hapa chini; taxonomy ni mwongozo, si kizuizi.';
  const hint=$('spbSchemaHint');
  if(hint&&SEED.sub){const f=SEED.fields.map(TL).join(', ');
    hint.textContent=SEED.cat+' → '+TL(SEED.sub)+' · '+(en?(f?'Optional selector recommendations: '+f:'No evidenced selector recommendation; simple products can be saved.')+' · Images are optional unless an explicit source rule applies. Accepted fields are kept; remove fields you no longer need.'
      :(f?'Mapendekezo ya hiari ya chaguo za mnunuzi: '+f:'Hakuna pendekezo la chaguo lenye ushahidi; bidhaa rahisi inaweza kuhifadhiwa.')+' · Picha si lazima isipokuwa sheria ya chanzo inataka. Sehemu ulizokubali zinabaki; ondoa usizozihitaji.')+(SEED.unitNote?' '+SEED.unitNote:'');}
}
document.addEventListener('sokohai:languageChanged',()=>{try{seedTexts();}catch(e){}});
function previewOther() {
  const r=suggestCustom(value('spbOtherInput')); if(!r){notice('Andika custom input kwanza.',true);return;}
  $('spbOtherPreview').innerHTML=`<div class="spb-card"><b>Preview · ${r.kind==='option'?'Selector':esc(r.kind)} → ${esc(r.name)}</b><p>${esc(r.value)}</p>${btn('other-use','Use')}${btn('other-edit','Edit')}${btn('other-skip','Skip')}${btn('other-remove','Remove')}</div>`;
}
function useSuggestion(r, edit=false) {
  if (!r) return;
  if(r.kind==='filter'){const a=state.attributes.find(a=>nameKey(a.name)===nameKey(r.name)||key(a.filterKey)===key(r.name));if(a&&!edit){a.filterable=true;render();return;}if(r.attributeReference){showEditor('attribute',a?state.attributes.indexOf(a):-1,a?{}:{name:r.name,value:'',filterable:true});return;}filterEditor();$('spbFilterName').value=r.name;if(a)$('spbFilterValue').value=Array.isArray(a.value)?a.value.join(', '):String(a.value);return;}
  if(r.kind==='unit'){
    const id=mode==='edit'?'editBaseUnit':'prodBaseUnit';
    editor('Suggested unit',input('spbSuggestedUnit','Unit',r.name),()=>{const el=$(id),v=value('spbSuggestedUnit');if(!v)throw Error('Unit required');if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===v))el.add(new Option(v,v));el.value=v;});return;
  }
  if (edit || r.value==='' || r.kind==='option' && !r.value) {showEditor(r.kind,-1,r);return;}
  const fields={option:'options',attribute:'attributes',feature:'features',additional:'additionalInfo'}, field=fields[r.kind];
  if(state[field].some(a=>nameKey(a.name)===nameKey(r.name))) {notice('Tayari ipo: '+r.name+'. Tumia Edit.',true);return;}
  if(r.kind==='option') { state.options.push({id:uid('selector'),name:r.name,selectorType:r.selectorType||'button',display:true,values:String(r.value).split(',').map(v=>({id:uid('value'),value:v.trim(),label:v.trim(),images:[]}))}); state.selectorsDirty=true; }
  else state[field].push({id:uid(r.kind),name:r.name,value:r.value,type:'text',display:true,source:'SUGGESTION',filterable:false});
  render();
}
async function attach(target) {
  const inputEl=document.createElement('input'); inputEl.type='file'; inputEl.accept='image/*'; inputEl.multiple=true; inputEl.id=uid('spbImage'); inputEl.hidden=true;
  const version=session;
  inputEl.onchange=async()=>{
    if(!inputEl.files?.length){inputEl.remove();return;}
    const count=inputEl.files.length;
    if(count>6){notice('Chagua picha zisizozidi 6 kwa wakati mmoja.',true);inputEl.remove();return;}
    pending++; notice('Inapakia picha… subiri kabla ya save.');
    try {
      const urls=imageList(await window.skhUploadPicked(inputEl.id,6));
      if(urls.length!==count)throw Error('Baadhi ya picha hazikupakiwa. Jaribu tena; data yako imebaki.');
      if(version!==session) return;
      if(target==='general')state.images=[...new Set([...state.images,...urls])].slice(0,6);
      else target.images=[...new Set([...imageList(target.images),...urls])].slice(0,6);
      notice('Picha zimeongezwa. Save ili kuhifadhi kwenye bidhaa.');render();
    } catch(e){notice('Image upload failed: '+e.message,true);} finally{pending--;inputEl.remove();}
  };
  inputEl.addEventListener('cancel',()=>inputEl.remove(),{once:true}); document.body.appendChild(inputEl);inputEl.click();
}
function targetFor(parts) { return parts[0]==='value'?state.options[Number(parts[1])]?.values[Number(parts[2])]:state.variants[Number(parts[1])]; }
function action(event) {
  const el=event.target.closest('[data-spb]'); if(!el || !el.closest('#productBuilder,#spbEditFields')) return;
  const a=el.dataset.spb, indices=el.dataset.index.split(':'), i=Number(indices[0]), j=Number(indices[1]);
  try {
    if(a==='edit-option')showEditor('option',i);
    else if(a==='add-value')editValue(i);
    else if(a==='edit-value')editValue(i,j);
    else if(a==='edit-variant')manual(i);
    else if(a==='remove-option' || a==='remove-value') {
      const o=state.options[i], val=o.values[j]?.value;
      if(state.variants.some(v=>!v.removed && Object.hasOwn(v.options,o.name) && (a==='remove-option' || v.options[o.name]===val)))throw Error('Remove combinations zinazotumia selector/value hii kwanza.');
      a==='remove-option'?state.options.splice(i,1):o.values.splice(j,1);state.selectorsDirty=true;render();
    } else if(/^(up|down)-(option|value)$/.test(a)) {
      const list=a.endsWith('option')?state.options:state.options[i].values, pos=a.endsWith('option')?i:j, to=pos+(a.startsWith('up')?-1:1);
      if(to>=0&&to<list.length)[list[pos],list[to]]=[list[to],list[pos]];render();
    } else if(a==='remove-variant') {
      const row=state.variants[i];
      if(array(state.original.variantCombinations).some(v=>v.variantId===row.variantId)) { row.removed=true;row.status='INACTIVE';row.available=false;notice('Imeondolewa kwenye buyer choices. Identity imehifadhiwa kwa POS history/returns.'); }
      else state.variants.splice(i,1);
      state.variantsDirty=true;render();
    } else if(a==='attach')attach(targetFor(indices));
    else if(a==='remove-image'){const target=targetFor(indices);target.images.splice(Number(indices.at(-1)),1);render();}
    else if(a==='remove-general'){state.images.splice(i,1);render();}
    else if(a==='up-general'){[state.images[i-1],state.images[i]]=[state.images[i],state.images[i-1]];render();}
    else if(a==='edit-filter')filterEditor(i);
    else if(a==='remove-filter'){delete state.filters[Object.keys(state.filters)[i]];render();}
    else if(/^(edit|remove)-(attribute|feature|additional)$/.test(a)) {
      const kind=a.split('-')[1],field={attribute:'attributes',feature:'features',additional:'additionalInfo'}[kind];
      if(a.startsWith('edit'))showEditor(kind,i);else{state[field].splice(i,1);render();}
    } else if(a.startsWith('suggest-')) { const row=suggestionRows[i]; if(a==='suggest-skip'){ if(row)row.state='skipped'; } else useSuggestion(row,a==='suggest-edit'); render(); }
    else if(a.startsWith('other-')) { if(a==='other-use'||a==='other-edit')useSuggestion(suggestCustom(value('spbOtherInput')),a==='other-edit');$('spbOtherPreview').innerHTML=''; }
  } catch(e){notice(e.message,true);}
}
function readChange(event) {
  const el=event.target;
  if(el.id==='spbProductSku')state.productSku=el.value.trim();
  if(el.hasAttribute('data-filter-attr')){state.attributes[Number(el.dataset.filterAttr)].filterable=el.checked;exportState();}
  if(el.hasAttribute('data-field')) {
    const row=state.variants[Number(el.dataset.row)], field=el.dataset.field;
    if(field==='enabled'){row.status=el.checked?'ACTIVE':'INACTIVE';row.available=el.checked;}
    else if(field==='stockDelta')state.stockDeltas[row.variantId]=Number(el.value);
    else row[field]=['price','stock'].includes(field)?(el.value===''?'':Number(el.value)):el.value.trim();
    state.variantsDirty=true;exportState();
  }
}
function legacyOptions(product) {
  let defs=product.variants;
  if(typeof defs==='string')defs=skh.normalizeProductVariants(defs);
  if(defs && !Array.isArray(defs))defs=Object.entries(defs).map(([name,values])=>({name,values:Array.isArray(values)?values:values.options || values.values}));
  let options=normalizeOptions(array(defs).filter(v=>v.name && Array.isArray(v.options || v.values)));
  if(!options.length) {
    const map={}; array(product.variantCombinations || product.variantsStructured).forEach(v=>Object.entries(v.options || {}).forEach(([k,val])=>{(map[k] ||= new Set()).add(val);}));
    options=normalizeOptions(Object.entries(map).map(([name,values])=>({name,values:[...values]})));
  }
  return options;
}
function load(product={}, target='create') {
  if(pending)throw Error('Subiri picha zimalize kupakiwa.');
  session++;
  if(target==='edit' && mode==='create') createState=state;
  mode=target;
  state={...empty(),original:copy(product),productSku:product.sku || '',metadataVersion:Number(product.builderRevision)||0,options:normalizeOptions(product.options),attributes:normalizeAttributes(product.attributes),features:normalizeFeatures(product.features),additionalInfo:normalizeAdditionalInfo(product.additionalInfo || product.others),images:imageList(product.imagesArray || product.images || product.image || product.photo),canonical:Array.isArray(product.variantCombinations) || !Array.isArray(product.variantsStructured)};
  if(!state.options.length)state.options=legacyOptions(product);
  state.variants=copy(array(product.variantCombinations || product.variantsStructured)).map(v=>({...v,images:imageList(v.images || v.imageRefs || v.image)}));
  state.filters=copy(product.filters || {});
  state.attributes.filter(a=>a.filterable).forEach(a=>{delete state.filters[a.filterKey];delete state.filters[a.name];});
  if($('spbEditFields'))$('spbEditFields').hidden=target!=='edit'; if($('spbEditDraft'))$('spbEditDraft').hidden=target!=='edit';
  $(target==='edit'?'spbEditMount':'spbCreateMount')?.appendChild($('productBuilder'));
  if(target==='edit')fillEdit(product);
  closeEditor();render();categorySuggestions();notice('');
}
function categoryLabel(v) { return typeof v==='object' && v ? v.name || v.label || v.id || '' : v || ''; }
function fillSelect(id,values,selected) { $(id).innerHTML=[...new Set(['',...values,selected].filter(v=>v!=null))].map(v=>`<option value="${esc(v)}">${esc(v || '— Select / Custom —')}</option>`).join('');$(id).value=selected || ''; }
function fillEdit(p) {
  const category=categoryLabel(p.category), sub=categoryLabel(p.subCategory ?? p.subcategory);
  const categories=getSellerCategoryOptions(skh.advancedCategories);
  fillSelect('editCategory',categories.map(c=>c.value),category);
  for(const option of $('editCategory').options)option.textContent=categories.find(c=>c.value===option.value)?.label||option.textContent;
  fillSelect('editSubCategory',getSellerSubcategories(category,skh.advancedCategories),sub);
  const values={editBuyPrice:p.buyPrice ?? 0,editWholesalePrice:p.wholesalePrice ?? 0,editBarcode:p.barcode || '',editBaseUnit:p.baseUnit || 'Piece',editStock:p.stock ?? 0,editStockDelta:0,editLowStock:p.lowStockThreshold ?? p.lowStockAlert ?? 3,editVisibility:p.isOnline===false?'offline_only':p.isOffline===false?'online_only':'hybrid',editCustomCategory:'',editBulkUnit:p.bulkUnit || '',editConversionRatio:p.conversionRatio || 1};
  Object.entries(values).forEach(([id,val])=>{$(id).value=val;});$('editHasBulk').checked=!!p.hasBulkPackaging;
}
function integer(n,label) { if(!Number.isSafeInteger(Number(n)) || Number(n)<0)throw Error(label+' lazima iwe namba kamili ≥ 0.');return Number(n); }
function collect(productId, fresh=state.original) {
  if(pending)throw Error('Picha bado zinapakiwa. Subiri.');
  if(!taxonomyDefinitionsLoaded()){ensureTaxonomyDefinitions().catch(()=>{});throw Error('Taxonomy ya bidhaa bado inapakia. Subiri sekunde moja kisha hifadhi tena.');}
  if(!$('spbEditor').hidden)throw Error('Use / Save au Cancel field unayohariri kwanza.');
  if(mode==='edit' && Number(fresh.builderRevision || 0)!==state.metadataVersion)throw Error('Bidhaa imehaririwa sehemu nyingine. Fungua Edit tena kabla ya save.');
  state.options.forEach((o,i)=>{requireName(o.name,state.options,i);if(!o.values.length)throw Error('Selector '+o.name+' haina values. Ongeza values au Remove.');});
  const patch={attributes:state.attributes,options:state.options,features:state.features,additionalInfo:state.additionalInfo,filters:normalizeFilters(state.filters,state.attributes),builderRevision:state.metadataVersion+1};
  if(state.original.sku || state.productSku)patch.sku=state.original.sku || state.productSku;
  const offlineCreate=mode==='create'&&['offline_only','manage_only'].includes(value('prodVisibility'));
  // [UX 2026-10-31] An offline/manage product may still pick a taxonomy category (same rule as submitSeller).
  const offlineTaxonomy=offlineCreate&&value('prodCategory');
  const chosenCategory=offlineCreate?(offlineTaxonomy||value('prodOfflineCategory')||'Mchanganyiko'):value(mode==='edit'?'editCustomCategory':'') || value(mode==='edit'?'editCategory':'prodCategory');
  const chosenLeaf=offlineCreate?(offlineTaxonomy?(value('prodSubCategory')||'N/A'):'N/A'):value(mode==='edit'?'editSubCategory':'prodSubCategory');
  const schema=getProductSuggestions(chosenCategory,chosenLeaf,skh.advancedCategories?.[chosenCategory]);
  // Read-only provenance through the existing writer, not buyer/stock authority.
  // Don't rewrite legacy taxonomy or invent a canonical subcategory ID.
  if(schema.schemaReference)patch.schemaReference=schema.schemaReference;
  else if(state.original.schemaReference)patch.schemaReference={inputCategory:chosenCategory,inputLeaf:chosenLeaf,mapping:'UNREVIEWED_PATH',canonicalCategoryId:schema.canonicalRef.categoryId||null,canonicalLeaf:null};
  if(state.selectorsDirty || state.variantsDirty || !Object.hasOwn(state.original,'variants'))patch.variants=state.options.map(o=>({name:o.name,options:o.values.map(v=>v.value)}));
  const identities=new Set(), combinations=new Set(),skus=new Set();
  const rows=state.variants.map(v=>{
    const previous=array(fresh.variantCombinations).find(x=>x.variantId===v.variantId);
    const row={...v};
    if(!row.variantId)row.variantId=uid();
    if(identities.has(row.variantId))throw Error('Duplicate variant identity.');identities.add(row.variantId);
    if(!row.removed) {
      const sig=combinationKey(row.options);if(combinations.has(sig))throw Error('Duplicate combination.');combinations.add(sig);
      if(state.options.some(o=>!o.values.some(val=>val.value===row.options[o.name])) || Object.keys(row.options).length!==state.options.length)throw Error('Combination haijakamilika. Edit selectors za kila row.');
    }
    if(!state.canonical) {
      const liveLegacy = array(fresh.variantsStructured).find(x=>x.variantId===row.variantId);
      if (liveLegacy && Object.hasOwn(liveLegacy,'stock')) row.stock=liveLegacy.stock;
      else delete row.stock;
    }
    if(state.canonical) {
      row.sku=previous?.sku || row.sku?.trim();row.unitId=previous?.unitId || row.unitId?.trim();
      if(!row.sku || !row.unitId)throw Error('Kila combination inahitaji SKU na unit.');
      if(skus.has(row.sku))throw Error('Duplicate SKU.');skus.add(row.sku);
      row.price=Number(row.price || basePrice());if(!Number.isFinite(row.price)||row.price<=0)throw Error('Weka bei halali kwenye kila combination.');
      integer(row.stock,'Variant stock');row.stock=previous?.stock ?? 0;
      row.inventoryKey=previous?.inventoryKey || row.inventoryKey || `${productId}:${row.variantId}:${row.unitId}`;
      row.status=row.status==='ACTIVE' && row.available!==false && !row.removed?'ACTIVE':'INACTIVE';row.available=row.status==='ACTIVE';
    }
    return row;
  });
  // Preserve identities created in another tab; never overwrite live stock with form stock.
  // [F6 2026-10-31] Keep every stored variant at its stored index (rules compare
  // variantCombinations index by index; stock/reserved are server-only) and
  // append new combinations at the end.
  const ordered=state.canonical?array(fresh.variantCombinations).map(v=>rows.find(r=>r.variantId===v.variantId) || v).concat(rows.filter(r=>!array(fresh.variantCombinations).some(v=>v.variantId===r.variantId))):rows;
  if(state.canonical)ordered.forEach((row,i)=>{const live=array(fresh.variantCombinations)[i];if(live && live.variantId===row.variantId){row.stock=live.stock ?? 0;if(Object.hasOwn(live,'reserved'))row.reserved=live.reserved;else delete row.reserved;}else{row.stock=0;delete row.reserved;}});
  if(ordered.length || Object.hasOwn(state.original,state.canonical?'variantCombinations':'variantsStructured'))patch[state.canonical?'variantCombinations':'variantsStructured']=ordered;
  if(mode==='edit') {
    const cat=value('editCustomCategory') || value('editCategory');
    patch.category=cat===categoryLabel(state.original.category)?state.original.category:cat;
    const sub=value('editSubCategory');patch.subCategory=sub===categoryLabel(state.original.subCategory)?state.original.subCategory:sub;
    if(Object.hasOwn(state.original,'subcategory'))patch.subcategory=sub;
    // [PHASE 1 2026-10-31] Only an explicit visibility choice changes the channels (an empty value used to force hybrid).
    const vis=value('editVisibility');const ch=channelsFromVisibility(vis);if(ch){Object.assign(patch,legacyFlagsFor(ch));patch.salesChannels=ch;}
    patch.buyPrice=Number(value('editBuyPrice'));patch.wholesalePrice=Number(value('editWholesalePrice'));
    patch.baseUnit=value('editBaseUnit');patch.barcode=value('editBarcode');patch.lowStockThreshold=integer(value('editLowStock'),'Low stock');patch.lowStockAlert=patch.lowStockThreshold;
    patch.hasBulkPackaging=$('editHasBulk').checked;patch.bulkUnit=value('editBulkUnit');patch.conversionRatio=integer(value('editConversionRatio'),'Ratio');
    if(patch.hasBulkPackaging && patch.conversionRatio<1)throw Error('Conversion ratio lazima iwe ≥ 1.');
    if(!Number.isFinite(patch.buyPrice)||patch.buyPrice<0||!Number.isFinite(patch.wholesalePrice)||patch.wholesalePrice<0)throw Error('Bei si halali.');
    patch.imagesArray=state.images;patch.image=state.images[0] || '';
    if(value('editPublicationStatus')==='published' && !state.images.length)throw Error('Weka angalau picha moja kabla ya publish.');
  }
  return copy(patch);
}
function stockRequests(productId, opening=false) {
  const requests=[];
  state.variants.forEach(v=>{
    const existing=array(state.original.variantCombinations).find(x=>x.variantId===v.variantId);
    const delta=opening || !existing?Number(v.stock) || 0:Number(state.stockDeltas[v.variantId]) || 0;
    if(!Number.isSafeInteger(delta))throw Error('Stock adjustment lazima iwe namba kamili.');
    if(!existing && delta<0)throw Error('Opening stock haiwezi kuwa hasi.');
    if(delta && state.canonical)requests.push({productId,variantId:v.variantId,sku:existing?.sku || v.sku,unitId:existing?.unitId || v.unitId,inventoryKey:existing?.inventoryKey || `${productId}:${v.variantId}:${v.unitId}`,delta,movementType:opening?'OPENING_BALANCE':'ADJUSTMENT',source:opening?'PRODUCT_CREATION':'PRODUCT_EDIT',reason:opening?'Variant opening stock':'Seller variant stock adjustment',idempotencyKey:opening?'opening-'+productId+'-'+v.variantId:(state.adjustmentSession ||= uid('edit'))+'-'+v.variantId});
  });
  if(!opening) {
    const delta=Number(value('editStockDelta'))||0;if(!Number.isSafeInteger(delta))throw Error('Stock adjustment lazima iwe namba kamili.');
    if(delta)requests.push({productId,delta,movementType:'ADJUSTMENT',source:'PRODUCT_EDIT',reason:'Seller product stock adjustment',idempotencyKey:(state.adjustmentSession ||= uid('edit'))+'-base'});
  }
  return requests;
}
function resumeCreate() { if(mode==='edit'){session++;mode='create';state=createState || empty();createState=null;$('spbCreateMount').appendChild($('productBuilder'));closeEditor();render();categorySuggestions();} }
function bind() {
  if(!$('productBuilder') || $('productBuilder').dataset.bound)return;
  $('productBuilder').dataset.bound='1';
  $('spbSkipVariants')?.addEventListener('click',()=>{if(state.options.length||state.variants.length)return;closeEditor();notice('Simple product selected. No selectors or combinations are required.');render();});
  const bindings={spbBulkApplyBtn:()=>bulkApply(),spbAddOption:()=>showEditor('option'),spbAddAttribute:()=>showEditor('attribute'),spbAddFeature:()=>showEditor('feature'),spbAddAdditional:()=>showEditor('additional'),spbAddFilter:()=>filterEditor(),spbGenerate:generate,spbManualVariant:()=>manual(),spbSuggestOther:previewOther,spbAddGeneralImage:()=>attach('general')};
  Object.entries(bindings).forEach(([id,fn])=>$(id)?.addEventListener('click',fn));
  document.addEventListener('click',action);$('productBuilder').addEventListener('input',readChange);
  ['prodCategory','prodSubCategory','editCategory','editSubCategory'].forEach(id=>$(id)?.addEventListener('change',()=>{
    if(id==='editCategory')fillSelect('editSubCategory',getSellerSubcategories(value(id),skh.advancedCategories),'');
    categorySuggestions();
  }));
  // Bubble after existing target/inline category handlers finish rebuilding options.
  document.addEventListener('change',event=>{if(event.target.id==='prodCategory'){const el=$('prodSubCategory'),cat=value('prodCategory');if(!skh.advancedCategories?.[cat]){el.innerHTML='';el.add(new Option('— Select —',''));}const leaves=getSellerSubcategories(cat,skh.advancedCategories);for(const leaf of leaves)if(![...el.options].some(o=>o.value===leaf))el.add(new Option(leaf,leaf));if(leaves.length)$('subCategoryContainer').style.display='block';el.disabled=false;categorySuggestions();}});
  new MutationObserver(()=>{if($('sellerForm').style.display && $('sellerForm').style.display!=='none'){ensureTaxonomyDefinitions().catch(()=>{});resumeCreate();}}).observe($('sellerForm'),{attributes:true,attributeFilter:['style']});
  $('sellerForm').addEventListener('reset',()=>{if(mode==='create'){state=empty();session++;closeEditor();render();notice('');}});
  $('spbSaveDraft')?.addEventListener('click',()=>{const el=$('prodPublicationStatus');if(el)el.value='draft';});
  $('btnSeller')?.addEventListener('click',()=>{if($('prodPublicationStatus')?.value==='draft')notice('Saving draft. Chagua Published ili kuchapisha.');});
  $('spbEditDraft')?.addEventListener('click',()=>{const el=$('editPublicationStatus');if(el)el.value='draft';});
  render();categorySuggestions();
}
// [UX 2026-10-31] Bulk entry: one price/stock for every ENABLED variant. Stock of a variant that
// is already saved changes only through the audited stock adjustment, so it is skipped here.
function bulkApply(){
  const price=value('spbBulkPrice'),stock=value('spbBulkStock');let changed=0,skipped=0;
  state.variants.forEach(v=>{if(v.removed||v.status!=='ACTIVE')return;
    if(price!=='' && Number(price)>0){v.price=Number(price);changed++;}
    if(stock!==''){const saved=array(state.original.variantCombinations).some(x=>x.variantId===v.variantId);if(saved)skipped++;else{v.stock=Math.max(0,Math.trunc(Number(stock)||0));changed++;}}});
  state.variantsDirty=true;exportState();render();
  notice(changed?`Imewekwa kwa variants ${state.variants.filter(v=>!v.removed&&v.status==='ACTIVE').length} zilizowashwa.`+(skipped?` Stock ya variants ${skipped} zilizohifadhiwa haikubadilishwa (tumia marekebisho ya stock).`:''):'Washa variants kwanza, kisha weka bei au stock.');
}
// [UX 2026-10-31] Copy a previous product: selectors/attributes/features as a TEMPLATE only
// (no variant ids, SKUs, stock or images; the seller generates this product's own variants).
function prefill(t){
  if(mode!=='create')resumeCreate();
  state={...empty(),options:normalizeOptions(array(t&&t.options)),attributes:normalizeAttributes(array(t&&t.attributes)),features:normalizeFeatures(array(t&&t.features))};
  state.options.forEach(o=>{o.id=uid('selector');o.values.forEach(v=>{v.id=uid('value');v.images=[];});});
  session++;closeEditor();render();
  if(state.options.length){const d=$('sellerVariantsDetails');if(d)d.open=true;notice('Chaguo za variants zimenakiliwa. Bonyeza "Tengeneza variants" upate variants mpya za bidhaa hii.');}
}
// [2026-12-07] Quick-specs panel adapters writing directly into authoritative Product Builder state.
function setQuickAttribute(name, val, filterable = true) {
  const n = String(name || '').trim(); if (!n) return;
  const v = String(val == null ? '' : val).trim();
  const idx = state.attributes.findIndex(a => nameKey(a.name) === nameKey(n));
  if (!v) {
    if (idx >= 0) { state.attributes.splice(idx, 1); exportState(); render(); }
    return;
  }
  if (idx >= 0) { state.attributes[idx].value = v; if (filterable) state.attributes[idx].filterable = true; }
  else { state.attributes.push({ id: uid('attribute'), name: n, value: v, type: 'text', display: true, source: 'SELLER', filterable: !!filterable, filterKey: n }); }
  exportState(); render();
}
function toggleQuickOptionValue(optName, valLabel) {
  const n = String(optName || '').trim(), v = String(valLabel || '').trim(); if (!n || !v) return false;
  let opt = state.options.find(o => nameKey(o.name) === nameKey(n));
  if (!opt) {
    opt = { id: uid('selector'), name: n, selectorType: /colou?r|rangi/i.test(n) ? 'color' : 'button', display: true, source: 'SELLER', values: [] };
    state.options.push(opt);
  }
  const vi = opt.values.findIndex(x => key(x.label || x.value || x) === key(v));
  let added = false;
  if (vi >= 0) {
    opt.values.splice(vi, 1);
    if (!opt.values.length) state.options = state.options.filter(o => o !== opt);
  } else {
    opt.values.push({ id: uid('value'), label: v, value: v, images: [] });
    added = true;
  }
  state.selectorsDirty = true; exportState(); render();
  return added;
}
function toggleQuickFeature(featName) {
  const n = String(featName || '').trim(); if (!n) return false;
  const idx = state.features.findIndex(f => nameKey(f.name || f.label || f) === nameKey(n));
  let added = false;
  if (idx >= 0) state.features.splice(idx, 1);
  else { state.features.push({ id: uid('feature'), name: n, value: 'Yes', type: 'text', display: true, source: 'SELLER', filterable: false }); added = true; }
  exportState(); render();
  return added;
}
function getQuickState() {
  return {
    attributes: copy(state.attributes),
    options: copy(state.options),
    features: copy(state.features),
    variants: state.variants.filter(v => !v.removed).length
  };
}
window.skhProductBuilder={load,collect,stockRequests,resumeCreate,prefill,bulkApply,setQuickAttribute,toggleQuickOptionValue,toggleQuickFeature,getQuickState,hasPending:()=>pending>0,afterMetadata:()=>{state.metadataVersion++;},getOriginal:()=>copy(state.original)};
window.skhProductBuilderReset=()=>{state=empty();session++;closeEditor();render();};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
