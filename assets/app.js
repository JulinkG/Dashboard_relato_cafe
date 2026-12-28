const ONLINE=new Set(["MERCADOLIBRE"]);
const LS="relato-insumos-v1";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"});
const mx=n=>n==null||!isFinite(n)?"sin precio":fmt.format(n);
const nf=n=>n==null?"":(Math.round(n*100)/100).toLocaleString("es-MX");
const red=n=>Math.round(n*100)/100;
const ni=n=>n==null?"":String(red(n)); // para las casillas: sin separador de miles
// "1,5" y "1.5" → 1.5 · "1,000" → 1000 · vacío → null · otra cosa → NaN
function leerNum(t){
  t=String(t).trim();if(!t)return null;
  t=/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)?t.replace(/,/g,""):t.replace(",",".");
  return /^(\d+\.?\d*|\.\d+)$/.test(t)&&+t<=100000?red(+t):NaN;
}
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

/* ---------- existencias compartidas: pestañas "Existencias" y "Entradas y salidas" de la hoja ----------
   EX.mapa es solo lo que la hoja confirmó. Lo capturado sin guardar vive en inventario.js. */
const EX={mapa:{},cargadas:false,error:null,rev:0};
const exVal=id=>EX.mapa[id]?EX.mapa[id].valor:null;
const msgExist=m=>m==="Acción desconocida."?"Tu hoja de Google todavía no puede guardar inventario: falta pegar la versión nueva del Apps Script y publicarla (Implementar → Administrar implementaciones → editar → Nueva versión).":m;
const insumo=id=>S.insumos.find(x=>x.id===id);
const itemDe=(id,extra)=>{const d=insumo(id)||{};return {id,nombre:d.nombre||id,presentacion:d.presentacion||"",...extra}};
function aplicarExist(lista){const m={};for(const x of lista||[])m[x.id]=x;EX.mapa=m;EX.cargadas=true;EX.error=null}
async function cargarExistencias(){
  const rev=EX.rev;
  try{
    const r=await fetch("/api/existencias",{cache:"no-store"});
    if(r.status===401){pedirLogin();return}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"El servidor no respondió.");
    if(rev!==EX.rev)return; // hubo un guardado mientras tanto: esta lectura ya es vieja
    aplicarExist(d.existencias);
  }catch(e){if(rev!==EX.rev)return;EX.error=msgExist(e.message)}
  render();
}
// Los guardados van en fila, uno a la vez. Devuelve true solo si la hoja confirmó; si no, deja el motivo en EX.error.
let filaExist=Promise.resolve();
function enviarExist(items){const p=filaExist.then(()=>mandarExist(items));filaExist=p;return p}
async function mandarExist(items){
  EX.rev++;
  try{
    const r=await fetch("/api/existencias",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items})});
    if(r.status===401){pedirLogin("Tu sesión terminó. Entra de nuevo; tu conteo sigue en este dispositivo.");return false}
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||"No se guardó la existencia.");
    aplicarExist(d.existencias);return true;
  }catch(e){EX.error=msgExist(e.message);return false}
  finally{EX.rev++}
}

/* ---------- pestañas: #finanzas · #inventario · #compras ---------- */
const VISTAS=["finanzas","inventario","compras"];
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
  $("#t-ins-s").textContent="en el Excel";
  const cuenta={todos:S.insumos.length,ticket:tk.lineas,agotados:S.insumos.filter(d=>exVal(d.id)===0).length,sinprecio:S.insumos.filter(d=>d.precio==null).length};
  const CH=[["todos","Todos"],["ticket","En el ticket"],["agotados","En cero"],["sinprecio","Sin precio"]];
  $("#chips").innerHTML=CH.filter(([k])=>k==="todos"||cuenta[k]||S.filtro===k).map(([k,l])=>`<button class="chip" type="button" data-f="${k}" aria-pressed="${S.filtro===k}">${l}<span class="n">${cuenta[k]}</span></button>`).join("");
  const provs=[...new Set(S.insumos.map(d=>d.proveedor).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"));
  const sel=$("#fprov"),cur=sel.value;
  sel.innerHTML='<option value="">Todos los proveedores</option>'+provs.map(p=>`<option value="${esc(p)}">${esc(provNombre(p))}</option>`).join("");
  sel.value=provs.includes(cur)?cur:"";
  renderLista();renderTicket(tk);
  if(window.Inventario)Inventario.pintar();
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
  items.sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
  if(!items.length){ul.innerHTML='<li class="vacio">Ningún insumo coincide con la búsqueda.</li>';return}
  // con una casilla en uso no se redibuja la lista: se perdería lo que se está escribiendo
  if(document.activeElement&&document.activeElement.matches("#lista input"))return;
  ul.innerHTML=items.map(d=>{
    const id=d.id,c=val(id,"comprar"),ex=exVal(id);
    const cont=d.cantidad?` (${nf(d.cantidad)} ${esc(d.unidad)})`:"";
    const unit=d.precio!=null&&d.cantidad?` · $${(d.precio/d.cantidad).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:4})}/${esc(d.unidad)}`:"";
    return `<li class="ins"><div style="min-width:0"><div class="nm"><span class="pill rojo" id="pt-${id}"${c>0?"":" hidden"}>En el ticket</span>${ex===0?'<span class="pill ambar">En cero</span>':""}${esc(d.nombre)}${d.precio==null?'<span class="tag">Sin precio</span>':""}</div>
      <div class="det">${esc(d.presentacion||"Sin presentación")}${cont} · <span class="money">${mx(d.precio)}</span> · ${esc(provNombre(d.proveedor))}${unit}</div></div>
      <div class="ctl"><span class="det">${ex==null?"Sin contar":`Tienes <b>${nf(ex)}</b>`}</span><div class="fld"><span>Comprar</span><span class="step"><button type="button" data-a="paso" data-d="-1" data-id="${id}" aria-label="Comprar: uno menos">−</button><input id="comprar-${id}" data-id="${id}" inputmode="decimal" value="${ni(c)}" placeholder="0" aria-label="Comprar de ${esc(d.nombre)}"><button type="button" data-a="paso" data-d="1" data-id="${id}" aria-label="Comprar: uno más">+</button></span></div></div></li>`}).join("");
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
  const id=b.dataset.id,d=+b.dataset.d;
  poner(id,"comprar",Math.max(0,red((val(id,"comprar")||0)+d)));
  const i=document.getElementById("comprar-"+id);if(i)i.closest(".step").querySelector(`[data-d="${d}"]`).focus();
});
// se guarda en cada tecla; al salir de la casilla solo se acomoda el número
$("#lista").addEventListener("input",e=>{
  const id=e.target.dataset.id,v=leerNum(e.target.value);if(Number.isNaN(v))return;
  poner(id,"comprar",v);document.getElementById("pt-"+id).hidden=!(v>0);
});
$("#lista").addEventListener("change",e=>{
  if(Number.isNaN(leerNum(e.target.value)))aviso("Escribe un número de 0 en adelante.");
  e.target.value=ni(val(e.target.dataset.id,"comprar"));
});
$("#lista").addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("input"))e.target.blur()});
$("#tk").addEventListener("click",e=>{
  const b=e.target.closest("button[data-a]");if(!b)return;
  if(b.dataset.a==="tq"){const id=b.dataset.id;poner(id,"comprar",Math.max(0,red((val(id,"comprar")||0)+(+b.dataset.d))))}
  if(b.dataset.a==="comprado"){
    if(!EX.cargadas){aviso(EX.error||"El inventario aún no carga de tu hoja.");return}
    if(S.sumando)return;
    const p=b.dataset.p,lineas=armarTicket().por[p]||[];
    S.sumando=true;b.disabled=true;b.textContent="Sumando…";
    enviarExist(lineas.map(i=>itemDe(i.id,{cambio:i.q,motivo:"compra"}))).then(ok=>{
      S.sumando=false;
      // sale del ticket solo cuando la hoja confirmó
      if(ok)lineas.forEach(i=>{poner(i.id,"comprar",Math.max(0,red((val(i.id,"comprar")||0)-i.q)));if(window.Inventario)Inventario.sumarCompra(i.id,i.q)});
      render();
      if(ok)aviso(`Compra de ${provNombre(p)} sumada a tu inventario.`);
      else{aviso("No se confirmó la compra. Revisa Inventario antes de sumarla otra vez.");cargarExistencias()}
    });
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
