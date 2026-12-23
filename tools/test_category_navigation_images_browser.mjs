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
 await page.locator('#categoryStrip').screenshot({path:save('home-before-or-after')});
 const expected=await page.evaluate(()=>window.skh.buyerProductCategories().map(category=>category.value));
 assert(expected.length>0);
 assert.equal(new Set(expected).size,expected.length,'buyer category data contains no duplicates');
 await page.evaluate(()=>window.openCategoryModal());
 await page.locator('#categoryModal').screenshot({path:save('full-page-before-or-after')});
 const allCount=await page.locator('#catGridContainer .cat-box--all').count();
 assert.equal(allCount,1,'one visible All category entry is rendered');
 const categoryCount=await page.locator('#catGridContainer .cat-box[data-cat]').count();
 assert.equal(categoryCount,expected.length,'every existing buyer category is rendered exactly once');
 await page.locator('#catGridContainer .cat-box[data-cat]').first().scrollIntoViewIfNeeded();
 await page.locator('#catGridContainer .cat-box[data-cat]').first().click();
 let state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,calls:window.__feedCalls.length}));
 assert.equal(state.cat,expected[0]);assert.equal(state.sub,'Zote');assert(state.calls>0);
 await page.evaluate(()=>window.openCategoryModal());
 await page.locator('#catGridContainer .cat-box--all').click();
 state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,filters:window.skh.activeFilterValues,calls:window.__feedCalls.length}));
 assert.equal(state.cat,'Zote');assert.equal(state.sub,'Zote');assert.deepEqual(state.filters,{});assert(state.calls>1);
 for(const cat of expected.slice(1,3)){
  await page.evaluate(()=>window.openCategoryModal());
  const target=page.locator('#categoryModal .cat-box[data-cat]').filter({has:page.locator('.cat-icon')});
  const index=await target.evaluateAll((els,id)=>els.findIndex(element=>element.dataset.cat===id),cat);assert(index>=0,cat);
  const node=target.nth(index);await node.scrollIntoViewIfNeeded();await node.click();
  state=await page.evaluate(()=>({cat:window.skh.activeCategory,sub:window.skh.activeSubCategory,calls:window.__feedCalls.length}));
  assert.equal(state.cat,cat);assert.equal(state.sub,'Zote');assert(state.calls>0);
 }
 for(let index=0;index<3;index++){
  await page.evaluate(()=>window.openCategoryModal());
  await page.locator('#categoryModal .category-explorer__back').click();
  assert.equal(await page.locator('#categoryModal').evaluate(element=>getComputedStyle(element).display),'none');
 }
 console.log(`PASS navigation: ${expected.length} buyer categories render once; selecting categories, returning to All, reopening More, and closing all refresh through the existing feed selection handler (local mock cloud).`);
}finally{await browser.close()}
