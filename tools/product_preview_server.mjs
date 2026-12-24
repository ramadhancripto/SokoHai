// Local-only test host: serves actual generated markup/CSS/modules, replacing
// only bootstrap/cloud boundaries. Never deploy this fixture as production.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('..',import.meta.url))),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const b=read('js/app/00-bootstrap.js'),ctx={skh:{}};
vm.runInNewContext(b.slice(b.indexOf('skh.advancedCategories ='),b.indexOf('\n',b.indexOf('};',b.indexOf('skh.advancedCategories =')))),ctx);
const save=b.slice(b.indexOf('skh.saveData ='),b.indexOf('\nskh.activeSubCategory',b.indexOf('skh.saveData =')));
const product=read('js/app/07-product.js');const media=product.slice(product.indexOf('window.skhRenderProductMedia ='),product.indexOf('// Tafsiri'));
http.createServer((req,res)=>{try{
 const url=new URL(req.url,'http://preview'),p=decodeURIComponent(url.pathname);let body,type='text/javascript';
 const androidHybridPreview=p==='/index.html'&&url.searchParams.get('source')==='android-hybrid';
 const androidBootstrapRequest=String(req.headers.cookie||'').includes('skh_android_preview=1')||(()=>{try{return new URL(req.headers.referer||'').searchParams.get('source')==='android-hybrid';}catch{return false;}})();
 if(androidHybridPreview){
  type='text/html';body=read('index.html').replace('</head>','<script>window.SKH_LOCAL_FUNCTIONS_SERVER=true;window.SKH_EMULATOR={projectId:"demo-sokohai",firestore:{host:"127.0.0.1",port:8085},authUrl:"http://127.0.0.1:9099"};window.SKH_FUNCTIONS_URL="http://127.0.0.1:5055/__fn";</script></head>');
 }else if(p==='/'){
  type='text/html';body=read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  body=body.replace('</body>','<script type="module" src="/tools/fixtures/product-preview-start.mjs"></script></body>');
 }else if(p==='/preview-config.json'){type='application/json';body=JSON.stringify({live:ctx.skh.advancedCategories,save,media});}
 else if(p==='/js/app/00-bootstrap.js'&&androidBootstrapRequest)body=read('js/app/00-bootstrap.js');
 else if(p==='/js/app/00-bootstrap.js')body=read('tools/fixtures/taxonomy-browser-cloud.mjs');
 else {const file=path.resolve(root,'.'+p),relative=path.relative(root,file);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 type=({'.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json','.woff2':'font/woff2','.html':'text/html'})[path.extname(file)]||'text/javascript';body=fs.readFileSync(file);}
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store',...(androidHybridPreview?{'Set-Cookie':'skh_android_preview=1; Path=/; SameSite=Lax'}:{})});res.end(body);
 }catch(e){res.writeHead(500);res.end(String(e));}}).listen(Number(process.env.PORT || 4174), process.env.HOST || '127.0.0.1',()=>console.log(`Actual Product UI fixture on ${process.env.HOST || '127.0.0.1'}:${Number(process.env.PORT || 4174)} — mock cloud, session-only products`));
