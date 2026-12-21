function writer(rev,write,report){
 let pending=null,job=null;
 function flush(){
   if(job)return job;
   job=Promise.resolve().then(async()=>{
     try{
       while(pending!==null){
         const snapshot=pending;
         rev=await write(rev,snapshot);
         if(snapshot===pending)pending=null;
       }
     }catch(e){
       job=null;
       report("ذخیره نشد • تلاش دوباره",e);
       throw e
     }
     job=null;
     report(null);
   });
   return job;
 }
 return {push(body){pending=body;report("در حال ذخیره…");flush().catch(()=>{})},flush,
 async drain(){while(job||pending!==null)await flush()}}
}
if(typeof module!=="undefined")module.exports=writer;
