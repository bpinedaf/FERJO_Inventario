/* SOLO TEST: diagnóstico de esquema y acceso API, sin cambios comerciales. */
function testEdicionDiagnostico(){
 if(CFG.SHEET_ID!=='1IpMHS_4jtmOSFr_J-TCUxuc_86snAdOB3gq4oXSphwo')throw Error('Solo TEST');
 const ss=SpreadsheetApp.openById(CFG.SHEET_ID);
 const tables=['ventas','ventas_detalle','cobros',CFG.SH_PRODUCTS,CFG.SH_MOVES];
 Logger.log(JSON.stringify(tables.map(name=>{const t=seRead_(ss,name,true);return {name,head:t.head,rows:t.rows.length};})));
 const v=seRead_(ss,'ventas',true);const id=v.objects.map(x=>String(seGet_(x,'id_venta'))).find(x=>x);
 if(id){const s=seLoad_(id);Logger.log(JSON.stringify({schema_ok:true,revision:s.revision,items:s.details.length,payments:s.payments.length}));}
 const res=UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/'+CFG.SHEET_ID+'?fields=spreadsheetId',{headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});
 if(res.getResponseCode()!==200)throw Error(res.getContentText());Logger.log('SHEETS_API_OK');
 Logger.log('DIAGNOSTICO_COMPLETO');
}

/* Reanudar fixture sintético de la validación real, una fase por ejecución. */
function testEdicionContinuar(){
 if(CFG.SHEET_ID!=='1IpMHS_4jtmOSFr_J-TCUxuc_86snAdOB3gq4oXSphwo'||ScriptApp.getScriptId()!=='1BctTZNDIhV_Js7IbbQEu-5v7g5sxBC0dYRROkNCpGZYgq9btMOZqTAzr')throw Error('Solo TEST');
 const props=PropertiesService.getScriptProperties(),phase=Number(props.getProperty('SE_TEST_PHASE')||0),id='VTA-SE-TEST-1796316846875',real=requireAuth_,flag=props.getProperty('FERJO_SALES_EDIT_ENABLED');
 function ok(r){r=JSON.parse(r.getContent());if(!r.ok)throw Error(r.error);return r;}
 function invoke(path,b){return ok(doPost({parameter:{path},postData:{contents:JSON.stringify(b),type:'text/plain'}}));}
 try{
 props.setProperty('FERJO_SALES_EDIT_ENABLED','true');requireAuth_=()=>({email:'bpinedaf.apps@gmail.com',roles:['ventas']});const s=seLoad_(id),code=String(seGet_(s.details[0],'id_del_articulo'));console.log(JSON.stringify({phase,revision:s.revision,historyRows:s.r.rows.length}));
 const b={id_venta:id,version_antes:s.token,request_id:Utilities.getUuid(),motivo:'TEST automatizado de edicion sin operacion comercial',tipo:'CORRECCION',descuento_porcentaje:0,items:[{id_del_articulo:code,cantidad:4,precio_unitario:50}]};
 if(phase===0){const h=s.revisions[0];if(!h)throw Error('No se ve historial confirmado');const original={id_venta:id,version_antes:h.version_antes,request_id:h.request_id,motivo:b.motivo,tipo:'CORRECCION',descuento_porcentaje:0,items:[{id_del_articulo:code,cantidad:3,precio_unitario:50}],cobro_adicional:50,cobro_forma:'efectivo'};if(!invoke('sale_edit_save',original).duplicate)throw Error('Reintento no idempotente');console.log('PASS REINTENTO ENTRE EJECUCIONES');const r=invoke('sale_edit_save',b);if(r.saldo_pendiente!==50)throw Error('Saldo incorrecto');console.log('PASS AMPLIACION SIN COBRO SALDO 50');}
 if(phase===1){if(s.revision!==2)throw Error('Revisión 2 no persistida');b.items[0].cantidad=2;b.tipo='DEVOLUCION';b.devolucion_monto=50;b.devolucion_forma='efectivo';b.devolucion_confirmada=true;const r=invoke('sale_edit_save',b);if(r.saldo_pendiente!==0||r.pagado!==100)throw Error('Devolución incorrecta');console.log('PASS DEVOLUCION SALDO 0 PAGADO 100');}
 if(phase===2){if(s.revision!==3)throw Error('Historial incompleto');const p=s.p.objects.find(p=>String(seGet_(p,'id_del_articulo'))===code);if(Number(seGet_(p,'cantidad'))!==20)throw Error('Stock incorrecto');const day=seDate_(seNow_()),comp=s.a.objects.filter(x=>x.id_venta===id&&(x.afecta_caja===true||x.afecta_caja==='TRUE')&&seDate_(x.fecha)===day).reduce((n,x)=>n+Number(x.monto),0),cob=s.payments.filter(x=>String(seGet_(x,'id_pago')).startsWith('COB-')&&seDate_(seGet_(x,'fecha'))===day).reduce((n,x)=>n+Number(seGet_(x,'monto')),0);if(Math.abs(comp+cob)>0.01)throw Error('Caja no netea');console.log('PASS STOCK 20, HISTORIAL 3, COBRO +50 Y DEVOLUCION -50');requireAuth_=()=>({email:'bpinedaf.apps@gmail.com',roles:['admin']});console.log('TEST_CAJA '+JSON.stringify(ok(dailyCashReport_({parameter:{fecha:day}}))));requireAuth_=()=>({email:'bpinedaf.apps@gmail.com',roles:['ventas']});const pdf=invoke('sale_edit_receipt',{id_venta:id,id_revision:s.revisions[s.revisions.length-1].id_revision});console.log('TEST_PDF '+pdf.doc_url);}
 props.setProperty('SE_TEST_PHASE',String(phase+1));console.log('PASS FASE '+phase);
 }finally{requireAuth_=real;if(flag==null)props.deleteProperty('FERJO_SALES_EDIT_ENABLED');else props.setProperty('FERJO_SALES_EDIT_ENABLED',flag);}
}
function habilitarEdicionTest(){if(CFG.SHEET_ID!=='1IpMHS_4jtmOSFr_J-TCUxuc_86snAdOB3gq4oXSphwo'||ScriptApp.getScriptId()!=='1BctTZNDIhV_Js7IbbQEu-5v7g5sxBC0dYRROkNCpGZYgq9btMOZqTAzr')throw Error('Solo TEST');PropertiesService.getScriptProperties().setProperty('FERJO_SALES_EDIT_ENABLED','true');console.log('EDICION_TEST_HABILITADA');}
