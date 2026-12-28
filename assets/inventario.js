/* Inventario: conteo de cuánto hay de cada insumo.
   Lo escrito se guarda en cada tecla como borrador en este dispositivo y solo se borra
   cuando la hoja de Google confirma ese mismo número.
   Usa los ayudantes globales de app.js: $, esc, nf, ni, red, leerNum, aviso, S, EX, exVal, itemDe, enviarExist. */
window.Inventario=(()=>{
const LSB="relato-conteo-v1",LOTE=40;
let conteo={};try{conteo=JSON.parse(localStorage.getItem(LSB))||{}}catch(e){conteo={}}
let modo="panel",orden="mas",aq="",sel=null,vista=null,filtro="todos",q="",guardando=false,dibujado="";

function persistir(){try{localStorage.setItem(LSB,JSON.stringify(conteo))}catch(e){}}
// existencias que versiones anteriores dejaron solo en este navegador: pasan como conteo por guardar
for(const id in local){const v=local[id].existencia;if(v==null)continue;if(conteo[id]==null)conteo[id]=v;delete local[id].existencia;if(!Object.keys(local[id]).length)delete local[id]}
persistir();guardar();

const pendiente=id=>conteo[id]!=null&&conteo[id]!==exVal(id);
const actual=id=>conteo[id]??exVal(id);
const pendientes=()=>S.insumos.filter(d=>pendiente(d.id));
function anotar(id,v){if(v==null||v===exVal(id))delete conteo[id];else conteo[id]=v;persistir()}

const FILTROS={todos:["Todos",()=>true],porguardar:["Por guardar",d=>pendiente(d.id)],cero:["En cero",d=>actual(d.id)===0],sincontar:["Sin contar",d=>actual(d.id)==null]};

function resumen(){
  // lo confirmado por la hoja más lo capturado aquí; lo que falta por guardar se avisa en el mosaico
  const cont=S.insumos.filter(d=>actual(d.id)!=null),porG=pendientes().length;
  $("#i-uni").textContent=cont.length?nf(cont.reduce((t,d)=>t+actual(d.id),0)):"—";
  $("#i-uni-s").textContent=porG?`incluye ${porG} ${porG===1?"insumo":"insumos"} sin guardar`:"en existencia";
  $("#i-cont").textContent=EX.cargadas||cont.length?cont.length:"—";
  $("#i-cont-s").textContent=`de ${S.insumos.length} insumos`;
  $("#i-cero").textContent=EX.cargadas||cont.length?cont.filter(d=>actual(d.id)===0).length:"—";
  // "2026-12-23 9:10 a.m." → minutos, para encontrar el más reciente
  const orden=c=>{const m=String(c).match(/^(\S+) (\d+):(\d+)\s*([ap])?/i);return m?m[1]+String((m[4]?m[2]%12+(/p/i.test(m[4])?12:0):+m[2])*60+ +m[3]).padStart(5,"0"):""};
  const ult=Object.values(EX.mapa).reduce((a,b)=>orden(b.cuando)>orden(a?a.cuando:"")?b:a,null);
  $("#i-ult").textContent=ult?cuandoCorto(ult.cuando):"—";
  $("#i-ult-s").textContent=ult&&ult.por?`por ${cap(ult.por)}`:"en tu hoja de Google";
  $("#i-err").textContent=EX.error?`${EX.error}${pendientes().length?" Tu conteo sigue en este dispositivo.":""}`:"";
  $("#i-chips").innerHTML=Object.entries(FILTROS).map(([k,[l,f]])=>[k,l,S.insumos.filter(f).length]).filter(([k,,n])=>k==="todos"||n||k===filtro)
    .map(([k,l,n])=>`<button class="chip" type="button" data-f="${k}" aria-pressed="${filtro===k}">${l}<span class="n">${n}</span></button>`).join("");
  const n=pendientes().length;
  $("#i-barra").hidden=!n&&!guardando;
  $("#i-pend").textContent=guardando?"Guardando en tu hoja…":`${n} sin guardar`;
  const b=$("#i-guardar");b.disabled=guardando;b.textContent=guardando?"Guardando…":"Guardar inventario";
}
/* ---------- alacena: un frasco por insumo ---------- */
const ficha=document.createElement("div");ficha.className="ficha";
ficha.innerHTML=`<div><h3></h3><div class="det"></div></div><span class="step"><button type="button" data-d="-1" aria-label="Una unidad menos">−</button><b aria-live="polite"></b><button type="button" data-d="1" aria-label="Una unidad más">+</button></span><button class="lnk" type="button" data-cerrar>Cerrar</button>`;
function ordenados(){
  const b=clave(aq.trim()),az=(x,y)=>x.nombre.localeCompare(y.nombre,"es");
  // lo que no se ha contado va siempre al final
  const cmp={az,mas:(x,y)=>(actual(y.id)??-1)-(actual(x.id)??-1)||az(x,y),menos:(x,y)=>(actual(x.id)??Infinity)-(actual(y.id)??Infinity)||az(x,y)}[orden];
  return S.insumos.filter(d=>!b||clave(d.nombre).includes(b)).sort((x,y)=>{const c=cmp(x,y);return Number.isNaN(c)?az(x,y):c});
}
function panel(forzar){
  const el=$("#alacena"),max=Math.max(0,...S.insumos.map(d=>actual(d.id)||0));
  if(sel&&!insumo(sel))sel=null;
  const items=ordenados(),nombres=xs=>xs.map(d=>d.id+d.nombre).join("|");
  // con un frasco abierto se conserva el orden, para que no salte al cambiar sus unidades
  const mismos=vista!=null&&nombres(items)===vista||sel&&vista!=null&&nombres(items).split("|").sort().join("|")===vista.split("|").sort().join("|");
  if(forzar||!mismos){
    vista=nombres(items);
    if(!items.some(d=>d.id===sel))sel=null;
    el.innerHTML=items.map(d=>`<button class="fr" type="button" id="fr-${d.id}" data-id="${d.id}"><span class="vidrio"><i class="nivel"></i><span class="etq"></span></span><span class="repisa"></span><span class="nom">${esc(d.nombre)}</span></button>`).join("")
      ||`<p class="vacio">${S.insumos.length?"Ningún insumo coincide.":S.cargado?"El Excel no trajo insumos. Toca “Actualizar desde Excel”.":"Leyendo el Excel de costeo…"}</p>`;
  }
  for(const d of items){
    const b=document.getElementById("fr-"+d.id),v=actual(d.id);if(!b)continue;
    b.classList.toggle("sin",v==null);b.classList.toggle("pend",pendiente(d.id));
    b.querySelector(".nivel").style.height=v>0?`max(4px,${(v/max*100).toFixed(1)}%)`:"0";
    b.querySelector(".etq").textContent=v==null?"—":nf(v);
    b.setAttribute("aria-expanded",d.id===sel);
    b.title=`${d.nombre}: ${unidades(v)}`;b.setAttribute("aria-label",b.title);
  }
  $("#a-nota").textContent=max?`Cada frasco se llena según sus unidades; lleno = ${nf(max)}. Toca uno para verlo o cambiarlo.`:S.insumos.length?"Toca un frasco para agregar sus unidades.":"";
  if(!sel){ficha.remove();return}
  const d=insumo(sel),v=actual(sel),e=EX.mapa[sel],b=document.getElementById("fr-"+sel);
  if(ficha.previousElementSibling!==b)b.after(ficha);
  ficha.querySelector("h3").textContent=d.nombre;
  ficha.querySelector(".det").textContent=pendiente(sel)?`Sin guardar · antes: ${unidades(exVal(sel))}`:v==null?"Sin contar":e&&e.cuando?`Guardado ${cuandoCorto(e.cuando)}${e.por?" · "+cap(e.por):""}`:"Guardado";
  ficha.querySelector("b").textContent=v==null?"—":nf(v);
}
const unidades=v=>v==null?"sin contar":`${nf(v)} ${v===1?"unidad":"unidades"}`;
function sumar(id,n){anotar(id,Math.min(100000,Math.max(0,red((actual(id)||0)+n))))}
function verModo(m){
  modo=m;
  document.querySelectorAll(".modo").forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===m));
  $("#i-panel").hidden=m!=="panel";$("#i-contar").hidden=m!=="contar";
  pintar(true);
}
function pintarFila(d){
  const inp=document.getElementById("inv-"+d.id);if(!inp)return;
  const li=inp.closest("li"),v=actual(d.id),s=exVal(d.id),e=EX.mapa[d.id];
  if(inp!==document.activeElement)inp.value=ni(v);
  li.querySelector(".pill").hidden=!pendiente(d.id);
  li.querySelector(".inv-est").textContent=pendiente(d.id)?`Guardado: ${s==null?"sin contar":nf(s)}`:s==null?"Sin contar":e.cuando?`Guardado ${cuandoCorto(e.cuando)}${e.por?" · "+cap(e.por):""}`:"Guardado";
}
function lista(forzar){
  const ul=$("#i-lista"),b=clave(q.trim());
  const items=S.insumos.filter(d=>FILTROS[filtro][1](d)&&(!b||clave(d.nombre).includes(b)||clave(d.proveedor||"").includes(b))).sort((x,y)=>x.nombre.localeCompare(y.nombre,"es"));
  const firma=JSON.stringify(items.map(d=>[d.id,d.nombre]));
  // con el foco dentro de la lista nunca se redibuja: solo se actualizan los textos
  if(forzar||!dibujado||firma!==dibujado&&!ul.contains(document.activeElement)){
    dibujado=firma;
    ul.innerHTML=items.map(d=>`<li class="ins"><div style="min-width:0"><div class="nm">${esc(d.nombre)}<span class="pill ambar" hidden>Sin guardar</span></div>
      <div class="det inv-est"></div></div>
      <div class="ctl"><span class="step"><button type="button" data-d="-1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno menos">−</button><input id="inv-${d.id}" data-id="${d.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="—" aria-label="Cuánto tengo de ${esc(d.nombre)}"><button type="button" data-d="1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno más">+</button></span></div></li>`).join("")
      ||`<li class="vacio">${S.insumos.length?"Ningún insumo coincide.":S.cargado?"El Excel no trajo insumos. Toca “Actualizar desde Excel”.":"Leyendo el Excel de costeo…"}</li>`;
    if(!S.insumos.length)dibujado="";
  }
  S.insumos.forEach(pintarFila);
}
function pintar(forzar){resumen();if(modo==="panel")panel(forzar===true);else lista(forzar===true)}

async function guardarTodo(){
  if(guardando)return;
  if(document.activeElement&&document.activeElement.matches("#i-lista input"))document.activeElement.blur();
  const envio=pendientes().map(d=>[d.id,conteo[d.id]]);if(!envio.length)return;
  guardando=true;EX.error=null;pintar();
  let listos=0,ok=true;
  for(let i=0;i<envio.length&&ok;i+=LOTE){
    const lote=envio.slice(i,i+LOTE);
    ok=await enviarExist(lote.map(([id,valor])=>itemDe(id,{valor,motivo:"ajuste"})));
    if(!ok)break;
    for(const [id,v] of lote){
      if(exVal(id)!==v){ok=false;EX.error="La hoja no confirmó todos los números. Vuelve a guardar.";continue}
      listos++;if(conteo[id]===v)delete conteo[id]; // si cambió mientras se guardaba, sigue por guardar
    }
    persistir();
  }
  guardando=false;render();
  aviso(ok?`Inventario guardado: ${listos} ${listos===1?"insumo":"insumos"}.`:"No se guardó todo. Tu conteo sigue aquí.");
}

$("#i-lista").addEventListener("input",e=>{
  const v=leerNum(e.target.value);if(Number.isNaN(v))return;
  anotar(e.target.dataset.id,v);resumen();pintarFila(insumo(e.target.dataset.id));
});
$("#i-lista").addEventListener("change",e=>{
  if(Number.isNaN(leerNum(e.target.value)))aviso("Escribe un número de 0 en adelante.");
  e.target.value=ni(actual(e.target.dataset.id));
});
$("#i-lista").addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("input"))e.target.blur()});
$("#i-lista").addEventListener("click",e=>{
  const b=e.target.closest("button[data-d]");if(!b)return;
  const id=b.dataset.id;sumar(id,+b.dataset.d);resumen();pintarFila(insumo(id));
});
document.querySelector(".modos").addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(b)verModo(b.dataset.m)});
$("#alacena").addEventListener("click",e=>{
  const p=e.target.closest(".ficha button[data-d]"),f=e.target.closest(".fr");
  if(p){sumar(sel,+p.dataset.d);pintar();return}
  if(e.target.closest("[data-cerrar]")){const b=document.getElementById("fr-"+sel);sel=null;pintar();(document.getElementById(b.id)||b).focus({preventScroll:true});return}
  if(f){sel=sel===f.dataset.id?null:f.dataset.id;panel()}
});
$("#a-orden").addEventListener("click",e=>{
  const b=e.target.closest("[data-o]");if(!b)return;
  orden=b.dataset.o;sel=null;document.querySelectorAll("#a-orden .chip").forEach(c=>c.setAttribute("aria-pressed",c===b));panel(true);
});
$("#a-q").addEventListener("input",e=>{aq=e.target.value;panel()});
$("#i-chips").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(b){filtro=b.dataset.f;pintar(true)}});
$("#i-q").addEventListener("input",e=>{q=e.target.value;lista(true)});
$("#i-guardar").addEventListener("click",guardarTodo);
if(document.body.dataset.sesion==="si")pintar();

return {pintar};
})();
