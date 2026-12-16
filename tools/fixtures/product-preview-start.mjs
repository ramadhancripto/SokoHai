// Controls only for navigating the existing UI; no duplicated product renderer.
const config=await (await fetch('/preview-config.json')).json(),$=id=>document.getElementById(id);
window.liveCatalog=config.live;window.stripUndefined=x=>JSON.parse(JSON.stringify(x));
window.loadAndRenderDashboard=()=>{};
window.closeModals=()=>document.querySelectorAll('.overlay-menu,#editModal').forEach(e=>e.style.display='none');
$('skhBootSplash')?.remove();document.documentElement.classList.remove('skh-booting');
await import('/js/app/06-product-builder.js');await import('/js/app/05-forms.js');await import('/js/app/08-app-state.js');await import('/js/app/12-sys-modes.js');await import('/js/app/39-product-showcase.js');
await import('/js/11-uploads.js');
window.skhProdPicker=skhInitPhotoPicker({galleryInput:'prodImage',cameraInput:'prodImageCam',previewId:'prodImagePreviews',max:6,min:1,hintId:'prodImageCount'});
skh.getOptimizedImageUrl=x=>x;
(0,eval)(config.save);(0,eval)(config.media);
// Existing uploader/picker remains. Only remote Cloudinary HTTP is intercepted:
// selected files become session-local URLs, not a second uploader authority.
const realFetch=window.fetch.bind(window);
window.fetch=async(input,opts)=>{if(String(input).includes('api.cloudinary.com')){const file=opts?.body?.get('file');if(!(file instanceof Blob))throw Error('Preview upload missing file');return new Response(JSON.stringify({secure_url:URL.createObjectURL(file)}),{headers:{'Content-Type':'application/json'}});}return realFetch(input,opts);};
window.openImageZoom=()=>{};window.zoomProductImage=()=>{};
// [REPAIR 2026-10] Fixture shims for helpers that live in modules this preview
// does not load (14-map-onboarding.js, the product modal in 07-product.js).
if(typeof window.skhUpdateSellerSubmitLabel!=='function')window.skhUpdateSellerSubmitLabel=()=>{};
if(typeof window.skhRenderProductMedia!=='function')window.skhRenderProductMedia=(pics)=>{const s=$('pmImageSlider');if(!s)return;s.innerHTML=(pics||[]).map(u=>'<img src="'+String(u)+'" alt="" style="width:100%">').join('');};
populateFormCategories();
const previewCss=document.createElement('style');
previewCss.textContent=`
#previewNavigation{position:sticky;top:0;z-index:30000;background:#edf8f2;padding:8px 10px;border-bottom:1px solid #99bea9;display:flex;gap:8px;flex-wrap:wrap;align-items:center;color:#164c38}
#previewNavigation button{padding:6px 10px}
html body:has(#previewNavigation) .overlay-menu{
  top:var(--skh-preview-bar,0px)!important;
  height:calc(100dvh - var(--skh-preview-bar,0px))!important;
  max-height:none!important;
}
html body:has(#previewNavigation) #plusMenu{
  height:calc(100dvh - var(--skh-preview-bar,0px) - 72px)!important;
  padding:8px 0!important;
  justify-content:flex-start!important;
  overflow-y:auto!important;
  -webkit-overflow-scrolling:touch;
}
html body:has(#previewNavigation) #plusMenu > .form-box,
html body:has(#previewNavigation) #plusMenu #sellerForm{
  position:relative!important;
  top:auto!important;left:auto!important;
  transform:none!important;
  flex:0 0 auto!important;
  height:auto!important;
  max-height:none!important;
  min-height:min-content!important;
  overflow:visible!important;
  width:min(520px,96%)!important;
  margin:0 auto 16px!important;
}`;
document.head.appendChild(previewCss);
const bar=document.createElement('aside');bar.id='previewNavigation';
bar.innerHTML='<strong>LOCAL PRODUCT PREVIEW · mock cloud · session-only</strong><button id="previewSeller" type="button">Seller</button><button id="previewEdit" type="button">Edit last saved</button><button id="previewBuyer" type="button">Buyer: last saved</button><span id="previewStatus">No real uploads, accounts or orders.</span>';
document.body.prepend(bar);
const syncPreviewBar=()=>{const h=Math.ceil(bar.getBoundingClientRect().height)+'px';document.documentElement.style.setProperty('--skh-preview-bar',h);document.body.style.setProperty('--skh-preview-bar',h);};
new ResizeObserver(syncPreviewBar).observe(bar);
syncPreviewBar();
const show=e=>{for(let n=e;n&&n!==document.body;n=n.parentElement){n.style.display=n.classList.contains('overlay-menu')?'flex':'block';n.style.visibility='visible';}};
window.previewSeller=()=>{
  closeModals();
  const mm=$('mainMenu'); if(mm) mm.style.display='none';
  document.querySelectorAll('#plusMenu .form-box').forEach(e=>{ if(e.id!=='sellerForm') e.style.display='none'; });
  skhProductBuilder.resumeCreate();
  show($('sellerForm'));
};
const last=()=>[...testDocs.entries()].at(-1);
$('previewSeller').onclick=previewSeller;
$('previewEdit').onclick=async()=>{const x=last();if(!x){$('previewStatus').textContent='Save a product first.';return;}closeModals();await openEditModal(x[0],'products');show($('editModal'));};
$('previewBuyer').onclick=()=>{const x=last();if(!x){$('previewStatus').textContent='Save a product first.';return;}closeModals();const p={...x[1],id:x[0]};skh.currentOpenProduct=p;$('pmTitle').textContent=p.title||p.name;skhRenderProductMedia(p.imagesArray||p.images||[]);skhRenderShowcase(p,'products');show($('productModal'));};
window.alert=text=>{$('previewStatus').textContent=String(text);};
previewSeller();window.previewReady=true;
