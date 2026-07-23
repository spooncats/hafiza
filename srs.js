/* ===========================================================
   Hafıza — shared learning-progress engine
   Loaded by index.html (flashcards), game.html (practice games)
   and warmup.html (warm-up) so a mistake made on any one of
   them shows up as "due" / "weak" on the others too, instead
   of each page tracking mistakes in its own silo.
   =========================================================== */
(function(global){
"use strict";

const KEY="hafiza_progress_v2";
const LEGACY_KEY="hafiza_tr_v3";     // old index.html-only SM-2 store
const DAY=864e5;
const LEECH_AT=4;

/* Stable id for a deck card: domain+Turkish text. Survives the
   DECK array being reordered or extended, unlike an array index
   (which the old store keyed on). */
function cardId(c){
  return (c.d||"")+"‖"+(c.tr||c.full||c.en||"");
}

function blankCard(){
  return{ease:2.5,interval:0,reps:0,due:0,seen:false,lapses:0,leech:false,gHits:0};
}
function blankStats(){
  return{overall:{seen:0,correct:0},byDomain:{},streak:{last:null,count:0}};
}

function load(){
  let raw=null;try{raw=JSON.parse(localStorage.getItem(KEY));}catch(e){}
  const store=raw||{};
  if(!store.cards)store.cards={};
  if(!store.stats)store.stats=blankStats();
  if(!store.stats.byDomain)store.stats.byDomain={};
  if(!store.stats.overall)store.stats.overall={seen:0,correct:0};
  if(!store.stats.streak)store.stats.streak={last:null,count:0};
  return store;
}
function save(store){try{localStorage.setItem(KEY,JSON.stringify(store));}catch(e){}}

/* One-time pull of the old index-keyed flashcard progress into
   the new id-keyed store. Needs the *full*, correctly-ordered
   DECK array to map old indices back to a word — only call this
   with the real deck, never a filtered subset. Safe to call
   repeatedly: it's a no-op once the legacy key is gone. */
function migrateLegacy(store,DECK){
  if(!DECK||!DECK.length)return store;
  let old=null;try{old=JSON.parse(localStorage.getItem(LEGACY_KEY));}catch(e){}
  if(!old||!old.cards)return store;
  DECK.forEach((c,i)=>{
    const oc=old.cards[i];
    if(!oc)return;
    const id=cardId(c);
    if(!store.cards[id])store.cards[id]=blankCard();
    const rec=store.cards[id];
    ["ease","interval","reps","due","seen","lapses","leech"].forEach(k=>{
      if(oc[k]!==undefined)rec[k]=oc[k];
    });
  });
  save(store);
  try{localStorage.removeItem(LEGACY_KEY);}catch(e){}
  return store;
}

/* Load + migrate in one call. Safe from any page; pass the full
   DECK when you have it so legacy progress gets pulled in. */
function init(DECK){
  const store=load();
  migrateLegacy(store,DECK);
  return store;
}

function getRecord(store,card){
  const id=cardId(card);
  if(!store.cards[id])store.cards[id]=blankCard();
  const rec=store.cards[id];
  if(rec.lapses===undefined)rec.lapses=0;
  if(rec.leech===undefined)rec.leech=false;
  if(rec.gHits===undefined)rec.gHits=0;
  return rec;
}

function localDate(d){return d.toLocaleDateString("en-CA");} // YYYY-MM-DD, local time
function touchStreak(stats){
  const today=localDate(new Date());
  if(stats.streak.last===today)return;
  const yesterday=localDate(new Date(Date.now()-DAY));
  stats.streak.count=(stats.streak.last===yesterday)?stats.streak.count+1:1;
  stats.streak.last=today;
}
function recordStat(store,domain,ok){
  const s=store.stats;
  s.overall.seen++;if(ok)s.overall.correct++;
  if(domain){
    if(!s.byDomain[domain])s.byDomain[domain]={seen:0,correct:0};
    s.byDomain[domain].seen++;if(ok)s.byDomain[domain].correct++;
  }
  touchStreak(s);
}

/* ---- flashcards: full SM-2-lite grade. q: 0 again, 1 hard, 2 good, 3 easy ---- */
function gradeFlashcard(store,card,q){
  const c=getRecord(store,card);c.seen=true;
  if(q===0){
    c.lapses++;                                 // a miss = a lapse
    if(c.lapses>=LEECH_AT)c.leech=true;          // flag chronic failures
    c.reps=0;c.interval=0;c.due=Date.now()+(1/24)*DAY; // resurface ~1h
    c.gHits=0;
  }else{
    c.reps++;
    if(c.reps===1)c.interval=1;
    else if(c.reps===2)c.interval=q===3?6:3;
    else c.interval=Math.round(c.interval*(q===1?1.25:q===3?c.ease+0.15:c.ease));
    c.ease=Math.max(1.3,c.ease+(q===3?0.1:q===1?-0.15:0));
    c.due=Date.now()+c.interval*DAY;
    if(c.leech&&q>=2&&c.reps>=2)c.leech=false;   // recovered → clear flag
  }
  recordStat(store,card.d,q>0);
  save(store);
}

/* ---- games / warm-up: a lighter right/wrong signal that still moves
   the same lapses/leech/due fields the flashcards read from, so a word
   you keep missing in a game surfaces as due (and eventually a leech)
   in the flashcards too — and vice versa. A single wrong tap in a
   multiple-choice game is a weaker signal than a graded flashcard
   recall, so recovery requires a small streak of game-correct answers
   (gHits) rather than a single hit. */
function recordGameAnswer(store,card,ok){
  const c=getRecord(store,card);c.seen=true;
  if(ok){
    c.gHits++;
    if(c.leech&&c.gHits>=3){c.leech=false;c.lapses=Math.max(0,c.lapses-1);c.gHits=0;}
  }else{
    c.gHits=0;
    c.lapses++;
    if(c.lapses>=LEECH_AT)c.leech=true;
    const soon=Date.now()+(1/24)*DAY;            // resurface soon in flashcards too
    c.due=c.due?Math.min(c.due,soon):soon;
  }
  recordStat(store,card.d,ok);
  save(store);
}

function isWeak(rec){return!!(rec.leech||rec.lapses>=2);}

function resetProgress(){
  try{localStorage.removeItem(KEY);}catch(e){}
  try{localStorage.removeItem(LEGACY_KEY);}catch(e){}
}

global.HafizaSRS={
  cardId,init,load,save,getRecord,
  gradeFlashcard,recordGameAnswer,isWeak,
  resetProgress,
  LEECH_AT
};
})(window);
