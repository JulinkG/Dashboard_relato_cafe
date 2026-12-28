/* Inventario: conteo de cuánto hay de cada insumo.
   Lo escrito se guarda en cada tecla como borrador en este dispositivo y solo se borra
   cuando la hoja de Google confirma ese mismo número.
   Usa los ayudantes globales de app.js: $, esc, fmt, nf, ni, red, leerNum, aviso, S, EX, exVal, itemDe, enviarExist. */
window.Inventario=(()=>{
const LSB="relato-conteo-v1",LOTE=40;
let conteo={};try{conteo=JSON.parse(localStorage.getItem(LSB))||{}}catch(e){conteo={}}
let filtro="todos",q="",guardando=false,dibujado="";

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
  const cont=S.insumos.filter(d=>exVal(d.id)!=null),sinPrecio=cont.filter(d=>d.precio==null&&exVal(d.id)>0).length;
  $("#i-valor").textContent=EX.cargadas?fmt.format(cont.reduce((t,d)=>t+exVal(d.id)*(d.precio||0),0)):"—";
  $("#i-valor-s").textContent=sinPrecio?`${sinPrecio} sin precio no suman`:"a precio de compra";
  $("#i-cont").textContent=EX.cargadas?cont.length:"—";
  $("#i-cont-s").textContent=`de ${S.insumos.length} insumos`;
  $("#i-cero").textContent=EX.cargadas?cont.filter(d=>exVal(d.id)===0).length:"—";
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
function pintarFila(d){
  const inp=document.getElementById("inv-"+d.id);if(!inp)return;
  const li=inp.closest("li"),v=actual(d.id),s=exVal(d.id),e=EX.mapa[d.id];
  if(inp!==document.activeElement)inp.value=ni(v);
  li.querySelector(".pill").hidden=!pendiente(d.id);
  li.querySelector(".inv-est").textContent=pendiente(d.id)?`Guardado: ${s==null?"sin contar":nf(s)}`:s==null?"Sin contar":e.cuando?`Guardado ${cuandoCorto(e.cuando)}${e.por?" · "+cap(e.por):""}`:"Guardado";
  li.querySelector(".inv-tot").innerHTML=v==null?"":`${d.precio==null?"sin precio":fmt.format(v*d.precio)}${d.cantidad?`<br>${nf(v*d.cantidad)} ${esc(d.unidad)}`:""}`;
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
      <div class="ctl"><span class="step"><button type="button" data-d="-1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno menos">−</button><input id="inv-${d.id}" data-id="${d.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="—" aria-label="Cuánto tengo de ${esc(d.nombre)}"><button type="button" data-d="1" data-id="${d.id}" aria-label="${esc(d.nombre)}: uno más">+</button></span><span class="det inv-tot"></span></div></li>`).join("")
      ||`<li class="vacio">${S.insumos.length?"Ningún insumo coincide.":S.cargado?"El Excel no trajo insumos. Toca “Actualizar desde Excel”.":"Leyendo el Excel de costeo…"}</li>`;
    if(!S.insumos.length)dibujado="";
  }
  S.insumos.forEach(pintarFila);
}
function pintar(forzar){resumen();lista(forzar===true)}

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
$("#i-chips").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(b){filtro=b.dataset.f;pintar(true)}});
$("#i-q").addEventListener("input",e=>{q=e.target.value;lista(true)});
$("#i-guardar").addEventListener("click",guardarTodo);
if(document.body.dataset.sesion==="si")pintar();

// una compra ya sumada en la hoja también se suma al conteo que esté por guardar
return {pintar,sumarCompra(id,n){if(conteo[id]!=null)anotar(id,red(conteo[id]+n))}};
})();
