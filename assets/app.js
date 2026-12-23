const ONLINE=new Set(["MERCADOLIBRE"]);
const LS="relato-insumos-v1";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"});
const mx=n=>n==null||!isFinite(n)?"sin precio":fmt.format(n);
const nf=n=>n==null?"":(Math.round(n*100)/100).toLocaleString("es-MX");
const red=n=>Math.round(n*100)/100;
const provNombre=p=>p==="LOCAL"?"Local / sin proveedor":(p||"Sin proveedor");

/* lo capturado en este dispositivo: {id:{comprar}} (el borrador del ticket) */
let local={};try{local=JSON.parse(localStorage.getItem(LS))||{}}catch(e){local={}}
function guardar(){try{localStorage.setItem(LS,JSON.stringify(local))}catch(e){}}
const val=(id,k)=>(local[id]||{})[k]??null;
function poner(id,k,v){const o=local[id]||{};if(v==null||v===0&&k==="comprar")delete o[k];else o[k]=v;if(Object.keys(o).length)local[id]=o;else delete local[id];guardar();render()}
const cap=s=>s?String(s).charAt(0).toUpperCase()+String(s).slice(1):"";
// "2026-12-23 9:10 a.m." → "23 dic · 9:10 a.m." (o "hoy · 9:10 a.m.")
function cuandoCorto(s){
  const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})\s*(.*)$/);if(!m)return s;
  const d=new Date(+m[1],+m[2]-1,+m[3]),hoy=new Date();
  const dia=d.toDateString()===hoy.toDateString()?"hoy":d.toLocaleDateString("es-MX",{day:"numeric",month:"short"}).replace(".","");
  return m[4]?`${dia} · ${m[4]}`:dia;
}

const S={insumos:[],menu:null,excelUrl:null,cargado:false,q:"",prov:"",filtro:"todos",armado:false};

/* ---------- existencias compartidas: pestañas "Existencias" y "Entradas y salidas" de la hoja ---------- */
const EX={mapa:{},cargadas:false,error:null,pend:{}};
const exVal=id=>EX.mapa[id]?EX.mapa[id].valor:null;
const msgExist=m=>m==="Acción desconocida."?"Para guardar existencias, pega la versión nueva del Apps Script en tu hoja y publica una nueva versión.":m;
const insumo=id=>S.insumos.find(x=>x.id===id);
const itemDe=(id,extra)=>{const d=insumo(id)||{};return {id,nombre:d.nombre||id,presentacion:d.presentacion||"",...extra}};
function aplicarExist(lista){
  const m={};for(const x of lista||[])m[x.id]=x;
  // lo que aún no se envía se suma encima de lo que dice la hoja
  for(const id in EX.pend){const c=EX.pend[id].cambio;if(c){const b=m[id]||{id,valor:0};m[id]={...b,valor:Math.max(0,red(b.valor+c)),cuando:"guardando…",por:""}}}
  EX.mapa=m;
}
async function cargarExistencias(){
  try{
    const r=await fetch("/api/existencias",{cache:"no-store"});
    if(r.status===401){pedirLogin();return}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"El servidor no respondió.");
    aplicarExist(d.existencias);EX.cargadas=true;EX.error=null;migrarLocales();
  }catch(e){EX.error=msgExist(e.message)}
  render();
}
async function enviarExist(items){
  try{
    const r=await fetch("/api/existencias",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items})});
    if(r.status===401){pedirLogin("Tu sesión terminó. Entra de nuevo.");return false}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"No se guardó la existencia.");
    aplicarExist(d.existencias);render();return true;
  }catch(e){aviso(msgExist(e.message));cargarExistencias();return false}
}
function enviarPendiente(id){const p=EX.pend[id];if(!p)return;clearTimeout(p.t);delete EX.pend[id];if(p.cambio)enviarExist([itemDe(id,{cambio:p.cambio,motivo:p.cambio>0?"entrada":"salida"})])}
// + y − se juntan: varios toques seguidos se guardan como un solo movimiento
function sumarExist(id,delta){
  const actual=exVal(id)||0;if(actual+delta<0)return;
  const p=EX.pend[id]||(EX.pend[id]={cambio:0,t:0});
  p.cambio=red(p.cambio+delta);
  EX.mapa[id]={...(EX.mapa[id]||{id}),valor:red(actual+delta),cuando:"guardando…",por:""};
  render();
  clearTimeout(p.t);p.t=setTimeout(()=>enviarPendiente(id),900);
}
function fijarExist(id,valor){
  const p=EX.pend[id];if(p){clearTimeout(p.t);delete EX.pend[id]}
  EX.mapa[id]={...(EX.mapa[id]||{id}),valor,cuando:"guardando…",por:""};render();
  enviarExist([itemDe(id,{valor,motivo:"ajuste"})]);
}
// Si al salir quedan toques sin guardar, se mandan de inmediato.
function vaciarPendientes(){
  const items=Object.keys(EX.pend).map(id=>{const p=EX.pend[id];clearTimeout(p.t);return p.cambio?itemDe(id,{cambio:p.cambio,motivo:p.cambio>0?"entrada":"salida"}):null}).filter(Boolean);
  EX.pend={};
  if(items.length)fetch("/api/existencias",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({items})}).catch(()=>{});
}
window.addEventListener("pagehide",vaciarPendientes);
document.addEventListener("visibilitychange",()=>{if(document.hidden)vaciarPendientes()});
// Lo que se había capturado en este navegador se sube una vez como existencia inicial.
function migrarLocales(){
  const MARCA="relato-existencias-migradas";
  try{if(localStorage.getItem(MARCA))return}catch(e){return}
  const items=[];
  for(const id in local){const v=local[id].existencia;if(v!=null&&!EX.mapa[id]&&insumo(id))items.push(itemDe(id,{valor:v,motivo:"inicial"}))}
  const fin=()=>{try{localStorage.setItem(MARCA,"1")}catch(e){}for(const id in local){delete local[id].existencia;if(!Object.keys(local[id]).length)delete local[id]}guardar()};
  if(!items.length){fin();return}
  enviarExist(items).then(ok=>{if(ok){fin();aviso(`${items.length} existencias de este dispositivo se guardaron en tu hoja.`)}});
}

/* ---------- pestañas: #finanzas · #inventario ---------- */
const VISTAS=["finanzas","inventario"];
function mostrarVista(){
  const v=VISTAS.includes(location.hash.slice(1))?location.hash.slice(1):"finanzas";
  document.body.dataset.vista=v;
  document.querySelectorAll(".pestana").forEach(a=>a.setAttribute("aria-current",a.dataset.vista===v?"page":"false"));
  if(v==="finanzas"&&window.Finanzas&&document.body.dataset.sesion==="si")Finanzas.mostrar();
}
window.addEventListener("hashchange",mostrarVista);

function armarTicket(){
  const por={};
  for(const d of S.insumos){const q=val(d.id,"comprar");if(!(q>0))continue;const p=d.proveedor||"LOCAL";
    (por[p]=por[p]||[]).push({id:d.id,nombre:d.nombre,q,pres:d.presentacion,t:d.precio==null?null:q*d.precio})}
  const provs=Object.keys(por).sort((a,b)=>a.localeCompare(b,"es"));
  provs.forEach(p=>por[p].sort((a,b)=>a.nombre.localeCompare(b.nombre,"es")));
  const sum=ps=>ps.reduce((t,p)=>t+por[p].reduce((x,i)=>x+(i.t||0),0),0);
  const cashP=provs.filter(p=>!ONLINE.has(p)),onP=provs.filter(p=>ONLINE.has(p));
  const cash=sum(cashP),online=sum(onP);
  return {por,cashP,onP,cash,online,colchon:Math.round(cash*10)/100,llevar:cash?Math.ceil((cash*1.1)/50)*50:0,
    lineas:provs.reduce((n,p)=>n+por[p].length,0),sinPrecio:provs.reduce((n,p)=>n+por[p].filter(i=>i.t==null).length,0),total:cash+online};
}

/* ---------- Excel ---------- */
function estadoSync(s,html){$("#sync").dataset.s=s;$("#synctxt").innerHTML=html}
async function cargar(manual){
  if(document.body.dataset.sesion!=="si")return;
  estadoSync("leyendo","Leyendo el Excel de costeo…");
  try{
    const r=await fetch("/api/insumos",{cache:"no-store"});
    if(r.status===401){pedirLogin();return}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"El servidor no respondió.");
    S.insumos=d.insumos||[];S.menu=d.menu||null;S.excelUrl=d.excelUrl;S.cargado=true;
    const h=new Date(d.leido||Date.now()).toLocaleTimeString("es-MX",{hour:"numeric",minute:"2-digit"});
    estadoSync("ok",`${S.insumos.length} insumos y ${(S.menu&&S.menu.productos||[]).length} productos del Excel · leído a las ${h}`);
    if(window.Finanzas)Finanzas.menuListo();
    if(S.excelUrl){const a=$("#lnkexcel");a.href=S.excelUrl;a.hidden=false}
    render();
    cargarExistencias();
  }catch(e){
    S.cargado=true;
    estadoSync("error",(S.insumos.length?"Se muestra la última lectura. ":"")+esc(e.message||"No se pudo leer el Excel."));
    render();
  }
}

/* ---------- render ---------- */
function render(){
  const tk=armarTicket();
  $("#t-ins").textContent=S.insumos.length||"—";
  $("#t-com").textContent=tk.lineas;
  $("#t-com-s").textContent=tk.sinPrecio?`${tk.sinPrecio} sin precio en el Excel`:"insumos por comprar";
  $("#t-tot").textContent=fmt.format(tk.total);
  $("#t-tot-s").textContent=`efectivo ${fmt.format(tk.cash)} · en línea ${fmt.format(tk.online)}`;
  $("#t-cash").textContent=fmt.format(tk.llevar);
  const conExist=S.insumos.filter(d=>exVal(d.id)!=null).length;
  $("#t-ins-s").textContent=EX.cargadas?`${conExist} con existencia contada`:"en el Excel";
  $("#ex-err").textContent=EX.error||"";
  const cuenta={todos:S.insumos.length,ticket:tk.lineas,sincontar:EX.cargadas?S.insumos.length-conExist:0,agotados:S.insumos.filter(d=>exVal(d.id)===0).length,sinprecio:S.insumos.filter(d=>d.precio==null).length};
  const CH=[["todos","Todos"],["ticket","En el ticket"],["agotados","En cero"],["sincontar","Sin contar"],["sinprecio","Sin precio"]];
  $("#chips").innerHTML=CH.filter(([k])=>k==="todos"||cuenta[k]||S.filtro===k).map(([k,l])=>`<button class="chip" type="button" data-f="${k}" aria-pressed="${S.filtro===k}">${l}<span class="n">${cuenta[k]}</span></button>`).join("");
  const provs=[...new Set(S.insumos.map(d=>d.proveedor).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"));
  const sel=$("#fprov"),cur=sel.value;
  sel.innerHTML='<option value="">Todos los proveedores</option>'+provs.map(p=>`<option value="${esc(p)}">${esc(provNombre(p))}</option>`).join("");
  sel.value=provs.includes(cur)?cur:"";
  renderLista();renderTicket(tk);
}
const clave=s=>String(s).normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
function renderLista(){
  const ul=$("#lista");
  if(!S.insumos.length){ul.innerHTML=`<li class="vacio">${S.cargado?"El Excel no trajo insumos. Revisa la hoja Insumos y toca “Actualizar desde Excel”.":"Leyendo el Excel de costeo…"}</li>`;return}
  const q=clave(S.q.trim());
  let items=S.insumos.slice();
  if(q)items=items.filter(d=>clave(d.nombre).includes(q)||clave(d.proveedor||"").includes(q));
  if(S.prov)items=items.filter(d=>d.proveedor===S.prov);
  if(S.filtro==="ticket")items=items.filter(d=>val(d.id,"comprar")>0);
  if(S.filtro==="sinprecio")items=items.filter(d=>d.precio==null);
  if(S.filtro==="agotados")items=items.filter(d=>exVal(d.id)===0);
  if(S.filtro==="sincontar")items=items.filter(d=>exVal(d.id)==null);
  items.sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
  if(!items.length){ul.innerHTML='<li class="vacio">Ningún insumo coincide con la búsqueda.</li>';return}
  // conserva lo que se está escribiendo si llega una actualización a media captura
  const act=document.activeElement,escribiendo=act&&act.matches&&act.matches("#lista input[data-k]")?{id:act.id,v:act.value,s:act.selectionStart}:null;
  const sinHoja=!EX.cargadas?" disabled":"";
  ul.innerHTML=items.map(d=>{
    const id=d.id,c=val(id,"comprar"),ex=exVal(id),e=EX.mapa[id];
    const cont=d.cantidad?` (${nf(d.cantidad)} ${esc(d.unidad)})`:"";
    const unit=d.precio!=null&&d.cantidad?` · $${(d.precio/d.cantidad).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:4})}/${esc(d.unidad)}`:"";
    const step=(k,v,et,dis)=>`<div class="fld"><span>${et}</span><span class="step"><button type="button" data-a="paso" data-k="${k}" data-d="-1" data-id="${id}" aria-label="${et}: uno menos"${dis}>−</button><input id="${k}-${id}" data-k="${k}" data-id="${id}" inputmode="decimal" value="${v==null?"":nf(v)}" placeholder="${k==="comprar"?"0":"—"}" aria-label="${et} de ${esc(d.nombre)}"${dis}><button type="button" data-a="paso" data-k="${k}" data-d="1" data-id="${id}" aria-label="${et}: uno más"${dis}>+</button></span></div>`;
    const ultima=e&&e.cuando?`<div class="det ultima">Existencia: ${e.cuando==="guardando…"?"guardando…":`${esc(cuandoCorto(e.cuando))}${e.por?" · "+esc(cap(e.por)):""}`}</div>`:"";
    return `<li class="ins"><div style="min-width:0"><div class="nm">${c>0?'<span class="pill rojo">En el ticket</span>':""}${ex===0?'<span class="pill ambar">En cero</span>':""}${esc(d.nombre)}${d.precio==null?'<span class="tag">Sin precio</span>':""}</div>
      <div class="det">${esc(d.presentacion||"Sin presentación")}${cont} · <span class="money">${mx(d.precio)}</span> · ${esc(provNombre(d.proveedor))}${unit}</div>${ultima}</div>
      <div class="ctl">${step("existencia",ex,"En existencia",sinHoja)}${step("comprar",c,"Comprar","")}</div></li>`}).join("");
  if(escribiendo){const i=document.getElementById(escribiendo.id);if(i){i.value=escribiendo.v;i.focus();try{i.setSelectionRange(escribiendo.s,escribiendo.s)}catch(_){}}}
}
function renderTicket(tk){
  $("#tk-fecha").textContent=new Date().toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"});
  const el=$("#tk");
  if(!tk.lineas){el.innerHTML='<p class="mano">Hoy no falta nada en la alacena.</p><p class="fine">Usa “Comprar” en cada insumo para agregarlo al ticket.</p>';return}
  const bloque=p=>`<div class="prov"><div class="ph"><h4>${esc(provNombre(p))}</h4><span class="money">${fmt.format(tk.por[p].reduce((x,i)=>x+(i.t||0),0))}</span></div>
    ${tk.por[p].map(i=>`<div class="row"><span class="q"><button type="button" data-a="tq" data-d="-1" data-id="${i.id}" aria-label="Uno menos de ${esc(i.nombre)}">−</button><span>${nf(i.q)}</span><button type="button" data-a="tq" data-d="1" data-id="${i.id}" aria-label="Uno más de ${esc(i.nombre)}">+</button></span><span class="who">${esc(i.nombre)} <small>${esc(i.pres)}</small></span><span class="money">${i.t==null?"sin precio":fmt.format(i.t)}</span></div>`).join("")}
    <div class="acts"><button class="lnk" type="button" data-a="comprado" data-p="${esc(p)}">Ya lo compré: sumar a existencia</button></div></div>`;
  let h="";
  if(tk.cashP.length)h+=`<div class="grp"><h3>En tienda · efectivo</h3>${tk.cashP.map(bloque).join("")}<div class="cash"><div class="l"><span>Subtotal</span><span class="money">${fmt.format(tk.cash)}</span></div><div class="l"><span>Colchón 10% por cambios de precio</span><span class="money">${fmt.format(tk.colchon)}</span></div><div class="l big"><span>Lleva en efectivo</span><span class="money">${fmt.format(tk.llevar)}</span></div></div></div>`;
  if(tk.onP.length)h+=`<div class="grp online"><h3>Mercado Libre · pago en línea</h3>${tk.onP.map(bloque).join("")}<div class="l2"><span>Total en línea</span><span class="money">${fmt.format(tk.online)}</span></div><p class="fine">Pídelo hoy: tarda días en llegar.</p></div>`;
  if(tk.sinPrecio)h+=`<p class="fine">${tk.sinPrecio} insumo(s) sin precio en el Excel: no suman al total.</p>`;
  el.innerHTML=h;
}

/* ---------- interacciones ---------- */
let avisoT;function aviso(t){const a=$("#aviso");a.textContent=t;a.hidden=false;clearTimeout(avisoT);avisoT=setTimeout(()=>a.hidden=true,3500)}
$("#lista").addEventListener("click",e=>{
  const b=e.target.closest('button[data-a="paso"]');if(!b)return;
  const id=b.dataset.id,k=b.dataset.k,d=+b.dataset.d;
  if(k==="existencia")sumarExist(id,d);
  else{const v=val(id,k);poner(id,k,v==null?(d>0?1:0):Math.max(0,red(v+d)))}
  const i=document.getElementById(k+"-"+id);if(i)i.closest(".step").querySelector(`[data-d="${d}"]`).focus();
});
$("#lista").addEventListener("change",e=>{
  const i=e.target.closest("input[data-k]");if(!i)return;
  const id=i.dataset.id,k=i.dataset.k,actual=k==="existencia"?exVal(id):val(id,k);
  const raw=i.value.trim().replace(",",".");const v=raw===""?null:parseFloat(raw);
  if(raw!==""&&!(v>=0)){i.value=nf(actual);aviso("Escribe un número de 0 en adelante.");return}
  if(k==="existencia"){if(v==null||red(v)===actual){i.value=nf(actual);return}fijarExist(id,red(v));aviso(`Conteo de ${(insumo(id)||{}).nombre||"insumo"}: ${nf(red(v))}.`);return}
  poner(id,k,v==null?null:red(v));
});
$("#lista").addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("input[data-k]"))e.target.blur()});
$("#tk").addEventListener("click",e=>{
  const b=e.target.closest("button[data-a]");if(!b)return;
  if(b.dataset.a==="tq"){const id=b.dataset.id;poner(id,"comprar",Math.max(0,red((val(id,"comprar")||0)+(+b.dataset.d))))}
  if(b.dataset.a==="comprado"){
    if(!EX.cargadas){aviso(EX.error||"Las existencias aún no cargan de tu hoja.");return}
    const p=b.dataset.p,lineas=armarTicket().por[p]||[];
    lineas.forEach(i=>{const o=local[i.id]||{};delete o.comprar;if(Object.keys(o).length)local[i.id]=o;else delete local[i.id];
      EX.mapa[i.id]={...(EX.mapa[i.id]||{id:i.id}),valor:red((exVal(i.id)||0)+i.q),cuando:"guardando…",por:""}});
    guardar();render();
    enviarExist(lineas.map(i=>itemDe(i.id,{cambio:i.q,motivo:"compra"}))).then(ok=>{if(ok)aviso(`Compra de ${provNombre(p)} sumada a existencias.`)});
  }
});
$("#chips").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(!b)return;S.filtro=b.dataset.f;render()});
$("#q").addEventListener("input",e=>{S.q=e.target.value;renderLista()});
$("#fprov").addEventListener("change",e=>{S.prov=e.target.value;renderLista()});
$("#btnsync").addEventListener("click",()=>cargar(true));
const bv=$("#btnvaciar");
bv.addEventListener("click",()=>{
  if(!armarTicket().lineas)return;
  if(!S.armado){S.armado=true;bv.textContent="Toca otra vez para vaciar";setTimeout(()=>{S.armado=false;bv.textContent="Vaciar ticket"},2600);return}
  S.armado=false;bv.textContent="Vaciar ticket";
  for(const id in local){delete local[id].comprar;if(!Object.keys(local[id]).length)delete local[id]}guardar();render();aviso("Ticket vacío.");
});

/* ---------- ticket por correo ---------- */
function textoTicket(tk){
  const f=new Date().toLocaleDateString("es-MX");
  if(!tk.lineas)return `Compras Relato café ${f}\nSin faltantes`;
  const tx=ps=>ps.map(p=>provNombre(p)+"\n"+tk.por[p].map(i=>`  ${nf(i.q)} × ${i.nombre} (${i.pres}) ${i.t==null?"sin precio":fmt.format(i.t)}`).join("\n")).join("\n");
  return `Compras Relato café ${f}\n`+(tk.cashP.length?tx(tk.cashP)+`\nSubtotal efectivo: ${fmt.format(tk.cash)}\nLlevar (con 10%): ${fmt.format(tk.llevar)}`:"")+(tk.onP.length?`\n\nEN LÍNEA (Mercado Libre)\n`+tx(tk.onP)+`\nTotal en línea: ${fmt.format(tk.online)}`:"");
}
function mailEstado(t,c){const m=$("#mailst");m.textContent=t;m.className="estado "+(c||"")}
let enviando=false;
$("#btnmail").addEventListener("click",async()=>{
  if(enviando)return;
  const tk=armarTicket();if(!tk.lineas){mailEstado("El ticket está vacío: usa “Comprar” en algún insumo.","err");return}
  const items=Object.entries(local).filter(([,o])=>o.comprar>0).map(([id,o])=>({id,comprar:o.comprar,existencia:exVal(id)}));
  enviando=true;const btn=$("#btnmail");btn.disabled=true;btn.textContent="Enviando…";mailEstado("");
  try{
    const r=await fetch("/api/ticket",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items})});
    if(r.status===401){pedirLogin("Tu sesión terminó. Entra de nuevo y vuelve a enviar el ticket.");return}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"El servidor no respondió.");
    mailEstado(`Ticket enviado a tu correo a las ${new Date().toLocaleTimeString("es-MX",{hour:"numeric",minute:"2-digit"})}: ${d.lineas} insumos, ${fmt.format(d.total)}.`,"ok");
  }catch(e){mailEstado((e.message||"No se pudo enviar.")+" Usa Copiar mientras tanto.","err")}
  finally{enviando=false;btn.disabled=false;btn.textContent="Enviar ticket a mi correo"}
});
$("#btncopy").addEventListener("click",()=>{
  const t=textoTicket(armarTicket());const fb=()=>{const f=$("#fallback");f.value=t;f.hidden=false;f.select()};
  try{navigator.clipboard.writeText(t).then(()=>mailEstado("Ticket copiado.","ok"),fb)}catch(e){fb()}
});

/* ---------- sesión ---------- */
function entrarApp(usuario){
  document.body.dataset.sesion="si";
  $("#quien").textContent=usuario?usuario.charAt(0).toUpperCase()+usuario.slice(1):"";
  render();cargar(false);mostrarVista();
}
function pedirLogin(msg){
  document.body.dataset.sesion="no";
  $("#l-err").textContent=msg||"";
  setTimeout(()=>{const u=$("#l-usuario");(u.value?$("#l-clave"):u).focus()},0);
}
$("#flogin").addEventListener("submit",async e=>{
  e.preventDefault();
  const usuario=$("#l-usuario").value.trim(),contrasena=$("#l-clave").value;
  if(!usuario||!contrasena){$("#l-err").textContent="Escribe tu usuario y tu contraseña.";return}
  const b=$("#l-ok");b.disabled=true;b.textContent="Entrando…";$("#l-err").textContent="";
  try{
    const r=await fetch("/api/sesion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({usuario,contrasena})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"No se pudo entrar.");
    $("#l-clave").value="";entrarApp(d.usuario);
  }catch(err){$("#l-err").textContent=err.message;$("#l-clave").select()}
  finally{b.disabled=false;b.textContent="Entrar"}
});
$("#btnsalir").addEventListener("click",async()=>{
  try{await fetch("/api/sesion",{method:"DELETE"})}catch(e){}
  S.insumos=[];S.menu=null;S.cargado=false;if(window.Finanzas)Finanzas.limpiar();pedirLogin();
});
mostrarVista();
(async()=>{
  try{const r=await fetch("/api/sesion",{cache:"no-store"});const d=await r.json().catch(()=>({}));
    if(r.ok)entrarApp(d.usuario);else pedirLogin(r.status===401?"":(d.error||""))}
  catch(e){pedirLogin("No hay conexión con el servidor.")}
})();
setInterval(()=>{if(!document.hidden)cargar(false)},5*60*1000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.cargado)cargar(false)});
