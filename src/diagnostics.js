import{supabase}from'./data.js'
let lastSent=0
function safeMessage(value){return String(value||'Erreur inconnue').replace(/https?:\/\/\S+/gi,'[url]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]').replace(/(sbp_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)/g,'[secret]').slice(0,500)}
async function report(code,message){if(!supabase||Date.now()-lastSent<15000)return;lastSent=Date.now();try{const{data}=await supabase.auth.getSession();if(!data.session)return;await supabase.rpc('report_client_diagnostic',{p_area:'application',p_code:String(code).slice(0,100),p_message:safeMessage(message)})}catch{/* Les diagnostics ne doivent jamais gêner l’application. */}}
window.addEventListener('error',event=>{report('window_error',event.message||event.error?.name)})
window.addEventListener('unhandledrejection',event=>{report('unhandled_rejection',event.reason?.message||event.reason)})
