import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CANONICAL_CATEGORIES} from '../shared/category-filter-core.mjs';
import {legacyServiceDataMap} from './legacy_catalog_source.mjs';

const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const port=process.env.SKH_PREVIEW_PORT||'4174';
const screenshotDir=process.env.SKH_CATEGORY_SCREENSHOT_DIR||path.join(root,'_source_backups');
const tag=process.env.SKH_CATEGORY_SCREENSHOT_TAG||'after';
const services=Object.values(legacyServiceDataMap()).flatMap(section=>Object.keys(section));
const transport=['Watu (Ride)','Kawaida (Parcels)','Mizigo Mikubwa','Dharura (Express)'];
fs.mkdirSync(screenshotDir,{recursive:true});
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:320,height:900}});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return ['127.0.0.1','localhost','::1'].includes(url.hostname)?route.continue():route.abort();
 });
 await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'load'});
 await page.waitForFunction(()=>window.previewReady);
 await page.evaluate(async()=>{
  const core=await import('/shared/category-filter-core.mjs');
  Object.assign(window.skh,{canonicalCategoryId:core.canonicalCategoryId,categoryLabel:core.categoryLabel,buyerProductCategories:()=>core.buyerProductCategories(Object.keys(window.skh.advancedCategories||{}))});
  document.querySelectorAll('.overlay-menu').forEach(element=>element.style.display='none');
 });
 await page.addScriptTag({url:'/js/app/83-category-photos.js'});
 await page.evaluate(({cats,services,transport})=>{
  const modal=document.getElementById('categoryModal');
  modal.style.display='flex';
  const grid=document.getElementById('catGridContainer');
  grid.innerHTML='';
  for(const item of cats.map(category=>({name:category.id,cat:category.id})).concat(services.concat(transport).map(name=>({name})))){
   const box=document.createElement('div');
   box.className='cat-box';
   if(item.cat)box.dataset.cat=item.cat;
   const icon=document.createElement('div');
   icon.className='cat-icon';
   const label=document.createElement('div');
   label.className='cat-name';
   label.textContent=item.name.toUpperCase();
   box.append(icon,label);
   grid.append(box);
  }
 },{cats:CANONICAL_CATEGORIES,services,transport});
 const expected=CANONICAL_CATEGORIES.length+services.length+transport.length;
 await page.waitForFunction(count=>document.querySelectorAll('#categoryModal .cat-box[data-cps-done="1"]').length===count,expected,{timeout:10000});
 await page.evaluate(()=>document.querySelectorAll('#categoryModal .cat-icon img').forEach(image=>image.loading='eager'));
 await page.waitForFunction(()=>[...document.querySelectorAll('#categoryModal .cat-icon img')].every(image=>image.complete),null,{timeout:20000});
 for(const width of [320,390,768,1280]){
  if(width!==320){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  }
  if(width===390){
   await page.locator('#catGridContainer').evaluate(grid=>grid.scrollTop=0);
   await page.locator('#categoryModal').screenshot({path:path.join(screenshotDir,`categories-${tag}-grid.png`)});
  }
  await page.locator('#catGridContainer .cat-box').last().scrollIntoViewIfNeeded();
  const state=await page.evaluate(()=>{
   const grid=document.getElementById('catGridContainer');
   const boxes=[...grid.querySelectorAll('.cat-box')];
   const frames=[...document.querySelectorAll('#categoryModal .cat-icon.skh-cat-photo')].map(element=>element.getBoundingClientRect());
   const lastAtBottom=boxes.at(-1)?.getBoundingClientRect();
   const viewport=grid.getBoundingClientRect();
   return {
    boxes:boxes.length,
    images:document.querySelectorAll('#categoryModal .cat-icon img').length,
    broken:[...document.querySelectorAll('#categoryModal .cat-icon img')].filter(image=>!image.naturalWidth).map(image=>image.getAttribute('src')),
    nonSquare:frames.filter(rect=>Math.abs(rect.width-rect.height)>1).length,
    maxFrameSize:Math.max(...frames.map(rect=>rect.width)),
    imageFits:[...document.querySelectorAll('#categoryModal .cat-icon img')].every(image=>getComputedStyle(image).objectFit==='contain'),
    pending:document.querySelectorAll('#categoryModal .skh-photo-pending').length,
    columns:getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length,
    background:getComputedStyle(document.getElementById('categoryModal')).backgroundImage,
    frameAspectOk:frames.length>0&&frames.every(rect=>{const a=rect.width/rect.height;return a>1.3&&a<1.37;}),
    namesClamped:[...grid.querySelectorAll('.cat-box .cat-name')].some(el=>el.scrollHeight-el.clientHeight>2),
    whiteCards:boxes.every(box=>getComputedStyle(box).backgroundColor==='rgb(255, 255, 255)'),
    scroll:document.documentElement.scrollWidth,
    lastAtBottom:!!lastAtBottom&&lastAtBottom.bottom<=viewport.bottom+1,
    logo:document.querySelector('.top-nav-row .skh-brand-logo')?.getAttribute('src')
   };
  });
  /* [CLOUD REDESIGN 2026-12-24] spec mpya ya mmiliki: simu columns 2, tablet 3,
     desktop 4 (900-1149) / 5 (>=1150); fremu kubwa za 4:3; anga+mawingu nyuma. */
  const columns=width<600?2:width<900?3:width<1150?4:5;
  assert.equal(state.boxes,expected);
  assert.equal(state.images,state.boxes);
  assert.deepEqual(state.broken,[]);
  assert.equal(state.frameAspectOk,true,'category image frames are large 4:3 tiles at every width');
  assert.ok(state.maxFrameSize>100,'category images are large, not tiny icons ('+state.maxFrameSize+'px)');
  assert.equal(state.namesClamped,false,'category names are never clamped/cut');
  assert.equal(state.imageFits,true,'category images use contain sizing');
  assert.equal(state.pending,0);
  assert.equal(state.columns,columns,`${columns} responsive category columns`);
  assert.ok(state.background.includes('sky-clouds.svg'),'Categories explorer sits on the shared cloud/sky background');
  assert.equal(state.whiteCards,true,'Category cards retain their white background');
  assert.equal(state.scroll,width);
  assert.equal(state.lastAtBottom,true,'the last category can scroll fully into view');
  assert.ok(['assets/img/sokohai-cart-mark.png','assets/img/sokohai-cart-mark-192.webp'].includes(state.logo),'SokoHai brand mark remains visible');
  console.log(`PASS ${width}px: ${state.images} category/service/transport tiles, ${state.columns} columns, large contained 4:3 images, cloud background, scrollable final row, no page overflow (local mock cloud).`);
 }
}finally{await browser.close()}
