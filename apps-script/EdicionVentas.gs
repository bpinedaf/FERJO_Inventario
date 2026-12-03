/* FERJO - edición versionada de ventas. Requiere integración de Code.gs y Sheets API.
 * No modifica pagos originales ni comprobantes anteriores. Escritura comercial atómica.
 * Activar FERJO_SALES_EDIT_ENABLED=true SOLO después de integrar y validar en TEST.
 */
const SE_REV_HEAD=['id_revision','id_venta','revision','fecha','usuario','motivo','tipo','request_id','request_hash','version_antes','parte','partes','antes_json','despues_json','resumen_json','doc_url'];
const SE_LEDGER_HEAD=['id_revision','id_venta','fecha','concepto','monto','forma_pago','afecta_caja','usuario','motivo'];
function seNorm_(v){return String(v==null?'':v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');}
function seText_(v,max){return String(v==null?'':v).trim().slice(0,max||500);}
function seRound_(v){return Math.round((Number(v)+Number.EPSILON)*100)/100;}
function seNumber_(v,label,min,max){const n=Number(v);if(v===''||v==null||!Number.isFinite(n)||n<min||n>max)throw Error(label+' inválido.');return n;}
function seHash_(v){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(v)));}
function seDate_(v){if(v instanceof Date)return Utilities.formatDate(v,Session.getScriptTimeZone()||'America/Guatemala','yyyy-MM-dd');const m=String(v||'').match(/^\d{4}-\d{2}-\d{2}/);if(!m)throw Error('Fecha histórica inválida; requiere conciliación.');return m[0];}
function seNow_(){return Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'America/Guatemala',"yyyy-MM-dd'T'HH:mm:ss");}
function seAuth_(e){const ctx=requireAuth_(e);checkRole_(ctx,['ventas']);return ctx;}
function seEnabled_(){if(typeof FERJO_SALES_EDIT_INTEGRATION==='undefined'||FERJO_SALES_EDIT_INTEGRATION!==1)throw Error('Falta integrar edición con caja y bloqueos.');if(PropertiesService.getScriptProperties().getProperty('FERJO_SALES_EDIT_ENABLED')!=='true')throw Error('Edición de ventas pendiente de habilitar.');}
function seLocked_(fn){const l=LockService.getScriptLock();l.waitLock(30000);try{return fn();}finally{l.releaseLock();}}
function seResponse_(fn){try{const out=fn();return out&&typeof out.getContent==='function'?out:jsonResponse(out);}catch(err){return jsonResponse({ok:false,error:String(err.message||err),commit_unknown:!!err.commit_unknown});}}
function seRead_(ss,name,required){const sh=ss.getSheetByName(name);if(!sh){if(required)throw Error('Falta hoja '+name);return {name,sh:null,head:[],rows:[],objects:[]};}const data=sh.getDataRange().getValues(),head=(data.shift()||[]).map(String),keys=head.map(seNorm_);if(new Set(keys).size!==keys.length)throw Error('Cabeceras duplicadas: '+name);const rows=data.map((values,i)=>({values,index:i+2}));return {name,sh,head,rows,objects:rows.map(r=>{const o={};head.forEach((h,i)=>o[h]=r.values[i]);return o;})};}
function seField_(table,key,required){const i=table.head.map(seNorm_).indexOf(seNorm_(key));if(i<0&&required)throw Error('Falta columna '+table.name+'.'+key);return i;}
function seObject_(table,row){const o={};table.head.forEach((h,i)=>o[h]=row.values[i]);return o;}
function seValues_(table,obj){const keys={};Object.keys(obj).forEach(k=>keys[seNorm_(k)]=obj[k]);return table.head.map(h=>keys[seNorm_(h)]===undefined?'':keys[seNorm_(h)]);}
function seCanonical_(obj){const r={};Object.keys(obj).forEach(k=>r[seNorm_(k)]=obj[k]);return r;}
function seGet_(obj,key){return seCanonical_(obj)[seNorm_(key)];}
function seLoad_(id){
 const ss=SpreadsheetApp.openById(CFG.SHEET_ID),v=seRead_(ss,'ventas',true),d=seRead_(ss,'ventas_detalle',true),c=seRead_(ss,'cobros',true),p=seRead_(ss,CFG.SH_PRODUCTS,true),m=seRead_(ss,CFG.SH_MOVES,true),r=seRead_(ss,'ventas_revisiones',false),a=seRead_(ss,'ventas_revision_movimientos',false);
 ['id_venta','total_neto','saldo_pendiente','estado','tipo_venta','fecha','updated_at','doc_url','descuento_porcentaje','descuento_venta_monto','ganancia_total'].forEach(k=>seField_(v,k,true));
 ['id_venta','linea','id_del_articulo','nombre','cantidad','costo_unitario','precio_sugerido','precio_unitario','descuento_unitario','subtotal','created_at','ganancia_unitaria','ganancia_extra_unitaria'].forEach(k=>seField_(d,k,true));
 ['id_pago','id_venta','monto','forma_pago','fecha','created_at','notas','usuario'].forEach(k=>seField_(c,k,true));
 ['id_del_articulo','nombre','cantidad','costo','precio_de_venta'].forEach(k=>seField_(p,k,true));
 ['id_movimiento','fecha','tipo','id_del_articulo','cantidad','motivo','usuario'].forEach(k=>seField_(m,k,true));
 if(r.sh&&JSON.stringify(r.head)!==JSON.stringify(SE_REV_HEAD))throw Error('Esquema incompatible de revisiones.');
 if(a.sh&&JSON.stringify(a.head)!==JSON.stringify(SE_LEDGER_HEAD))throw Error('Esquema incompatible del diario de revisiones.');
 const hits=v.rows.filter(x=>String(x.values[seField_(v,'id_venta')])===id);if(hits.length!==1)throw Error('Venta no encontrada o ID duplicado.');
 const vr=hits[0],sale=seObject_(v,vr),details=d.objects.filter(x=>String(seGet_(x,'id_venta'))===id),payments=c.objects.filter(x=>String(seGet_(x,'id_venta'))===id),revisions=r.objects.filter(x=>String(x.id_venta)===id&&Number(x.parte)===1);
 const revision=revisions.reduce((max,x)=>Math.max(max,Number(x.revision)),0);
 return {ss,v,d,c,p,m,r,a,vr,sale,details,payments,revisions,revision,token:seHash_({sale,details,payments,revision})};
}
/* Función pura: valida todos los importes y construye la siguiente versión. */
function sePlan_(s,b,ctx,now,revisionId){
 const old=s.sale,id=String(seGet_(old,'id_venta'));
 if(b.version_antes!==s.token)throw Error('La venta o sus pagos cambiaron. Recarga antes de guardar.');
 if(String(seGet_(old,'estado')).toUpperCase()==='ANULADA')throw Error('No se puede editar una venta anulada.');
 const reason=seText_(b.motivo,1000);if(reason.length<5)throw Error('Indica un motivo de al menos 5 caracteres.');
 const mode=String(b.tipo||'CORRECCION');if(!['CORRECCION','DEVOLUCION'].includes(mode))throw Error('Tipo de revisión inválido.');
 const source=b.items;if(!Array.isArray(source)||source.length>150)throw Error('Máximo 150 artículos.');
 const pct=seNumber_(b.descuento_porcentaje,'Descuento global',0,100);
 const oldMap=new Map(),qtyOld=new Map();s.details.forEach(it=>{const code=String(seGet_(it,'id_del_articulo'));const qty=seNumber_(seGet_(it,'cantidad'),'Cantidad histórica',0.001,1000000);qtyOld.set(code,(qtyOld.get(code)||0)+qty);if(oldMap.has(code))throw Error('Detalle histórico duplicado; requiere conciliación.');oldMap.set(code,it);});
 if(!s.details.length)throw Error('Venta sin detalle histórico; requiere conciliación.');
 const catalog=new Map();s.products.forEach(p=>{const code=String(seGet_(p,'id_del_articulo')||'').trim();if(!code)return;if(catalog.has(code))throw Error('Código de inventario duplicado: '+code);catalog.set(code,p);});
 const seen=new Set(),items=[];let sub=0,lineDiscount=0,profit=0;
 source.forEach((it,i)=>{
  const code=seText_(it.id_del_articulo,100),product=catalog.get(code),prev=oldMap.get(code);if(!product)throw Error('Producto no encontrado: '+code);if(seen.has(code))throw Error('Artículo duplicado: '+code);seen.add(code);
  const qty=seNumber_(it.cantidad,'Cantidad línea '+(i+1),0.001,1000000),unit=seRound_(seNumber_(it.precio_unitario,'Precio línea '+(i+1),0,100000000));
  const cost=seNumber_(prev?seGet_(prev,'costo_unitario'):seGet_(product,'costo'),'Costo',0,100000000),suggested=seNumber_(prev?seGet_(prev,'precio_sugerido'):seGet_(product,'precio_de_venta'),'Precio sugerido',0,100000000);
  const subtotal=seRound_(qty*unit),discount=seRound_(Math.max(0,suggested-unit)),gain=seRound_((unit-cost)*qty);sub=seRound_(sub+subtotal);lineDiscount=seRound_(lineDiscount+discount*qty);profit=seRound_(profit+gain);
  items.push({id_venta:id,linea:i+1,id_del_articulo:code,nombre:String(seGet_(product,'nombre')),cantidad:qty,costo_unitario:cost,precio_sugerido:suggested,precio_unitario:unit,descuento_unitario:discount,ganancia_extra_unitaria:seRound_(Math.max(0,unit-suggested)),ganancia_unitaria:gain,subtotal,created_at:now});
 });
 const globalDiscount=seRound_(sub*pct/100),total=seRound_(sub-globalDiscount);
 if(!Number.isSafeInteger(Math.round(total*100))||total>1000000000000)throw Error('Total fuera de rango.');
 const previousPaid=seRound_(Number(seGet_(old,'total_neto'))-Number(seGet_(old,'saldo_pendiente'))),ledgerPaid=seRound_(s.payments.reduce((sum,p)=>sum+Number(seGet_(p,'monto')||0),0));
 if(Math.abs(previousPaid-ledgerPaid)>0.02)throw Error('Los cobros no coinciden con el saldo histórico. Concilia la venta antes de editar.');
 const extra=seRound_(seNumber_(b.cobro_adicional==null?0:b.cobro_adicional,'Cobro adicional',0,1000000000000)),refund=seRound_(seNumber_(b.devolucion_monto==null?0:b.devolucion_monto,'Devolución',0,1000000000000));
 if(extra&&refund)throw Error('No mezcles cobro adicional y devolución en la misma revisión.');
 if(refund&&b.devolucion_confirmada!==true)throw Error('Confirma expresamente la entrega del dinero devuelto.');
 if(refund&&mode!=='DEVOLUCION')throw Error('Selecciona devolución real expresamente.');
 if(mode==='DEVOLUCION'&&!refund)throw Error('Indica el importe devuelto.');
 const forms=['efectivo','transferencia','tarjeta','cheque'];const newPayments=[];
 function pay(prefix,amount,form,note){if(!forms.includes(form))throw Error('Selecciona una forma de pago válida.');const x={id_pago:prefix+'-'+revisionId,id_venta:id,id_cliente:seGet_(old,'id_cliente')||'',fecha:now,monto:amount,forma_pago:form,usuario:ctx.email,notas:note+' | '+reason,created_at:now};newPayments.push(x);return x;}
 let correction=0;
 if(b.correccion_pago&&b.correccion_pago.id_pago){
  if(mode!=='CORRECCION')throw Error('La corrección de pago se hace como error de digitación.');
  const target=s.payments.find(p=>String(seGet_(p,'id_pago'))===String(b.correccion_pago.id_pago));
  if(!target||!(/^(PAG-|COB-)/.test(String(seGet_(target,'id_pago')))))throw Error('Pago original no encontrado.');
  const priorAdjust=s.payments.filter(p=>String(seGet_(p,'notas')||'').startsWith('CORRECCION_PAGO '+b.correccion_pago.id_pago+' |')).reduce((sum,p)=>sum+Number(seGet_(p,'monto')||0),0);
  const amount=seRound_(seNumber_(b.correccion_pago.nuevo_monto,'Monto correcto del pago',0,1000000000000));
  correction=seRound_(amount-Number(seGet_(target,'monto'))-priorAdjust);
  if(correction)pay('AJU',correction,String(seGet_(target,'forma_pago')||'').toLowerCase(),'CORRECCION_PAGO '+b.correccion_pago.id_pago);
 }
 if(extra)pay('COB',extra,String(b.cobro_forma||''),'COBRO_REVISION');
 if(refund)pay('DEV',-refund,String(b.devolucion_forma||''),'DEVOLUCION_REAL');
 const paid=seRound_(ledgerPaid+correction+extra-refund),balance=seRound_(total-paid);
 if(paid<0)throw Error('No puedes devolver más dinero del recibido.');
 if(balance<0)throw Error('El nuevo total es menor que lo pagado: registra la devolución real o corrige el pago digitado.');
 const state=items.length?(balance===0?'PAGADO':paid>0?'PARCIAL':'PENDIENTE'):'ANULADA';
 const oldType=String(seGet_(old,'tipo_venta')).toLowerCase();
 // Una venta a crédito sigue a crédito aunque ya esté pagada; evita recontabilizar abonos.
 const type=oldType==='contado'&&balance>0?(paid>0?'mixto':'credito'):oldType;
 const next={...old,total_bruto:sub,total_descuento:seRound_(lineDiscount+globalDiscount),descuento_porcentaje:pct,descuento_venta_monto:globalDiscount,total_neto:total,saldo_pendiente:balance,estado:state,tipo_venta:type,ganancia_total:seRound_(profit-globalDiscount),updated_at:now,doc_url:''};
 const stock=[],moves=[];const qtyNew=new Map(items.map(it=>[it.id_del_articulo,it.cantidad]));
 Array.from(new Set([...qtyOld.keys(),...qtyNew.keys()])).forEach(code=>{
  const p=catalog.get(code);if(!p)throw Error('No se puede revertir el producto eliminado del inventario: '+code);
  const before=seNumber_(seGet_(p,'cantidad'),'Existencia de '+code,0,1000000000),after=Math.round((before+(qtyOld.get(code)||0)-(qtyNew.get(code)||0))*1000)/1000;
  if(after<0)throw Error('Existencias insuficientes: '+code);stock.push({code,before,after});
 });
 function movement(it,kind,i){return {id_movimiento:'MOV-'+revisionId+'-'+kind+'-'+i,fecha:now,tipo:kind,id_del_articulo:String(seGet_(it,'id_del_articulo')),cantidad:Number(seGet_(it,'cantidad')),costo_unitario:Number(seGet_(it,'costo_unitario')),precio_unitario:Number(seGet_(it,'precio_unitario')),motivo:(kind==='ingreso'?'REVERSIÓN VENTA ':'VENTA REVISADA ')+id,observaciones:revisionId+' | '+reason,usuario:ctx.email,created_at:now};}
 s.details.forEach((it,i)=>moves.push(movement(it,'ingreso',i)));items.forEach((it,i)=>moves.push(movement(it,'salida',i)));
 const ledger=[];function account(date,concept,amount,form,cash){ledger.push({id_revision:revisionId,id_venta:id,fecha:date,concepto:concept,monto:seRound_(amount),forma_pago:form||'',afecta_caja:!!cash,usuario:ctx.email,motivo:reason});}
 // Reversión/reaplicación contable; no simula entregas ni recepciones de dinero.
 account(now,'REVERSIÓN_TOTAL',-Number(seGet_(old,'total_neto')),'',false);account(now,'REVERSIÓN_PAGOS_APLICADOS',-ledgerPaid,'',false);account(now,'REVERSIÓN_DEUDA',-Number(seGet_(old,'saldo_pendiente')),'',false);
 account(now,'NUEVO_TOTAL',total,'',false);account(now,'PAGOS_APLICADOS',paid,'',false);account(now,'NUEVA_DEUDA',balance,'',false);
 // Compensar la base histórica que los reportes heredados infieren desde ventas.
 const oldDate=seDate_(seGet_(old,'fecha'));
 if(oldType==='contado')account(oldDate,'BASE_CAJA_ORIGINAL',Number(seGet_(old,'total_neto')),'',true);
 if(type==='contado'&&state!=='ANULADA')account(oldDate,'BASE_CAJA_REVISADA',-total,'',true);
 s.payments.filter(p=>String(seGet_(p,'id_pago')).startsWith('PAG-')).forEach(p=>{
  const amount=Number(seGet_(p,'monto')),date=seDate_(seGet_(p,'created_at')||seGet_(p,'fecha'));
  if(['credito','mixto'].includes(oldType))account(date,'BASE_PAG_ORIGINAL',amount,'',true);
  if(['credito','mixto'].includes(type))account(date,'BASE_PAG_REVISADA',-amount,'',true);
 });
 newPayments.forEach(p=>{
  const cash=p.forma_pago==='efectivo';
  if(p.id_pago.startsWith('COB-')){if(!cash)account(now,'EXCLUIR_COBRO_NO_EFECTIVO',-p.monto,p.forma_pago,true);}
  else if(cash)account(now,p.id_pago.startsWith('DEV-')?'DEVOLUCION_EFECTIVO':'CORRECCION_EFECTIVO',p.monto,p.forma_pago,true);
 });
 const summary={id_venta:id,id_revision:revisionId,revision:s.revision+1,fecha:now,motivo:reason,tipo:mode,total_anterior:Number(seGet_(old,'total_neto')),total_neto:total,pagado_anterior:ledgerPaid,pagado:paid,saldo_anterior:Number(seGet_(old,'saldo_pendiente')),saldo_pendiente:balance,estado:state,cobro_adicional:extra,devolucion_monto:refund,correccion_pago:correction,doc_url:''};
 return {next,items,stock,moves,newPayments,ledger,summary};
}
function sePortable_(v){if(v instanceof Date)return Utilities.formatDate(v,Session.getScriptTimeZone()||'America/Guatemala',"yyyy-MM-dd'T'HH:mm:ss");if(Array.isArray(v))return v.map(sePortable_);if(v&&typeof v==='object'){const out={};Object.keys(v).forEach(k=>out[k]=sePortable_(v[k]));return out;}return v;}
function seState_(s){return sePortable_({sale:s.sale,details:s.details,payments:s.payments,revision:s.revision,timezone:Session.getScriptTimeZone()||'America/Guatemala'});}
function sePublic_(s){return {ok:true,venta:s.sale,detalle:s.details,pagos:s.payments,version_antes:s.token,revision:s.revision,historial:s.revisions.map(x=>({...JSON.parse(x.resumen_json),usuario:x.usuario,doc_url:x.doc_url||''})),comprobante_original:s.revisions.length?seGet_(seRevisionState_(s,s.revisions[0].id_revision).before.sale,'doc_url')||'':seGet_(s.sale,'doc_url')||''};}
function saleEditGet_(e){return seResponse_(()=>{seEnabled_();seAuth_(e);return seLocked_(()=>sePublic_(seLoad_(seText_(e.parameter.id_venta,100))));});}
function seBody_(e){return readBody_(e).data||{};}
function seBuildPlan_(s,b,ctx,id){return sePlan_({...s,products:s.p.objects},b,ctx,seNow_(),id);}
function saleEditPreview_(e){return seResponse_(()=>{seEnabled_();const ctx=seAuth_(e),b=seBody_(e);return seLocked_(()=>{const s=seLoad_(seText_(b.id_venta,100)),p=seBuildPlan_(s,b,ctx,'PREVIEW');return {ok:true,...p.summary,existencias:p.stock,version_antes:s.token};});});}
function seCell_(v){if(v==null||v==='')return {};if(v instanceof Date)return {userEnteredValue:{stringValue:Utilities.formatDate(v,Session.getScriptTimeZone()||'America/Guatemala',"yyyy-MM-dd'T'HH:mm:ss")}};return {userEnteredValue:{[typeof v==='number'?'numberValue':typeof v==='boolean'?'boolValue':'stringValue']:v}};}
function seRow_(values){return {values:values.map(seCell_)};}
function seAppend_(requests,table,objects){if(objects.length)requests.push({appendCells:{sheetId:table.sh.getSheetId(),rows:objects.map(x=>seRow_(seValues_(table,x))),fields:'userEnteredValue'}});}
function seSet_(requests,table,row,col,value){requests.push({updateCells:{start:{sheetId:table.sh.getSheetId(),rowIndex:row-1,columnIndex:col},rows:[seRow_([value])],fields:'userEnteredValue'}});}
function seNewTable_(s,requests,table,head,offset){if(table.sh)return table;const used=s.ss.getSheets().map(sh=>sh.getSheetId());let id=1900000000+offset;while(used.includes(id))id++;requests.push({addSheet:{properties:{sheetId:id,title:table.name,gridProperties:{rowCount:1000,columnCount:Math.max(head.length,26)}}}});requests.push({updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[seRow_(head)],fields:'userEnteredValue'}});return {...table,head,sh:{getSheetId:()=>id}};}
function seBatch_(requests){
 let res;try{res=UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(CFG.SHEET_ID)+':batchUpdate',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},payload:JSON.stringify({requests}),muteHttpExceptions:true});}catch(err){const failure=Error('No se pudo confirmar el guardado. Reintenta la misma solicitud.');failure.commit_unknown=true;throw failure;}
 const status=res.getResponseCode();if(status<200||status>=300){let msg='';try{msg=JSON.parse(res.getContentText()).error.message;}catch(_){}const failure=Error('No se pudo confirmar la revisión (Sheets API '+status+'). '+msg);failure.commit_unknown=status>=500;throw failure;}
}
function saleEditSave_(e){return seResponse_(()=>{seEnabled_();const ctx=seAuth_(e),b=seBody_(e);return seLocked_(()=>{
 const id=seText_(b.id_venta,100),request=seText_(b.request_id,100);if(!/^[a-zA-Z0-9_-]{16,100}$/.test(request))throw Error('request_id válido requerido.');
 const s=seLoad_(id),requestBody={...b};delete requestBody.token;delete requestBody.id_token;delete requestBody.credential;
 const hash=seHash_({email:ctx.email,body:requestBody}),previous=s.revisions.find(x=>x.request_id===request);
 if(previous){if(previous.usuario!==ctx.email||previous.request_hash!==hash)throw Error('request_id reutilizado con otros datos.');return {ok:true,...JSON.parse(previous.resumen_json),doc_url:previous.doc_url||'',duplicate:true};}
 const revisionId='REV-'+Utilities.getUuid(),plan=seBuildPlan_(s,b,ctx,revisionId),requests=[];
 const rev=seNewTable_(s,requests,s.r,SE_REV_HEAD,1),ledger=seNewTable_(s,requests,s.a,SE_LEDGER_HEAD,2);
 // Actualizar solamente campos modificados: conservar fechas, fórmulas y columnas ajenas.
 Object.keys(plan.next).forEach(k=>{const col=seField_(s.v,k);if(col>=0&&JSON.stringify(plan.next[k])!==JSON.stringify(s.sale[k]))seSet_(requests,s.v,s.vr.index,col,plan.next[k]);});
 s.d.rows.filter(r=>String(r.values[seField_(s.d,'id_venta')])===id).sort((a,b)=>b.index-a.index).forEach(r=>requests.push({deleteDimension:{range:{sheetId:s.d.sh.getSheetId(),dimension:'ROWS',startIndex:r.index-1,endIndex:r.index}}}));
 seAppend_(requests,s.d,plan.items);seAppend_(requests,s.c,plan.newPayments);seAppend_(requests,s.m,plan.moves);seAppend_(requests,ledger,plan.ledger);
 plan.stock.forEach(x=>{const pr=s.p.rows.find(r=>String(r.values[seField_(s.p,'id_del_articulo')])===x.code);seSet_(requests,s.p,pr.index,seField_(s.p,'cantidad',true),x.after);const update=seField_(s.p,'updated_at'),status=seField_(s.p,'status');if(update>=0)seSet_(requests,s.p,pr.index,update,plan.summary.fecha);if(status>=0)seSet_(requests,s.p,pr.index,status,x.after<=0?'sin_stock':'activo');});
 const before=JSON.stringify(seState_(s)),after=JSON.stringify(sePortable_({sale:plan.next,details:plan.items,payments:s.payments.concat(plan.newPayments),revision:plan.summary.revision})),parts=Math.max(Math.ceil(before.length/20000),Math.ceil(after.length/20000)),history=[];
 for(let i=0;i<parts;i++)history.push({id_revision:revisionId,id_venta:id,revision:plan.summary.revision,fecha:plan.summary.fecha,usuario:ctx.email,motivo:plan.summary.motivo,tipo:plan.summary.tipo,request_id:request,request_hash:hash,version_antes:s.token,parte:i+1,partes:parts,antes_json:before.slice(i*20000,(i+1)*20000),despues_json:after.slice(i*20000,(i+1)*20000),resumen_json:JSON.stringify(plan.summary),doc_url:''});
 seAppend_(requests,rev,history);
 // Un único commit atómico: si falla la red, reintentar el MISMO request_id, nunca uno nuevo.
 seBatch_(requests);return {ok:true,...plan.summary};
 });});}
function seRevisionState_(s,revisionId){const rows=s.r.objects.filter(r=>r.id_venta===String(seGet_(s.sale,'id_venta'))&&r.id_revision===revisionId).sort((a,b)=>Number(a.parte)-Number(b.parte));if(!rows.length||rows.length!==Number(rows[0].partes))throw Error('Revisión incompleta o inexistente.');return {first:rows[0],before:JSON.parse(rows.map(x=>x.antes_json).join('')),after:JSON.parse(rows.map(x=>x.despues_json).join(''))};}
function saleEditHistory_(e){return seResponse_(()=>{seEnabled_();seAuth_(e);return seLocked_(()=>{const s=seLoad_(seText_(e.parameter.id_venta,100));return {ok:true,...seRevisionState_(s,seText_(e.parameter.id_revision,100))};});});}
function saleEditReceipt_(e){return seResponse_(()=>{seEnabled_();const ctx=seAuth_(e),b=seBody_(e);return seLocked_(()=>{
 const s=seLoad_(seText_(b.id_venta,100)),revision=seRevisionState_(s,seText_(b.id_revision,100));if(revision.first.doc_url)return {ok:true,doc_url:revision.first.doc_url};
 const q=revision.after.sale,summary=JSON.parse(revision.first.resumen_json),info={...q,id_venta:String(seGet_(q,'id_venta'))+' / REVISION '+revision.first.revision,fecha:seDate_(seGet_(q,'fecha')),fecha_hora:revision.first.fecha,usuario:ctx.email,pago_inicial:summary.pagado,total_en_letras:numeroEnLetrasQuetzales_(q.total_neto)};
 const url=generateVentaReceipt_(info,revision.after.details);if(!url)throw Error('Revisión guardada; no se pudo generar PDF. Reintenta solo el comprobante.');
 const requests=[];s.r.rows.forEach(r=>{if(r.values[seField_(s.r,'id_revision')]===revision.first.id_revision)seSet_(requests,s.r,r.index,seField_(s.r,'doc_url'),url);});
 if(s.revision===Number(revision.first.revision))seSet_(requests,s.v,s.vr.index,seField_(s.v,'doc_url'),url);seBatch_(requests);return {ok:true,doc_url:url};
 });});}
/* Caja: suma solo compensaciones explícitas; las reversiones contables nunca son efectivo. */
function saleEditCashAdjustment_(date){const ss=SpreadsheetApp.openById(CFG.SHEET_ID),t=seRead_(ss,'ventas_revision_movimientos',false);return seRound_(t.objects.filter(r=>(r.afecta_caja===true||r.afecta_caja==='TRUE')&&seDate_(r.fecha)===date).reduce((sum,r)=>sum+Number(r.monto||0),0));}
function saleEditHasHistory_(id){const ss=SpreadsheetApp.openById(CFG.SHEET_ID),t=seRead_(ss,'ventas_revisiones',false);return t.objects.some(r=>String(r.id_venta)===String(id));}
