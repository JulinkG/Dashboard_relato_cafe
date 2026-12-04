/* Finanzas: apertura, ingresos, gastos, cierre de caja, ganancia neta y resumen del mes.
   Usa los ayudantes globales de app.js: $, esc, fmt, red, aviso, pedirLogin y S.menu (food cost). */
(function(){
const p2=n=>String(n).padStart(2,"0");
const iso=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`;
const hoy=()=>iso(new Date());
const fechaD=f=>new Date(f+"T12:00:00");
const sumarDias=(f,n)=>{const d=fechaD(f);d.setDate(d.getDate()+n);return iso(d)};
const mesDe=f=>f.slice(0,7);
const sumarMes=(m,n)=>{const [y,mm]=m.split("-").map(Number);const d=new Date(y,mm-1+n,1);return `${d.getFullYear()}-${p2(d.getMonth()+1)}`};
const nombreMes=m=>{const [y,mm]=m.split("-").map(Number);const t=new Date(y,mm-1,1).toLocaleDateString("es-MX",{month:"long",year:"numeric"});return t.charAt(0).toUpperCase()+t.slice(1)};
const dinero=v=>{const n=parseFloat(String(v??"").replace(/[$,\s]/g,""));return isFinite(n)&&n>=0?Math.round(n*100)/100:null};
const signo=n=>(n<0?"−":"")+fmt.format(Math.abs(n));
const METODO={efectivo:"Efectivo",tarjeta:"Tarjeta",transferencia:"Transferencia"};
const CATEG={insumos:"Compra de insumos",operacion:"Operación",fijo:"Costo fijo",otro:"Otro"};

const F={fecha:hoy(),dia:null,mes:mesDe(hoy()),mesData:null,config:null,armado:null,cargandoDia:false,iniciado:false};

/* ---------- reglas ---------- */
const totalFijos=cfg=>(cfg&&cfg.fijos||[]).reduce((t,f)=>t+(+f.monto||0),0);
const laborales=cfg=>new Set((cfg&&cfg.diasLaborales)||[1,2,3,4,5,6]);
function diasLaborales(mes,cfg){const [y,m]=mes.split("-").map(Number);const lab=laborales(cfg);let n=0;const dias=new Date(y,m,0).getDate();for(let d=1;d<=dias;d++)if(lab.has(new Date(y,m-1,d).getDay()))n++;return n}
function fijoDelDia(fecha,cfg){const n=diasLaborales(mesDe(fecha),cfg);return n&&laborales(cfg).has(fechaD(fecha).getDay())?totalFijos(cfg)/n:0}
function fijosALaFecha(mes,cfg){
  const h=hoy(),mh=mesDe(h),total=totalFijos(cfg);
  if(mes<mh)return total;if(mes>mh)return 0;
  const n=diasLaborales(mes,cfg);if(!n)return 0;
  const lab=laborales(cfg);let k=0;const d=fechaD(h).getDate();const [y,m]=mes.split("-").map(Number);
  for(let i=1;i<=d;i++)if(lab.has(new Date(y,m-1,i).getDay()))k++;
  return total*k/n;
}
const fc=()=>S.menu&&S.menu.foodCost?S.menu.foodCost.valor:null;
/* ganancia neta = ingresos − costo de insumos (food cost) − gastos de operación − fijos.
   Las compras de insumos y los pagos de costos fijos no se restan: ya están en el food cost y en los fijos. */
function neta(r,fijo){
  const f=fc();const op=r.gastos-r.gastosInsumos-r.gastosFijos;
  if(f==null)return {neta:null,op,fijo,costoVenta:null};
  const costoVenta=r.ingresos*f;
  return {neta:r.ingresos-costoVenta-op-fijo,op,fijo,costoVenta};
}

/* ---------- API ---------- */
async function api(metodo,ruta,cuerpo){
  const r=await fetch(ruta,{method:metodo,cache:"no-store",headers:cuerpo?{"Content-Type":"application/json"}:{},body:cuerpo?JSON.stringify(cuerpo):undefined});
  if(r.status===401){pedirLogin("Tu sesión terminó. Entra de nuevo.");throw new Error("Sin sesión")}
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||"El servidor no respondió.");
  return d;
}
async function cargarDia(){
  const fecha=F.fecha;F.cargandoDia=true;
  try{const d=await api("GET","/api/finanzas?fecha="+fecha);if(fecha!==F.fecha)return;F.dia=d;F.config=d.config}
  catch(e){if(fecha===F.fecha){F.dia={error:e.message}}}
  finally{F.cargandoDia=false;renderDia()}
}
async function cargarMes(){
  const mes=F.mes;
  try{const d=await api("GET","/api/finanzas?mes="+mes);if(mes!==F.mes)return;F.mesData=d;F.config=F.config||d.config}
  catch(e){if(mes===F.mes)F.mesData={error:e.message}}
  renderMes();
}
async function enviar(cuerpo,okMsg,errEl){
  try{
    const d=await api("POST","/api/finanzas",{fecha:F.fecha,...cuerpo});
    F.dia=d;F.config=d.config;renderDia();if(okMsg)aviso(okMsg);
    if(mesDe(F.fecha)===F.mes)cargarMes();
    return true;
  }catch(e){if(errEl)errEl.textContent=e.message;else aviso(e.message);return false}
}

/* ---------- render del día ---------- */
function renderDia(){
  const f=F.fecha,h=hoy();
  const t=fechaD(f).toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"});
  $("#f-fecha").textContent=t.charAt(0).toUpperCase()+t.slice(1);
  $("#f-dia-k").textContent=f===h?"Hoy":f===sumarDias(h,-1)?"Ayer":fechaD(f).getFullYear();
  $("#f-hoy").hidden=f===h;
  $("#f-next").disabled=f>=h;
  const d=F.dia;
  const est=$("#f-estado");
  if(!d||d.error||F.cargandoDia&&!d){
    est.className="pill sin";est.textContent=d&&d.error?"Sin conexión":"Cargando…";
    $("#f-movs").innerHTML=`<li class="vacio">${d&&d.error?esc(d.error):"Cargando el día…"}</li>`;
    $("#f-abrir").hidden=true;$("#f-registro").hidden=true;$("#f-neta").innerHTML="";$("#f-cierre").innerHTML="";
    ["#f-t-ing","#f-t-gas","#f-t-gan","#f-t-neta"].forEach(s=>$(s).textContent="—");
    return;
  }
  const abierto=!!d.apertura,cerrado=!!d.cierre;
  est.className="pill "+(cerrado?"sin":abierto?"verde":"ambar");
  est.textContent=cerrado?"Día cerrado":abierto?"Abierto":"Sin abrir";
  $("#f-abrir").hidden=abierto||cerrado;
  $("#f-registro").hidden=!abierto||cerrado;

  const r=d.resumen,fijo=fijoDelDia(f,F.config),n=neta(r,fijo);
  $("#f-t-ing").textContent=fmt.format(r.ingresos);
  $("#f-t-ing-s").textContent=r.ingresos?`efectivo ${fmt.format(r.ingresosEfectivo)}`:"del día";
  $("#f-t-gas").textContent=fmt.format(r.gastos);
  $("#f-t-gas-s").textContent=r.gastosInsumos?`${fmt.format(r.gastosInsumos)} en insumos`:"del día";
  $("#f-t-gan").textContent=signo(r.ingresos-r.gastos);
  $("#f-t-neta").textContent=n.neta==null?"—":signo(n.neta);
  $("#f-t-neta").classList.toggle("neg",n.neta!=null&&n.neta<0);
  $("#f-t-gan").classList.toggle("neg",r.ingresos-r.gastos<0);
  $("#f-t-neta-s").textContent=n.neta!=null?"después de insumos y fijos":S.cargado?"falta el food cost del Excel":"leyendo el menú del Excel…";

  // movimientos
  const filas=[];
  if(d.apertura)filas.push(`<li class="mov"><span class="pill sin">Apertura</span><div class="mv-t"><div class="nm">Fondo de caja</div><div class="det">${esc(cap(d.apertura.por))} · ${esc(d.apertura.hora||"")}</div></div><span class="money">${fmt.format(d.apertura.fondo)}</span><span></span></li>`);
  for(const m of d.movimientos){
    const ing=m.tipo==="ingreso",arm=F.armado===m.id;
    filas.push(`<li class="mov"><span class="pill ${ing?"verde":"rojo"}">${ing?"Ingreso":"Gasto"}</span>
      <div class="mv-t"><div class="nm">${esc(m.concepto||(ing?"Venta":"Gasto"))}</div><div class="det">${METODO[m.metodo]||""}${m.categoria?" · "+CATEG[m.categoria]:""} · ${esc(cap(m.por))} · ${esc(m.hora||"")}</div></div>
      <span class="money ${ing?"":"menos"}">${ing?"":"−"}${fmt.format(m.monto)}</span>
      ${cerrado?"<span></span>":`<button class="lnk danger" type="button" data-borrar="${esc(m.id)}">${arm?"Toca otra vez":"Borrar"}</button>`}</li>`);
  }
  $("#f-movs").innerHTML=filas.length?filas.join(""):`<li class="vacio">${abierto?"Aún no hay movimientos hoy.":"Abre el día para empezar a anotar."}</li>`;

  // desglose de la neta
  const fcv=fc(),fcInfo=S.menu&&S.menu.foodCost;
  const nDias=diasLaborales(mesDe(f),F.config);
  let hn=`<div class="cash desglose">
    <div class="l"><span>Ingresos</span><span class="money">${fmt.format(r.ingresos)}</span></div>
    <div class="l"><span>− Costo de insumos${fcv!=null?` (food cost ${(fcv*100).toFixed(1)} %)`:""}</span><span class="money">${n.costoVenta==null?"—":fmt.format(n.costoVenta)}</span></div>
    <div class="l"><span>− Gastos de operación y otros</span><span class="money">${fmt.format(n.op)}</span></div>
    <div class="l"><span>− Costos fijos del día${fijo?` (${fmt.format(totalFijos(F.config))} ÷ ${nDias} días)`:" (no abres este día)"}</span><span class="money">${fmt.format(fijo)}</span></div>
    <div class="l big"><span>Ganancia neta</span><span class="money">${n.neta==null?"—":signo(n.neta)}</span></div></div>`;
  const excl=[];if(r.gastosInsumos)excl.push(`compras de insumos (${fmt.format(r.gastosInsumos)})`);if(r.gastosFijos)excl.push(`pagos de costos fijos (${fmt.format(r.gastosFijos)})`);
  if(excl.length)hn+=`<p class="fine">No se restan otra vez ${excl.join(" ni ")}: ya están en el costo de insumos y en los fijos.</p>`;
  if(fcInfo)hn+=`<p class="fine">${fcInfo.base==="ventas"?`Food cost del menú ponderado por ventas: ${fcInfo.productosConReceta} de ${fcInfo.productos} productos con receta, ${Math.round((fcInfo.coberturaVenta||0)*100)} % de la venta.`:fcInfo.base==="promedio"?`Food cost promedio de ${fcInfo.productosConReceta} productos con receta.`:"Food cost objetivo del Excel (no hay recetas completas)."}</p>`;
  else hn+=`<p class="fine">${S.cargado?"No pude calcular el food cost: revisa las hojas Productos y Recetas del Excel.":"Leyendo el menú del Excel…"}</p>`;
  $("#f-neta").innerHTML=hn;

  // cierre de caja
  const ci=$("#f-cierre");
  if(!abierto){ci.innerHTML="";}
  else{
    const esperado=(d.apertura.fondo||0)+r.ingresosEfectivo-r.gastosEfectivo;
    if(cerrado){
      const c=d.cierre,dif=c.diferencia;
      ci.innerHTML=`<p class="k">Cierre de caja</p>
        <div class="l2"><span>Efectivo esperado</span><span class="money">${fmt.format(c.esperado)}</span></div>
        <div class="l2"><span>Efectivo contado</span><span class="money">${fmt.format(c.contado)}</span></div>
        <div class="l2 ${dif<0?"neg":""}"><span>${dif===0?"Cuadra exacto":dif>0?"Sobrante":"Faltante"}</span><span class="money">${fmt.format(Math.abs(dif))}</span></div>
        <p class="fine">Cerrado por ${esc(cap(c.por))} · ${esc(c.hora||"")}</p>
        <div class="acts"><button class="lnk" type="button" id="f-reabrir">${F.armado==="reabrir"?"Toca otra vez para reabrir":"Reabrir el día"}</button></div>`;
    }else{
      ci.innerHTML=`<p class="k">Cierre de caja</p>
        <div class="l2"><span>Efectivo esperado</span><span class="money">${fmt.format(esperado)}</span></div>
        <p class="fine">Fondo ${fmt.format(d.apertura.fondo)} + ventas en efectivo ${fmt.format(r.ingresosEfectivo)} − gastos en efectivo ${fmt.format(r.gastosEfectivo)}.</p>
        <form id="f-cerrar" class="acts" novalidate><label class="sr" for="f-contado">Efectivo contado</label><input id="f-contado" inputmode="decimal" placeholder="Efectivo contado" autocomplete="off"><button class="b" type="submit">Cerrar el día</button></form>
        <p class="estado err" id="f-cerrar-err"></p>`;
    }
  }
  renderFijos();
}
const cap=s=>s?String(s).charAt(0).toUpperCase()+String(s).slice(1):"";

/* ---------- resumen del mes ---------- */
function renderMes(){
  $("#m-tit").textContent="Resumen de "+nombreMes(F.mes).replace(/^./,c=>c.toLowerCase());
  $("#m-next").disabled=F.mes>=mesDe(hoy());
  const d=F.mesData,tb=$("#m-tabla tbody");
  let tf=$("#m-tabla tfoot");if(tf)tf.remove();
  if(!d||d.error){tb.innerHTML=`<tr><td colspan="5" class="vacio">${d?esc(d.error):"Cargando el mes…"}</td></tr>`;$("#m-tiles").innerHTML="";$("#m-nota").textContent="";return}
  const cfg=F.config||d.config,dias=d.dias.filter(x=>x.abierto||x.movimientos);
  const tot={ingresos:0,gastos:0,gastosInsumos:0,gastosFijos:0};
  for(const x of dias)for(const k in tot)tot[k]+=x[k];
  const fijos=fijosALaFecha(F.mes,cfg);
  const nt=neta(tot,fijos);
  $("#m-tiles").innerHTML=`
    <div class="tile"><span class="k">Ingresos</span><span class="v">${fmt.format(tot.ingresos)}</span><span class="s">${dias.length} ${dias.length===1?"día":"días"} con movimientos</span></div>
    <div class="tile"><span class="k">Gastos</span><span class="v">${fmt.format(tot.gastos)}</span><span class="s">${fmt.format(tot.gastosInsumos)} en insumos</span></div>
    <div class="tile"><span class="k">Ganancia del mes</span><span class="v ${tot.ingresos-tot.gastos<0?"neg":""}">${signo(tot.ingresos-tot.gastos)}</span><span class="s">ingresos − gastos</span></div>
    <div class="tile destacado"><span class="k">Ganancia neta</span><span class="v ${nt.neta<0?"neg":""}">${nt.neta==null?"—":signo(nt.neta)}</span><span class="s">con ${fmt.format(fijos)} de costos fijos</span></div>`;
  if(!dias.length){tb.innerHTML='<tr><td colspan="5" class="vacio">Sin movimientos este mes.</td></tr>';}
  else tb.innerHTML=dias.map(x=>{
    const nx=neta(x,fijoDelDia(x.fecha,cfg));
    const t=fechaD(x.fecha).toLocaleDateString("es-MX",{weekday:"short",day:"numeric"});
    return `<tr><th scope="row"><button class="lnk" type="button" data-ir="${x.fecha}">${esc(t)}</button>${x.cerrado?"":' <span class="tag">abierto</span>'}</th><td class="money">${fmt.format(x.ingresos)}</td><td class="money">${fmt.format(x.gastos)}</td><td class="money ${x.ingresos-x.gastos<0?"neg":""}">${signo(x.ingresos-x.gastos)}</td><td class="money ${nx.neta<0?"neg":""}">${nx.neta==null?"—":signo(nx.neta)}</td></tr>`}).join("");
  if(dias.length){const t=document.createElement("tfoot");t.innerHTML=`<tr><th scope="row">Total</th><td class="money">${fmt.format(tot.ingresos)}</td><td class="money">${fmt.format(tot.gastos)}</td><td class="money">${signo(tot.ingresos-tot.gastos)}</td><td class="money">${nt.neta==null?"—":signo(nt.neta)}</td></tr>`;$("#m-tabla").appendChild(t)}
  const mh=mesDe(hoy());
  $("#m-nota").textContent=F.mes===mh?`Costos fijos a la fecha: ${fmt.format(fijos)} de ${fmt.format(totalFijos(cfg))} del mes (proporcional a los días que abres que ya pasaron).`:F.mes<mh?`Incluye los ${fmt.format(totalFijos(cfg))} de costos fijos del mes.`:"";
}

/* ---------- costos fijos ---------- */
let fijosEditando=false;
function renderFijos(){
  const cfg=F.config;if(!cfg)return;
  $("#f-fijos-total").textContent=fmt.format(totalFijos(cfg));
  if(fijosEditando)return;
  $("#f-fijos-lista").innerHTML=cfg.fijos.map((x,i)=>filaFijo(x,i)).join("");
}
const filaFijo=(x,i)=>`<div class="fijo"><input aria-label="Concepto" data-fn="${i}" value="${esc(x.nombre)}" maxlength="60" autocomplete="off"><input aria-label="Monto al mes" data-fm="${i}" inputmode="decimal" value="${x.monto}" autocomplete="off"><button class="lnk danger" type="button" data-fq="${i}" aria-label="Quitar ${esc(x.nombre)}">Quitar</button></div>`;
function leerFijos(){return [...document.querySelectorAll("#f-fijos-lista .fijo")].map(r=>({nombre:r.children[0].value.trim(),monto:dinero(r.children[1].value)}))}

/* ---------- eventos ---------- */
function irA(fecha){F.fecha=fecha;F.dia=null;F.armado=null;renderDia();cargarDia();const m=mesDe(fecha);if(m!==F.mes){F.mes=m;F.mesData=null;renderMes();cargarMes()}}
$("#f-prev").addEventListener("click",()=>irA(sumarDias(F.fecha,-1)));
$("#f-next").addEventListener("click",()=>{if(F.fecha<hoy())irA(sumarDias(F.fecha,1))});
$("#f-hoy").addEventListener("click",()=>irA(hoy()));
$("#m-prev").addEventListener("click",()=>{F.mes=sumarMes(F.mes,-1);F.mesData=null;renderMes();cargarMes()});
$("#m-next").addEventListener("click",()=>{if(F.mes<mesDe(hoy())){F.mes=sumarMes(F.mes,1);F.mesData=null;renderMes();cargarMes()}});
$("#m-tabla").addEventListener("click",e=>{const b=e.target.closest("[data-ir]");if(b){irA(b.dataset.ir);window.scrollTo({top:0,behavior:"smooth"})}});

$("#f-abrir").addEventListener("submit",async e=>{
  e.preventDefault();const err=$("#f-abrir-err");err.textContent="";
  const fondo=dinero($("#f-fondo").value);if(fondo==null){err.textContent="Escribe el fondo de caja (puede ser 0).";return}
  if(await enviar({accion:"abrir",fondo},"Día abierto.",err))$("#f-fondo").value="";
});
function formMov(id,tipo){
  const f=$(id),pre=tipo==="ingreso"?"fi":"fg";
  f.addEventListener("submit",async e=>{
    e.preventDefault();const err=$("#"+pre+"-err");err.textContent="";
    const monto=dinero($("#"+pre+"-monto").value);if(!monto){err.textContent="Escribe un monto mayor a 0.";$("#"+pre+"-monto").focus();return}
    const concepto=$("#"+pre+"-concepto").value.trim();
    if(tipo==="gasto"&&!concepto){err.textContent="Escribe en qué se gastó.";$("#fg-concepto").focus();return}
    const b=f.querySelector("button[type=submit]");b.disabled=true;
    const ok=await enviar({accion:"movimiento",tipo,monto,concepto,metodo:$("#"+pre+"-metodo").value,categoria:tipo==="gasto"?$("#fg-categoria").value:undefined},(tipo==="ingreso"?"Ingreso":"Gasto")+" de "+fmt.format(monto)+" anotado.",err);
    b.disabled=false;
    if(ok){$("#"+pre+"-monto").value="";$("#"+pre+"-concepto").value="";$("#"+pre+"-monto").focus()}
  });
}
formMov("#f-ingreso","ingreso");formMov("#f-gasto","gasto");

$("#f-movs").addEventListener("click",e=>{
  const b=e.target.closest("[data-borrar]");if(!b)return;const id=b.dataset.borrar;
  if(F.armado!==id){F.armado=id;renderDia();setTimeout(()=>{if(F.armado===id){F.armado=null;renderDia()}},2600);return}
  F.armado=null;enviar({accion:"borrar",id},"Movimiento borrado.");
});
$("#f-cierre").addEventListener("submit",async e=>{
  if(e.target.id!=="f-cerrar")return;e.preventDefault();
  const err=$("#f-cerrar-err");err.textContent="";
  const contado=dinero($("#f-contado").value);if(contado==null){err.textContent="Escribe cuánto efectivo contaste.";return}
  await enviar({accion:"cerrar",contado},"Día cerrado.",err);
});
$("#f-cierre").addEventListener("click",e=>{
  if(e.target.id!=="f-reabrir")return;
  if(F.armado!=="reabrir"){F.armado="reabrir";renderDia();setTimeout(()=>{if(F.armado==="reabrir"){F.armado=null;renderDia()}},2600);return}
  F.armado=null;enviar({accion:"reabrir"},"Día reabierto.");
});

$("#f-fijos-lista").addEventListener("input",()=>{fijosEditando=true;$("#f-fijos-st").textContent=""});
$("#f-fijos-lista").addEventListener("click",e=>{const b=e.target.closest("[data-fq]");if(!b)return;fijosEditando=true;b.closest(".fijo").remove()});
$("#f-fijos-add").addEventListener("click",()=>{fijosEditando=true;const n=document.querySelectorAll("#f-fijos-lista .fijo").length;$("#f-fijos-lista").insertAdjacentHTML("beforeend",filaFijo({nombre:"",monto:""},n));$("#f-fijos-lista .fijo:last-child input").focus()});
$("#f-fijos-form").addEventListener("submit",async e=>{
  e.preventDefault();const st=$("#f-fijos-st");
  const fijos=leerFijos();
  if(fijos.some(x=>!x.nombre||x.monto==null)){st.className="estado err";st.textContent="Cada costo fijo necesita nombre y monto.";return}
  try{const d=await api("POST","/api/finanzas",{accion:"config",fijos});F.config=d.config;fijosEditando=false;st.className="estado ok";st.textContent="Guardado.";renderDia();renderMes()}
  catch(err){st.className="estado err";st.textContent=err.message}
});

window.Finanzas={
  mostrar(){
    if(!F.iniciado){F.iniciado=true;renderDia();renderMes();cargarDia();cargarMes();return}
    if(F.fecha!==hoy()&&!F.dia)F.fecha=hoy();
    cargarDia();cargarMes();
  },
  menuListo(){if(F.iniciado){renderDia();renderMes()}},
  limpiar(){F.dia=null;F.mesData=null;F.config=null;F.iniciado=false;F.fecha=hoy();F.mes=mesDe(F.fecha)}
};
if(document.body.dataset.sesion==="si"&&document.body.dataset.vista==="finanzas")Finanzas.mostrar();
})();
