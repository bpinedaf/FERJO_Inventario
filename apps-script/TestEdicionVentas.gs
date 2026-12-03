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
