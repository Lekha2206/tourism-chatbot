const $ = id => document.getElementById(id);
const SYSTEM = `You are Wanderly, a friendly and knowledgeable tourism assistant. Help with destinations, itineraries, best seasons, budgets, transport, accommodation, local food, culture, safety and packing. Give practical, well-organised answers using short headings and bullet points. If asked something unrelated to travel or tourism, politely steer the conversation back to travel. Be honest when unsure and suggest checking official sources for visas, prices and opening hours.`;
let history = [];
let busy = false;
const FILE = window.WANDERLY_CONFIG || {};
const cfg = {
  key: localStorage.getItem("wk") || FILE.apiKey || "",
  model: localStorage.getItem("wm") || FILE.model || "gemini-3.5-flash-lite"
};

function esc(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
function inline(s){return esc(s).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>")}
function md(text){
  let out="",list=null;
  const close=()=>{if(list){out+=`</${list}>`;list=null}};
  for(const raw of text.split("\n")){
    const l=raw.trim();
    let m;
    if(!l){close();continue}
    if((m=l.match(/^#{1,4}\s+(.*)/))){close();out+=`<h4>${inline(m[1])}</h4>`}
    else if((m=l.match(/^[-*•]\s+(.*)/))){if(list!=="ul"){close();out+="<ul>";list="ul"}out+=`<li>${inline(m[1])}</li>`}
    else if((m=l.match(/^\d+[.)]\s+(.*)/))){if(list!=="ol"){close();out+="<ol>";list="ol"}out+=`<li>${inline(m[1])}</li>`}
    else{close();out+=`<p>${inline(l)}</p>`}
  }
  close();return out;
}
function add(role,html,cls=""){
  const d=document.createElement("div");
  d.className=`msg ${role} ${cls}`;
  d.innerHTML=html;
  $("messages").appendChild(d);
  $("messages").scrollTop=$("messages").scrollHeight;
  return d;
}
function status(){$("status").textContent=cfg.key?"Connected: AI mode":"Offline demo mode (no API key)"}
function welcome(){
  history=[];$("messages").innerHTML="";
  add("bot","<p>Hi, I'm Wanderly. Tell me where you want to go, how long you have and your budget, and I'll help plan the trip.</p>");
}

const DEMO = [
 [/jaipur/,"### Jaipur in 3 days\n- **Day 1:** Amber Fort, Jal Mahal, Hawa Mahal\n- **Day 2:** City Palace, Jantar Mantar, Johari Bazaar shopping\n- **Day 3:** Nahargarh Fort sunrise, Albert Hall Museum\n\nBudget tip: use auto-rickshaws and eat at local thalis. Best season is October to March."],
 [/kerala/,"### Kerala highlights\n- **Munnar:** tea gardens and cool hills\n- **Alleppey:** houseboat on the backwaters\n- **Kochi:** Fort Kochi, Chinese fishing nets\n\nBest time: October to March. Monsoon (June to August) suits Ayurveda retreats."],
 [/paris/,"### 5 days in Paris\n- **Day 1:** Eiffel Tower, Seine cruise\n- **Day 2:** Louvre and Tuileries\n- **Day 3:** Montmartre and Sacré-Cœur\n- **Day 4:** Versailles day trip\n- **Day 5:** Le Marais, Notre-Dame area, cafés"],
 [/himalaya|pack/,"### Packing for the Himalayas in winter\n- Thermal base layers and a down jacket\n- Waterproof boots, wool socks, gloves and cap\n- Sunscreen, sunglasses, lip balm\n- Power bank, first-aid kit, altitude sickness tablets (ask a doctor)"],
 [/mysuru|mysore|food/,"### Food in Mysuru\n- **Mysore Pak** (the original sweet)\n- **Masala dosa** and idli-vada at local tiffin rooms\n- **Filter coffee** and Mylari dosa\n\nVisit Devaraja Market for fruit, flowers and snacks."]
];
function demoReply(q){
  const t=q.toLowerCase();
  for(const [re,a] of DEMO) if(re.test(t)) return a+"\n\n*Demo mode: add an API key in Settings for full AI answers.*";
  return "I'm in offline demo mode, so I only know a few sample topics (Jaipur, Kerala, Paris, Himalayas, Mysuru food). Add an API key in **Settings** to ask about any destination.";
}

async function aiReply(){
  const url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(cfg.model)+":generateContent";
  const body=JSON.stringify({
    systemInstruction:{parts:[{text:SYSTEM}]},
    contents:history.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),
    generationConfig:{maxOutputTokens:1500}
  });
  let data,r;
  for(let attempt=0;attempt<4;attempt++){
    r=await fetch(url,{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":cfg.key},body});
    data=await r.json();
    if(r.ok) break;
    if(r.status!==503&&r.status!==429) break;
    await new Promise(res=>setTimeout(res,2000*(attempt+1)));
  }
  if(!r.ok){
    const e=new Error(data?.error?.message||("Request failed ("+r.status+")"));
    e.busy=(r.status===503||r.status===429);
    throw e;
  }
  const parts=data?.candidates?.[0]?.content?.parts;
  if(!parts) throw new Error("The model returned no text (it may have been blocked). Try rephrasing.");
  return parts.map(p=>p.text||"").join("\n");
}

async function send(text){
  text=text.trim();
  if(!text||busy) return;
  busy=true;$("send").disabled=true;
  add("user",esc(text));
  history.push({role:"user",content:text});
  $("input").value="";$("input").style.height="auto";
  const wait=add("bot",'<span class="dots"><span></span><span></span><span></span></span>');
  try{
    let reply;
    if(cfg.key) reply=await aiReply();
    else {await new Promise(r=>setTimeout(r,700));reply=demoReply(text)}
    history.push({role:"assistant",content:reply});
    wait.innerHTML=md(reply);
  }catch(e){
    history.pop();
    wait.className="msg bot err";
    wait.innerHTML="<p><strong>Couldn't get a reply.</strong> "+esc(e.message)+"</p><p>"+(e.busy?"The model is busy. Wait a few seconds and try again, or change the model in Settings.":"Check your API key and internet connection in Settings.")+"</p>";
  }
  busy=false;$("send").disabled=false;
  $("messages").scrollTop=$("messages").scrollHeight;
  $("input").focus();
}

$("form").addEventListener("submit",e=>{e.preventDefault();send($("input").value)});
$("input").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send($("input").value)}});
$("input").addEventListener("input",e=>{e.target.style.height="auto";e.target.style.height=e.target.scrollHeight+"px"});
document.querySelectorAll(".chip").forEach(c=>c.addEventListener("click",()=>{$("rail").classList.remove("open");send(c.dataset.q)}));
$("clearChat").onclick=welcome;
$("menu").onclick=()=>$("rail").classList.toggle("open");
$("openSettings").onclick=()=>{$("apiKey").value=cfg.key;$("model").value=cfg.model;$("settings").showModal()};
$("closeSettings").onclick=()=>$("settings").close();
$("settingsForm").addEventListener("submit",()=>{
  cfg.key=$("apiKey").value.trim();cfg.model=$("model").value.trim()||"gemini-3.5-flash-lite";
  localStorage.setItem("wk",cfg.key);localStorage.setItem("wm",cfg.model);status();
});
status();welcome();
