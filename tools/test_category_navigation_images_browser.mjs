import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const port=process.env.SKH_PREVIEW_PORT||'4174';
const screenshotDir=process.env.SKH_CATEGORY_SCREENSHOT_DIR||path.join(root,'_source_backups');
const tag=process.env.SKH_CATEGORY_SCREENSHOT_TAG||'after';
fs.mkdirSync(screenshotDir,{recursive:true});
const save=(name)=>path.join(screenshotDir,`categories-${tag}-${name}.png`);
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:390,height:900}});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return ['127.0.0.1','localhost','::1'].includes(url.hostname)?route.continue():route.abort();
 });
 await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'load'});
 await page.waitForFunction(()=>window.previewReady);
 await page.evaluate(async()=>{
  const core=await import('/shared/category-filter-core.mjs');
  Object.assign(window.skh,{canonicalCategoryId:core.canonicalCategoryId,categoryLabel:core.categoryLabel,buyerProductCategories:()=>core.buyerProductCategories(Object.keys(window.skh.advancedCategories||{})),buyerSubcategories:core.buyerSubcategories,legacySubcategoriesFor:id=>core.legacySubcategoriesFor(id,window.skh.advancedCategories||{})});
  window.__feedCalls=[];
  window.skh.loadMainFeed=collection=>window.__feedCalls.push(collection);
  window.scrollTo=()=>{};
  window.skh.currentFeedCollection='products';
  window.skh.activeCategory='Zote';
  window.closeModals();
  window.resetAppState=()=>{window.skh.activeCategory='Zote';window.skh.activeSubCategory='Zote';window.skh.activeFilterValues={};};
  const mainMenu=document.getElementById('mainMenu');
  if(mainMenu)mainMenu.style.display='none';
  window.updateApp('home',document.getElementById('navTabHome'));
 });
 await page.evaluate(()=>import('/js/app/01-market.js'));
 await page.addScriptTag({url:'/js/app/83-category-photos.js'});
 await page.waitForFunction(()=>document.querySelectorAll('#categoryPhotoStrip .cps-card').length>0);
 await page.locator('#categoryStrip').screenshot({path:save('home')});
 await page.locator('#categoryPhotoStrip .cps-card--more').scrollIntoViewIfNeeded();
 const carousel=await page.evaluate(()=>{
  const strip=document.getElementById('categoryPhotoStrip');
  const more=strip.querySelector('.cps-card--more').getBoundingClientRect();
  const bounds=strip.getBoundingClientRect();
  return {count:strip.querySelectorAll('.cps-card').length,moreVisible:more.left>=bounds.left-1&&more.right<=bounds.right+1,overflow:strip.scrollWidth>strip.clientWidth,scrollLeft:strip.scrollLeft,maxScroll:strip.scrollWidth-strip.clientWidth,moreLeft:more.left,moreRight:more.right,stripLeft:bounds.left,stripRight:bounds.right};
 });
 assert(carousel.count>1);assert.equal(carousel.overflow,true);assert.equal(carousel.moreVisible,true,'the carousel More card is reachable at its end: '+JSON.stringify(carousel));
 const expected=await page.evaluate(()=>window.skh.buyerProductCategories().map(category=>category.value));
 assert(expected.length>0);
 assert.equal(new Set(expected).size,expected.length,'buyer category data contains no duplicates');
 await page.locator('#categoryStrip .cps-open-explorer').click();
 assert.equal(await page.locator('#categoryModal').evaluate(element=>getComputedStyle(element).display),'flex','Gundua Soko title opens the category explorer');
 await page.locator('#categoryModal .category-explorer__back').click();
 await page.locator('#categoryStrip .cps-more').click();
 await page.locator('#categoryModal').screenshot({path:save('full-page')});
 const allCount=await page.locator('#categoryModal .category-explorer__all').count();
 assert.equal(allCount,1,'one pinned All category action is rendered');
 const categoryCount=await page.locator('#catGridContainer .cat-box[data-cat]').count();
 assert.equal(categoryCount,expected.length,'every existing buyer category is rendered exactly once');
 await page.locator('#catGridContainer .cat-box[data-cat]').first().scrollIntoViewIfNeeded();
 await page.locator('#catGridContainer .cat-box[data-cat]').first().click();
 let state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,calls:window.__feedCalls.length}));
 assert.equal(state.cat,expected[0]);assert.equal(state.sub,'Zote');assert(state.calls>0);
 await page.locator('#categoryStrip .cps-more').click();
 await page.locator('#categoryModal .category-explorer__back').click();
 state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory}));
 assert.equal(state.cat,expected[0],'Back preserves the selected category feed');assert.equal(state.sub,'Zote');
 await page.locator('#categoryStrip .cps-more').click();
 assert.equal(await page.locator('#categoryModal .category-explorer__all').getAttribute('aria-pressed'),'false');
 const callsBeforeAll=await page.evaluate(()=>window.__feedCalls.length);
 await page.locator('#categoryModal .category-explorer__all').click();
 state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,filters:window.skh.activeFilterValues,calls:window.__feedCalls.length}));
 assert.equal(state.cat,'Zote');assert.equal(state.sub,'Zote');assert.deepEqual(state.filters,{});assert.equal(state.calls,callsBeforeAll+1,'one All action issues one immediate feed refresh');
 await page.evaluate(()=>{const heading=document.getElementById('feedTitleText');if(heading)heading.textContent='Kategoria: Old stale heading';});
 await page.locator('#categoryStrip .cps-more').click();
 assert.equal(await page.locator('#categoryModal .category-explorer__all').getAttribute('aria-pressed'),'true','authoritative Zote state wins over a stale feed heading');
 assert.equal(await page.locator('#categoryModal .cat-box.is-active').count(),0);
 await page.locator('#categoryModal .category-explorer__back').click();
 const allScopes=await page.evaluate(()=>{
  window.skh.currentFeedCollection='services';window.skh.activeServiceSection='online';window.skh.activeCategory='Home & Personal';window.skh.activeSubCategory='Example';window.skh.activeFilterValues={price:'high'};window.selectAdvancedCategory('Zote','all');
  const services={collection:window.skh.currentFeedCollection,section:window.skh.activeServiceSection,category:window.skh.activeCategory,subcategory:window.skh.activeSubCategory,filters:window.skh.activeFilterValues};
  window.skh.currentFeedCollection='drivers';window.skh.activeDeliverySection='Passenger';window.skh.activeCategory='Passenger';window.skh.activeSubCategory='Boda';window.skh.activeFilterValues={vehicle:'Boda'};window.selectAdvancedCategory('Zote','all');
  const drivers={collection:window.skh.currentFeedCollection,section:window.skh.activeDeliverySection,category:window.skh.activeCategory,subcategory:window.skh.activeSubCategory,filters:window.skh.activeFilterValues};
  window.skh.currentFeedCollection='products';window.selectAdvancedCategory('Zote','all');
  return {services,drivers};
 });
 assert.deepEqual(allScopes.services,{collection:'services',section:'all',category:'Zote',subcategory:'Zote',filters:{}});
 assert.deepEqual(allScopes.drivers,{collection:'drivers',section:'all',category:'Zote',subcategory:'Zote',filters:{}});
 for(const cat of expected.slice(1,3)){
  await page.locator('#categoryStrip .cps-more').click();
  const target=page.locator('#categoryModal .cat-box[data-cat]').filter({has:page.locator('.cat-icon')});
  const index=await target.evaluateAll((els,id)=>els.findIndex(element=>element.dataset.cat===id),cat);assert(index>=0,cat);
  const node=target.nth(index);await node.scrollIntoViewIfNeeded();await node.click();
  state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,calls:window.__feedCalls.length}));
  assert.equal(state.cat,cat);assert.equal(state.sub,'Zote');assert(state.calls>0);
 }
 for(let index=0;index<3;index++){
  await page.locator('#categoryStrip .cps-more').click();
  await page.locator('#categoryModal .category-explorer__back').click();
  assert.equal(await page.locator('#categoryModal').evaluate(element=>getComputedStyle(element).display),'none');
 }
 await page.locator('#categoryPhotoStrip .cps-card--more').scrollIntoViewIfNeeded();
 await page.locator('#categoryPhotoStrip .cps-card--more').click();
 assert.equal(await page.locator('#categoryModal').evaluate(element=>getComputedStyle(element).display),'flex','Zaidi carousel tile opens the category explorer');
 await page.locator('#categoryModal .category-explorer__back').click();
 await page.setViewportSize({width:1280,height:900});
 await page.locator('#categoryStrip .cps-open-explorer').click();
 await page.locator('#categoryModal').screenshot({path:save('desktop')});
 const desktop=await page.evaluate(()=>({columns:getComputedStyle(document.getElementById('catGridContainer')).gridTemplateColumns.split(/\s+/).length,width:document.querySelector('#categoryModal .category-explorer').getBoundingClientRect().width,overflow:document.documentElement.scrollWidth>window.innerWidth}));
 assert.equal(desktop.columns,7);assert(desktop.width<=1120);assert.equal(desktop.overflow,false);
 console.log(`PASS navigation: ${expected.length} buyer categories render once; Gundua Soko, Kategoria zote, Zaidi, category selection, All reset and Back work with immediate feed refresh. Mobile and desktop screenshots saved (local mock cloud; external URLs blocked).`);
}finally{await browser.close()}
