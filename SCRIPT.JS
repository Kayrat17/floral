/* FLORAL — Supabase cloud edition. Existing visual design and workflows retained. */
const SUPABASE_URL = 'https://uwouttpjwyxressbffjh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_mDjJDVCZod-kynp3e2kgdg_Xbs6VzUD';
// Do not let a failed CDN load stop the whole app: show a readable login error instead.
const supabaseClient = (window.supabase && typeof window.supabase.createClient === 'function')
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

let products=[], sales=[], purchases=[], expenses=[], writeoffs=[];
let currentUser=null, currentRole='employee', selectedWriteoffPhoto=null;
const $ = id => document.getElementById(id);
const money = value => Number(value||0).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₸';
const escapeHTML = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatDate = value => value ? new Date(value).toLocaleString('ru-RU') : '';
const fromRow = row => ({...row, date:row.created_at || row.date, photo:row.photo_url || row.photo || null});
function notify(message){ alert(message); }
function setAuthMessage(message){ const el=$('authMessage'); if(el) el.textContent=message||''; }
function getShortUserName(email, profile){
  if(profile && profile.display_name && profile.display_name.trim()) return profile.display_name.trim();
  const normalized=String(email||'').trim().toLowerCase();
  if(normalized==='kayratsaduahas@gmail.com') return 'Кайрат';
  const local=normalized.split('@')[0]||'';
  if(/aruna|аруна/i.test(local)) return 'Аруна';
  return local || 'Пользователь';
}

async function login(){
  const email=$('authEmail')?.value.trim()||'', password=$('authPassword')?.value||'';
  const button=$('loginButton');
  if(!email||!password){setAuthMessage('Введите почту и пароль.');return;}
  if(!supabaseClient){setAuthMessage('Не загрузилась библиотека подключения. Проверьте интернет и обновите страницу.');return;}
  if(button) button.disabled=true;
  setAuthMessage('Выполняется вход…');
  try{
    const {error}=await supabaseClient.auth.signInWithPassword({email,password});
    if(error){setAuthMessage('Не удалось войти: '+error.message);return;}
    await initializeApp();
  }catch(error){
    console.error('FLORAL login error:',error);
    setAuthMessage('Ошибка входа: '+(error?.message||'не удалось связаться с сервером'));
  }finally{if(button)button.disabled=false;}
}
async function logout(){
  try{if(supabaseClient) await supabaseClient.auth.signOut();}
  catch(error){console.error('FLORAL logout error:',error);}
  location.reload();
}
async function initializeApp(){
  const gate=$('authGate');
  if(!supabaseClient){if(gate)gate.style.display='flex';setAuthMessage('Не загрузилась библиотека Supabase. Проверьте интернет, затем обновите страницу.');return;}
  try{
    const {data,error}=await supabaseClient.auth.getSession();
    if(error) throw error;
    const session=data?.session;
    if(!session){if(gate)gate.style.display='flex';return;}
    currentUser=session.user;
    const {data:profile,error:profileError}=await supabaseClient.from('profiles').select('role,display_name').eq('id',currentUser.id).single();
    if(profileError||!profile){
      setAuthMessage('Вход выполнен, но профиль не найден. Проверьте запись пользователя в public.profiles. '+(profileError?.message||''));
      if(gate)gate.style.display='flex'; return;
    }
    currentRole=profile.role||'employee';
    if(gate)gate.style.display='none';
    const logoutButton=$('logoutButton'); if(logoutButton)logoutButton.style.display='inline-block';
    const badge=$('userBadge'); if(badge){badge.textContent=getShortUserName(currentUser.email,profile);badge.title=currentRole==='admin'?'Администратор':'Сотрудник';}
    const migration=$('migrationPanel'); if(migration)migration.style.display=currentRole==='admin'?'block':'none';
    await loadCloudData();
  }catch(error){
    console.error('FLORAL initialization error:',error);
    if(gate)gate.style.display='flex';
    setAuthMessage('Не удалось подключиться к Supabase: '+(error?.message||'неизвестная ошибка'));
  }
}
async function loadCloudData(){
  if(!supabaseClient){notify('Нет подключения к Supabase.');return false;}
  const specs=[['products','products'],['sales','sales'],['purchases','purchases'],['expenses','expenses'],['writeoffs','writeoffs']];
  try{
    const results=await Promise.all(specs.map(([table])=>supabaseClient.from(table).select('*').order('created_at',{ascending:true})));
    for(let i=0;i<results.length;i++){
      if(results[i].error){notify('Ошибка загрузки '+specs[i][0]+': '+results[i].error.message);return false;}
    }
    products=results[0].data||[]; sales=(results[1].data||[]).map(fromRow); purchases=(results[2].data||[]).map(fromRow); expenses=(results[3].data||[]).map(fromRow); writeoffs=(results[4].data||[]).map(fromRow);
    await resolveWriteoffPhotos(); render(); return true;
  }catch(error){console.error('FLORAL data loading error:',error);notify('Не удалось загрузить данные: '+(error?.message||'проверьте интернет'));return false;}
}
async function resolveWriteoffPhotos(){
  for(const item of writeoffs){
    if(item.photo_path){const {data,error}=await supabaseClient.storage.from('writeoff-photos').createSignedUrl(item.photo_path,3600);if(!error)item.photo=data.signedUrl;}
  }
}
function showPage(id,button){
  document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));
  const page=$(id); if(!page)return; page.classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach(x=>x.classList.remove('active')); if(button)button.classList.add('active');
  const titles={dashboard:'Главная панель',products:'Управление товарами',sales:'Продажи',purchases:'Закупки',expenses:'Расходы',writeoffs:'Списания цветов',reports:'Финансовая отчётность'};
  $('pageTitle').textContent=titles[id]||'FLORAL'; render();
}
function requireAdmin(){if(currentRole!=='admin'){notify('Это действие доступно только администратору.');return false;}return true;}
async function addProduct(){
  if(!requireAdmin())return;
  const name=$('productName').value.trim(), quantity=Number($('productQuantity').value), purchase=Number($('productPurchase').value), price=Number($('productPrice').value);
  if(!name||!Number.isInteger(quantity)||quantity<=0||!Number.isFinite(purchase)||purchase<0||!Number.isFinite(price)||price<=0){notify('Проверьте правильность заполнения!');return;}
  if(products.some(p=>p.name.toLowerCase()===name.toLowerCase())){notify('Такой товар уже существует! Используйте раздел закупок.');return;}
  const {data:p,error}=await supabaseClient.from('products').insert({name,quantity,purchase,price}).select().single();
  if(error){notify('Не удалось добавить товар: '+error.message);return;}
  const {error:pe}=await supabaseClient.from('purchases').insert({product_id:p.id,product:name,quantity,price:purchase,total:quantity*purchase});
  if(pe){notify('Товар добавлен, но начальная закупка не записалась: '+pe.message);}
  await loadCloudData(); ['productName','productQuantity','productPurchase','productPrice'].forEach(id=>$(id).value='');
  notify('🌸 Товар успешно добавлен!');
}
async function sellProduct(){
  const id=Number($('saleProduct').value), quantity=Number($('saleQuantity').value);
  if(!id){notify('Выберите товар!');return;} if(!Number.isInteger(quantity)||quantity<=0){notify('Введите правильное количество!');return;}
  const {error}=await supabaseClient.rpc('floral_sell',{p_product_id:id,p_quantity:quantity});
  if(error){notify('Продажа не выполнена: '+error.message);return;}
  $('saleQuantity').value=''; await loadCloudData(); notify('💐 Продажа успешно оформлена!');
}
async function addPurchase(){
  const id=Number($('purchaseProduct').value), quantity=Number($('purchaseQuantity').value), price=Number($('purchasePrice').value);
  if(!id){notify('Выберите товар!');return;} if(!Number.isInteger(quantity)||quantity<=0||!Number.isFinite(price)||price<0){notify('Проверьте количество и цену закупки!');return;}
  const {error}=await supabaseClient.rpc('floral_purchase',{p_product_id:id,p_quantity:quantity,p_unit_price:price});
  if(error){notify('Закупка не сохранена: '+error.message);return;}
  $('purchaseQuantity').value='';$('purchasePrice').value='';await loadCloudData();notify('📦 Закупка успешно сохранена!');
}
async function addExpense(){
  const name=$('expenseName').value.trim(),amount=Number($('expenseAmount').value);
  if(!name||!Number.isFinite(amount)||amount<=0){notify('Введите название и сумму расхода!');return;}
  const {error}=await supabaseClient.from('expenses').insert({name,amount}); if(error){notify('Расход не сохранён: '+error.message);return;}
  $('expenseName').value='';$('expenseAmount').value='';await loadCloudData();notify('Расход успешно добавлен!');
}
async function removeProduct(id){
  if(!requireAdmin())return;const p=products.find(x=>x.id===id);if(!p)return;
  if(p.quantity>0){notify('Сначала спишите или продайте оставшийся товар!');return;}
  if(!confirm('Удалить товар из каталога?'))return;
  const {error}=await supabaseClient.from('products').delete().eq('id',id);if(error){notify('Не удалось удалить товар: '+error.message);return;}await loadCloudData();
}
function previewWriteoffPhoto(event){
  const file=event.target.files[0];if(!file)return;
  if(!file.type.startsWith('image/')){notify('Выберите фотографию!');event.target.value='';return;}
  if(file.size>10*1024*1024){notify('Фотография должна быть меньше 10 МБ!');event.target.value='';return;}
  const reader=new FileReader();reader.onload=e=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas'),scale=Math.min(1,900/Math.max(img.width,img.height));c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(blob=>{selectedWriteoffPhoto=blob;$('photoPreview').innerHTML='<img alt="Фото испорченного цветка" src="'+c.toDataURL('image/jpeg',.75)+'">';},'image/jpeg',.75);};img.onerror=()=>notify('Не удалось открыть фотографию!');img.src=e.target.result;};reader.readAsDataURL(file);
}
async function addWriteoff(){
  const id=Number($('writeoffProduct').value),quantity=Number($('writeoffQuantity').value),reason=$('writeoffReason').value;
  if(!id){notify('Выберите цветок!');return;}if(!Number.isInteger(quantity)||quantity<=0){notify('Введите правильное количество!');return;}if(!reason){notify('Выберите причину списания!');return;}
  let path=null;
  if(selectedWriteoffPhoto){path=currentUser.id+'/'+Date.now()+'.jpg';const {error:uploadError}=await supabaseClient.storage.from('writeoff-photos').upload(path,selectedWriteoffPhoto,{contentType:'image/jpeg',upsert:false});if(uploadError){notify('Фото не загрузилось: '+uploadError.message);return;}}
  const {error}=await supabaseClient.rpc('floral_writeoff',{p_product_id:id,p_quantity:quantity,p_reason:reason,p_photo_path:path});
  if(error){if(path)await supabaseClient.storage.from('writeoff-photos').remove([path]);notify('Списание не выполнено: '+error.message);return;}
  $('writeoffProduct').value='';$('writeoffQuantity').value='';$('writeoffReason').value='';$('writeoffPhoto').value='';selectedWriteoffPhoto=null;$('photoPreview').innerHTML='<span>🌷 Здесь появится фотография</span>';
  await loadCloudData();notify('🗑 Списание успешно сохранено!');
}
function renderWriteoffs(){const c=$('writeoffsList');if(!writeoffs.length){c.innerHTML='<div class="empty">🌸 Пока нет списаний</div>';return;}c.innerHTML=[...writeoffs].reverse().map(x=>`<div class="writeoff-card">${x.photo?`<a href="${x.photo}" target="_blank" rel="noopener"><img class="writeoff-photo" src="${x.photo}" alt="Фото списания"></a>`:'<div class="writeoff-photo" style="display:flex;align-items:center;justify-content:center;background:#fff0f4">🌷</div>'}<div class="writeoff-info"><h4>${escapeHTML(x.product)}</h4><p>Количество: ${x.quantity} шт.</p><p>Причина: <span class="writeoff-reason">${escapeHTML(x.reason)}</span></p><p>Стоимость потерь: ${money(x.total)}</p><p>${formatDate(x.date)}</p>${currentRole==='admin'?`<button class="delete" onclick="cancelRecord('writeoff',${x.id})">Отменить списание</button>`:''}</div></div>`).join('');}

async function cancelRecord(type,id){
  if(!requireAdmin())return;
  const config={sale:{rpc:'floral_cancel_sale',label:'продажу'},purchase:{rpc:'floral_cancel_purchase',label:'закупку'},writeoff:{rpc:'floral_cancel_writeoff',label:'списание'},expense:{rpc:null,label:'расход'}}[type];
  if(!config)return;
  const item={sale:sales,purchase:purchases,writeoff:writeoffs,expense:expenses}[type].find(x=>Number(x.id)===Number(id));
  if(!item)return;
  const detail=type==='expense'?item.name:item.product;
  if(!confirm(`Отменить ${config.label} «${detail}»? Это изменит остаток товара и финансовые отчёты.`))return;
  let error=null,photoPath=null;
  if(type==='expense'){
    ({error}=await supabaseClient.from('expenses').delete().eq('id',id));
  }else{
    const result=await supabaseClient.rpc(config.rpc,{[type==='sale'?'p_sale_id':type==='purchase'?'p_purchase_id':'p_writeoff_id']:id});
    error=result.error;
    if(type==='writeoff'&&!error)photoPath=result.data;
  }
  if(error){notify('Не удалось отменить запись: '+error.message);return;}
  if(photoPath){const {error:photoError}=await supabaseClient.storage.from('writeoff-photos').remove([photoPath]);if(photoError)console.warn('Фото списания осталось в Storage:',photoError.message);}
  await loadCloudData();notify(`Запись (${config.label}) отменена.`);
}
function getTotals(){const revenue=sales.reduce((s,x)=>s+Number(x.total||0),0),cost=sales.reduce((s,x)=>s+Number(x.quantity||0)*Number(x.cost||0),0),purchaseTotal=purchases.reduce((s,x)=>s+Number(x.total||0),0),expenseTotal=expenses.reduce((s,x)=>s+Number(x.amount||0),0),writeoffCost=writeoffs.reduce((s,x)=>s+Number(x.total||0),0),profit=revenue-cost-expenseTotal-writeoffCost,stock=products.reduce((s,x)=>s+Number(x.quantity||0),0);return{revenue,cost,purchaseTotal,expenseTotal,writeoffCost,profit,stock};}
function createTable(items,type){if(!items.length)return '<div class="empty">🌸 Пока нет записей</div>';let headers='',rows='';if(type==='products'){headers='<th>Цветок</th><th>Остаток</th><th>Закупка</th><th>Продажа</th><th>Действие</th>';rows=items.map(p=>`<tr><td><b>${escapeHTML(p.name)}</b></td><td class="${p.quantity<=5?'stock-low':''}">${p.quantity} шт.</td><td>${money(p.purchase)}</td><td>${money(p.price)}</td><td>${currentRole==='admin'?`<button class="delete" onclick="removeProduct(${p.id})">Удалить</button>`:'—'}</td></tr>`).join('');}
if(type==='sales'||type==='purchases'){headers='<th>Товар</th><th>Количество</th><th>Цена</th><th>Сумма</th><th>Дата</th>'+(currentRole==='admin'?'<th>Действие</th>':'');rows=[...items].reverse().map(x=>`<tr><td><b>${escapeHTML(x.product)}</b></td><td>${x.quantity} шт.</td><td>${money(x.price)}</td><td>${money(x.total)}</td><td>${formatDate(x.date)}</td>${currentRole==='admin'?`<td><button class="delete" onclick="cancelRecord('${type==='sales'?'sale':'purchase'}',${x.id})">Отменить</button></td>`:''}</tr>`).join('');}
if(type==='expenses'){headers='<th>Название</th><th>Сумма</th><th>Дата</th>'+(currentRole==='admin'?'<th>Действие</th>':'');rows=[...items].reverse().map(x=>`<tr><td>${escapeHTML(x.name)}</td><td>${money(x.amount)}</td><td>${formatDate(x.date)}</td>${currentRole==='admin'?`<td><button class="delete" onclick="cancelRecord('expense',${x.id})">Удалить</button></td>`:''}</tr>`).join('');}
return `<div class="table-wrap"><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;}
function render(){if(!$('totalSales'))return;const t=getTotals();$('totalSales').textContent=money(t.revenue);$('profit').textContent=money(t.profit);$('totalPurchases').textContent=money(t.purchaseTotal);$('stockCount').textContent=t.stock;$('productList').innerHTML=createTable(products,'products');$('salesList').innerHTML=createTable(sales,'sales');$('purchasesList').innerHTML=createTable(purchases,'purchases');$('expensesList').innerHTML=createTable(expenses,'expenses');$('recentSales').innerHTML=createTable(sales.slice(-5).reverse(),'sales');renderWriteoffs();const low=products.filter(p=>p.quantity<=5);$('lowStock').innerHTML=low.length?low.map(p=>`<p style="padding:12px 0;border-bottom:1px solid #f2e5ea">🌷 ${escapeHTML(p.name)}<b style="float:right;color:#d16b78">${p.quantity} шт.</b></p>`).join(''):'<div class="empty">Все товары в достаточном количестве 🌿</div>';const opts=products.map(p=>`<option value="${p.id}">${escapeHTML(p.name)} — ${p.quantity} шт.</option>`).join('');for(const id of ['saleProduct','purchaseProduct','writeoffProduct'])$(id).innerHTML='<option value="">Выберите товар</option>'+opts;$('reportSales').textContent=money(t.revenue);$('reportCost').textContent=money(t.cost);$('reportPurchases').textContent=money(t.purchaseTotal);$('reportExpenses').textContent=money(t.expenseTotal);$('reportProfit').textContent=money(t.profit);$('reportWriteoffs').textContent=money(t.writeoffCost);}
function exportReport(){const rows=[['Тип','Название','Количество','Цена','Сумма','Дата','Причина'],...sales.map(x=>['Продажа',x.product,x.quantity,x.price,x.total,x.date,'']),...purchases.map(x=>['Закупка',x.product,x.quantity,x.price,x.total,x.date,'']),...expenses.map(x=>['Расход',x.name,'','',x.amount,x.date,'']),...writeoffs.map(x=>['Списание',x.product,x.quantity,x.cost,x.total,x.date,x.reason])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));a.href=url;a.download='FLORAL-REPORT.csv';a.click();URL.revokeObjectURL(url);}
async function migrateLocalData(){
  if(!requireAdmin())return;if(localStorage.getItem('floral_cloud_migrated')==='yes'){notify('Перенос из этого браузера уже выполнялся.');return;}
  const old={products:readLocal('floral_products'),sales:readLocal('floral_sales'),purchases:readLocal('floral_purchases'),expenses:readLocal('floral_expenses'),writeoffs:readLocal('floral_writeoffs')};
  if(!Object.values(old).some(a=>a.length)){notify('В этом браузере нет старых данных для переноса.');return;}
  if(!confirm('Будут перенесены старые данные из этого браузера. Они останутся здесь без изменений. Продолжить?'))return;
  const map=new Map();
  for(const p of old.products){const {data,error}=await supabaseClient.from('products').insert({name:p.name,quantity:Number(p.quantity||0),purchase:Number(p.purchase||0),price:Number(p.price||0)}).select().single();if(error){notify('Ошибка переноса товара «'+p.name+'»: '+error.message+' Перенос остановлен.');return;}map.set(p.name,data.id);}
  for(const x of old.sales){const {error}=await supabaseClient.from('sales').insert({product_id:map.get(x.product)||null,product:x.product,quantity:x.quantity,price:x.price,cost:x.cost??0,total:x.total,created_at:x.date||new Date().toISOString()});if(error){notify('Ошибка переноса продажи: '+error.message);return;}}
  for(const x of old.purchases){const {error}=await supabaseClient.from('purchases').insert({product_id:map.get(x.product)||null,product:x.product,quantity:x.quantity,price:x.price,total:x.total,created_at:x.date||new Date().toISOString()});if(error){notify('Ошибка переноса закупки: '+error.message);return;}}
  for(const x of old.expenses){const {error}=await supabaseClient.from('expenses').insert({name:x.name,amount:x.amount,created_at:x.date||new Date().toISOString()});if(error){notify('Ошибка переноса расхода: '+error.message);return;}}
  for(const x of old.writeoffs){let path=null;if(x.photo&&x.photo.startsWith('data:')){try{const blob=await (await fetch(x.photo)).blob();path=currentUser.id+'/migration-'+Date.now()+'.jpg';const {error:up}=await supabaseClient.storage.from('writeoff-photos').upload(path,blob,{contentType:blob.type||'image/jpeg'});if(up)path=null;}catch(e){path=null;}}const {error}=await supabaseClient.from('writeoffs').insert({product_id:map.get(x.product)||null,product:x.product,quantity:x.quantity,reason:x.reason,cost:x.cost||0,total:x.total,photo_path:path,created_at:x.date||new Date().toISOString()});if(error){notify('Ошибка переноса списания: '+error.message);return;}}
  localStorage.setItem('floral_cloud_migrated','yes');await loadCloudData();notify('Перенос завершён. Старые данные в браузере сохранены.');
}
function readLocal(key){try{return JSON.parse(localStorage.getItem(key)||'[]')||[];}catch{return[];}}
const currentDateElement=$('currentDate');
if(currentDateElement) currentDateElement.textContent=new Date().toLocaleDateString('ru-RU',{day:'2-digit',month:'long',year:'numeric'});
// The HTML uses inline onclick/onchange handlers; expose each handler explicitly.
Object.assign(window,{login,logout,showPage,addProduct,sellProduct,addPurchase,addExpense,removeProduct,cancelRecord,previewWriteoffPhoto,addWriteoff,migrateLocalData,exportReport});
initializeApp();
