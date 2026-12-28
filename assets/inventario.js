/* Inventario: conteo de cuánto hay de cada insumo.
   Lo escrito se guarda en cada tecla como borrador en este dispositivo y solo se borra
   cuando la hoja de Google confirma ese mismo número.
   Usa los ayudantes globales de app.js: $, esc, nf, ni, red, leerNum, aviso, S, EX, exVal, itemDe, enviarExist. */
window.Inventario=(()=>{
const LSB="relato-conteo-v1",LOTE=40;
let conteo={};try{conteo=JSON.parse(localStorage.getItem(LSB))||{}}catch(e){conteo={}}
let modo="panel",filtro="todos",q="",guardando=false,dibujado="";

function persistir(){try{localStorage.setItem(LSB,JSON.stringify(conteo))}catch(e){}}
// existencias que versiones anteriores dejaron solo en este navegador: pasan como conteo por guardar
for(const id in local){const v=local[id].existencia;if(v==null)continue;if(conteo[id]==null)conteo[id]=v;delete local[id].existencia;if(!Object.keys(local[id]).length)delete local[id]}
persistir();guardar();

const pendiente=id=>conteo[id]!=null&&conteo[id]!==exVal(id);
const actual=id=>conteo[id]??exVal(id);
const pendientes=()=>S.insumos.filter(d=>pendiente(d.id));
function anotar(id,v){if(v==null||v===exVal(id))delete conteo[id];else conteo[id]=v;persistir()}

const FILTROS={todos:["Todos",()=>true],porguardar:["Por guardar",d=>pendiente(d.id)],cero:["En cero",d=>actual(d.id)===0],poco:["1 o menos",d=>actual(d.id)!=null&&actual(d.id)<=1],tengo:["Tengo",d=>actual(d.id)>0],sincontar:["Sin contar",d=>actual(d.id)==null]};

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
function panel(){
  const cont=S.insumos.filter(d=>actual(d.id)!=null);
  if(!cont.length){
    const t=S.insumos.length?(EX.cargadas||EX.error?"Aún no hay insumos contados.":"Leyendo tu inventario…"):S.cargado?"El Excel no trajo insumos.":"Leyendo el Excel de costeo…";
    for(const x of ["#p-poco","#p-top"])$(x).innerHTML=`<p class="mano">${t}</p>`;
    return;
  }
  const tengo=cont.filter(d=>actual(d.id)>0).sort((a,b)=>actual(b.id)-actual(a.id)||a.nombre.localeCompare(b.nombre,"es"));
  $("#p-top").innerHTML=tengo.length?`<ul class="barras">${tengo.slice(0,10).map(d=>`<li><div class="bt"><span>${esc(d.nombre)}${d.presentacion?` <small>${esc(d.presentacion)}</small>`:""}</span><b>${nf(actual(d.id))}</b></div><i style="width:${(actual(d.id)/actual(tengo[0].id)*100).toFixed(2)}%" aria-hidden="true"></i></li>`).join("")}</ul>${tengo.length>10?`<button class="lnk" type="button" data-todo>Ver los ${tengo.length}</button>`:""}`
    :'<p class="mano">Todo lo contado está en cero.</p>';
  const poco=S.insumos.filter(FILTROS.poco[1]).sort((a,b)=>actual(a.id)-actual(b.id)||a.nombre.localeCompare(b.nombre,"es"));
  $("#p-poco").innerHTML=poco.length?`<ul class="poco">${poco.slice(0,8).map(d=>{const v=actual(d.id);
    return `<li><span>${esc(d.nombre)}<small>${v===0?"Agotado":`Queda ${nf(v)}`}${d.presentacion?" · "+esc(d.presentacion):""}</small></span>${val(d.id,"comprar")>0?'<span class="pill rojo">En el ticket</span>':`<button class="btk" type="button" data-t="${d.id}" aria-label="Agregar ${esc(d.nombre)} al ticket">Al ticket</button>`}</li>`}).join("")}</ul>${poco.length>8?`<button class="lnk" type="button" data-poco>Ver los ${poco.length}</button>`:""}`
    :'<p class="mano">Todo lo contado tiene más de 1.</p>';
}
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
  const firma=JSON.stringify(items.map(d=>[d.id,d.nombre,d.presentacion,d.cantidad,d.unidad]));
  // con el foco dentro de la lista nunca se redibuja: solo se actualizan los textos
  if(forzar||!dibujado||firma!==dibujado&&!ul.contains(document.activeElement)){
    dibujado=firma;
    ul.innerHTML=items.map(d=>`<li class="ins"><div style="min-width:0"><div class="nm">${esc(d.nombre)}<span class="pill ambar" hidden>Sin guardar</span></div>
      <div class="det">${esc(d.presentacion||"Sin presentación")}${d.cantidad?` (${nf(d.cantidad)} ${esc(d.unidad)})`:""} · <span class="inv-est"></span></div></div>
      <div class="ctl"><span class="step"><button type="button" data-d="-1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno menos">−</button><input id="inv-${d.id}" data-id="${d.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="—" aria-label="Cuánto tengo de ${esc(d.nombre)}"><button type="button" data-d="1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno más">+</button></span></div></li>`).join("")
      ||`<li class="vacio">${S.insumos.length?"Ningún insumo coincide.":S.cargado?"El Excel no trajo insumos. Toca “Actualizar desde Excel”.":"Leyendo el Excel de costeo…"}</li>`;
    if(!S.insumos.length)dibujado="";
  }
  S.insumos.forEach(pintarFila);
}
function pintar(forzar){resumen();if(modo==="panel")panel();else lista(forzar===true)}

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
  const id=b.dataset.id;anotar(id,Math.min(100000,Math.max(0,red((actual(id)||0)+ +b.dataset.d))));resumen();pintarFila(insumo(id));
});
document.querySelector(".modos").addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(b)verModo(b.dataset.m)});
$("#p-poco").addEventListener("click",e=>{
  if(e.target.closest("[data-poco]")){filtro="poco";q=$("#i-q").value="";verModo("contar");return}
  const b=e.target.closest("[data-t]");if(!b)return;
  poner(b.dataset.t,"comprar",1);aviso(`${insumo(b.dataset.t).nombre}: 1 en el ticket de compra.`);
});
$("#p-top").addEventListener("click",e=>{if(e.target.closest("[data-todo]")){filtro="tengo";q=$("#i-q").value="";verModo("contar")}});
$("#i-chips").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(b){filtro=b.dataset.f;pintar(true)}});
$("#i-q").addEventListener("input",e=>{q=e.target.value;lista(true)});
$("#i-guardar").addEventListener("click",guardarTodo);
if(document.body.dataset.sesion==="si")pintar();

// una compra ya sumada en la hoja también se suma al conteo que esté por guardar
return {pintar,sumarCompra(id,n){if(conteo[id]!=null)anotar(id,red(conteo[id]+n))}};
})();
