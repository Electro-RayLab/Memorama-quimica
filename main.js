// Memorama Tabla Periódica — Juego completo (sin frameworks)
import { sfx } from './sfx.js';
import { sparkBurst, smokePuff } from './vfx.js';

/* ==================== Configuración ==================== */
export const GameConfig = {
  baseMana: 5,
  teamsDefault: [
    { id: 1, name: 'Equipo 1', mana: 5, elixir: 0, alive: true },
    { id: 2, name: 'Equipo 2', mana: 5, elixir: 0, alive: true },
    { id: 3, name: 'Equipo 3', mana: 5, elixir: 0, alive: true },
    { id: 4, name: 'Equipo 4', mana: 5, elixir: 0, alive: true },
    { id: 5, name: 'Equipo 5', mana: 5, elixir: 0, alive: true }
  ],
  rounds: [
    { index: 1, flashIntervalMs: 1200, parallelCards: 1, manaPenalty: 1, timePerQuestion: 20 },
    { index: 2, flashIntervalMs: 900,  parallelCards: 2, manaPenalty: 2, timePerQuestion: 18 },
    { index: 3, flashIntervalMs: 700,  parallelCards: 2, manaPenalty: 3, timePerQuestion: 16 },
    { index: 4, flashIntervalMs: 550,  parallelCards: 3, manaPenalty: 4, timePerQuestion: 14 }
  ],
  questionsPerRound: 3,
  finalBattle: { flashIntervalMs: 350, parallelCards: 3, manaPenalty: 4, timePerQuestion: 10, questions: 6 }
};

/* ==================== Utilidades DOM ==================== */
const $  = (sel, root=document) => root.querySelector(sel);
const $$ = (sel, root=document) => [...root.querySelectorAll(sel)];

const dom = {
  lblState: $('#lblState'),
  lblRound: $('#lblRound'),
  lblTimer: $('#lblTimer'),
  timerBar: $('#timerBar'),
  stage:    $('#stage'),
  board:    $('#scoreboard'),
  narrator: $('#narrator'),
  narratorAvatar: $('#narratorAvatar'),
  narratorLine:   $('#narratorLine'),
  btnStart:  $('#btnStart'),
  btnPause:  $('#btnPause'),
  btnNext:   $('#btnNext'),
  btnRepeat: $('#btnRepeat'),
  btnSkip:   $('#btnSkip'),
  btnSpin:   $('#btnSpin'),
  btnMute:   $('#btnMute'),
  btnSettings: $('#btnSettings'),
  btnBank:     $('#btnBank'),
  dlgSettings: $('#dlgSettings'),
  dlgBank:     $('#dlgBank'),
  inpMana:     $('#inpMana'),
  inpTeamNames: $('#inpTeamNames'),
  btnSaveSettings: $('#btnSaveSettings'),
  inpBank:     $('#inpBank'),
  btnExport:   $('#btnExport'),
  btnImport:   $('#btnImport'),
};

function setStateLabel(name){ dom.lblState.textContent = name; }
function setRoundLabel(n){ dom.lblRound.textContent = n; }
function setTimerLabel(s){ dom.lblTimer.textContent = String(s).padStart(2,'0'); }
function showTimerBar(on){ dom.timerBar.style.display = on? 'block':'none'; }

function clearStage(){ dom.stage.querySelectorAll('.ephemeral, .card, .flash-layer, .roulette').forEach(el=>el.remove()); }

/* ==================== Data ==================== */
async function loadJSON(path){
  const res = await fetch(path);
  if(!res.ok) throw new Error('HTTP '+res.status+' '+path);
  return await res.json();
}

async function ensureBanks(){
  if(!localStorage.getItem('elementsBank')){
    try {
      const els = await loadJSON('./data/elements.json');
      localStorage.setItem('elementsBank', JSON.stringify(els));
    } catch(e){ console.warn('No se pudo cargar data/elements.json', e); }
  }
  if(!localStorage.getItem('narratorsBank')){
    try {
      const narr = await loadJSON('./data/narrators.json');
      localStorage.setItem('narratorsBank', JSON.stringify(narr));
    } catch(e){ console.warn('No se pudo cargar data/narrators.json', e); }
  }
}

function getElements(){ try {return JSON.parse(localStorage.getItem('elementsBank'))||[]} catch{return []} }
function setElements(arr){ localStorage.setItem('elementsBank', JSON.stringify(arr)); }
function getNarrators(){ try {return JSON.parse(localStorage.getItem('narratorsBank'))||[]} catch{return []} }

/* ==================== Estado global ==================== */
const States = {
  LOBBY: 'lobby',
  ROUND_INTRO: 'roundIntro',
  MASTER_CARD: 'masterCard',
  FLASH_CARDS: 'flashCards',
  PICK_TEAM: 'pickTeam',
  QUESTION: 'question',
  RESOLVE: 'resolve',
  ELIM_CHECK: 'eliminateCheck',
  FINAL_BATTLE: 'finalBattle',
  PODIUM: 'podium'
};

class StateMachine{
  constructor(){ this.states = new Map(); this.current = null; this.ctx = null; }
  use(ctx){ this.ctx = ctx; return this; }
  register(name, hooks){ this.states.set(name, hooks); return this; }
  async go(name, payload){
    // limpieza
    if(this.current && this.states.get(this.current)?.exit){
      await this.states.get(this.current).exit(this.ctx);
    }
    this.current = name;
    setStateLabel(name);
    if(this.states.get(name)?.enter){
      await this.states.get(name).enter(this.ctx, payload);
    }
  }
}

const ctx = {
  elements: [],
  narrators: [],
  narratorIdx: 0,
  teams: [],
  roundIndex: 1,
  timer: null,
  timeLeft: 0,
  pickedTeamId: null,
  currentElement: null,
  qCountThisRound: 0,
  paused: false,
  mute: localStorage.getItem('memorama_mute')==='1'
};

/* ==================== Narrador ==================== */
function pickNarratorLine(kind='intro'){
  if(!ctx.narrators.length) return null;
  const n = ctx.narrators[ctx.narratorIdx % ctx.narrators.length];
  const arr = n.lines?.[kind] || [];
  if(!arr.length) return null;
  return { narrator: n, text: arr[Math.floor(Math.random()*arr.length)] };
}
function renderNarrator(kind='intro'){
  const pick = pickNarratorLine(kind);
  if(!pick) return;
  dom.narratorAvatar.src = pick.narrator.avatar;
  dom.narratorLine.textContent = pick.text;
}

/* ==================== Marcador ==================== */
function aliveTeams(){ return ctx.teams.filter(t=>t.alive); }
function teamById(id){ return ctx.teams.find(t=>t.id===id); }

function renderBoard(){
  const sorted = [...ctx.teams].sort((a,b)=> b.elixir - a.elixir || a.id - b.id);
  dom.board.innerHTML = sorted.map(t=>{
    const elixirPct = Math.min(100, (t.elixir % 100));
    const manaPct = Math.max(0, Math.min(100, (t.mana / Math.max(1, GameConfig.baseMana)) * 100));
    return `
      <article class="team ${t.alive?'':'ko'}" data-team="${t.id}">
        <div class="row"><strong contenteditable="true" onblur="this.dispatchEvent(new CustomEvent('rename-team',{bubbles:true}))">${t.name}</strong><span>${t.elixir} ⚗️</span></div>
        <div class="bar"><i style="width:${elixirPct}%"></i></div>
        <div class="row" style="margin-top:4px"><span>Maná</span><span>${t.mana} ❤️</span></div>
        <div class="bar mana"><i style="width:${manaPct}%"></i></div>
      </article>`;
  }).join('');
  dom.board.querySelectorAll('[contenteditable]').forEach((el,idx)=>{
    el.addEventListener('rename-team', (e)=>{
      const card = el.closest('.team');
      const id = Number(card.dataset.team);
      const t = teamById(id); if(t){ t.name = el.textContent.trim() || t.name; }
    });
  });
}

/* ==================== Efectos ==================== */
function vfxOnTeam(teamId, good=true){
  const card = dom.board.querySelector(`.team[data-team="${teamId}"]`);
  if(!card) return;
  if(good) sparkBurst(card, 14);
  else smokePuff(card);
}

/* ==================== Ruleta ==================== */
function spinRouletteVisual(teams){
  return new Promise(resolve=>{
    clearStage();
    const wrap = document.createElement('div');
    wrap.className = 'roulette';
    wrap.innerHTML = `<div class="pointer"></div><div class="wheel"></div>`;
    dom.stage.appendChild(wrap);
    const wheel = wrap.querySelector('.wheel');

    const n = teams.length;
    for(let i=0;i<n;i++){
      const slice = document.createElement('div');
      slice.className = 'slice';
      const ang = (360 / n) * i;
      slice.style.transform = `rotate(${ang}deg)`;
      slice.innerHTML = `<div style="transform:rotate(${-ang}deg);text-align:center;">${teams[i].name}</div>`;
      slice.style.background = i%2? '#0d1a44' : '#13235c';
      wheel.appendChild(slice);
    }
    // Animación de giro simple
    const winner = teams[Math.floor(Math.random()*n)];
    // Girar 3 vueltas + offset al ganador
    const targetIndex = teams.findIndex(t=>t.id===winner.id);
    const sliceAngle = 360 / n;
    const offset = targetIndex * sliceAngle + sliceAngle/2; // que apunte al centro del slice
    const totalTurns = 360*3 + offset + (Math.random()*sliceAngle - sliceAngle/2);
    let start = null;
    const duration = 2400;
    function easeOutCubic(t){ return 1 - Math.pow(1 - t, 3); }
    function frame(ts){
      if(!start) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      const eased = easeOutCubic(p);
      wheel.style.transform = `rotate(${eased * totalTurns}deg)`;
      if(p<1) requestAnimationFrame(frame);
      else {
        const note = document.createElement('div');
        note.className = 'card ephemeral';
        note.style.textAlign='center';
        note.innerHTML = `<h3>🎰 Ruleta</h3><p>¡Va <strong>${winner.name}</strong>!</p>`;
        dom.stage.appendChild(note);
        setTimeout(()=>resolve(winner.id), 600);
      }
    }
    requestAnimationFrame(frame);
  });
}

/* ==================== Preguntas ==================== */
function shuffle(a){ const b=[...a]; for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [b[i],b[j]]=[b[j],b[i]];} return b; }
function sample(arr, k){ const b=shuffle(arr); return b.slice(0, Math.min(k, b.length)); }

const QTypes = {
  NAME_TO_SYMBOL: 'name_to_symbol',
  Z_TO_NAME: 'z_to_name',
  MAIN_USE: 'main_use',
  TREND: 'trend' // para batalla final
};

const TrendBank = [
  { q: 'A lo largo de un **periodo** (→), ¿cómo tiende a variar el **radio atómico**?', choices: ['Aumenta', 'Disminuye', 'Se mantiene'], correct: 1 },
  { q: 'Al bajar en un **grupo** (↓), la **energía de ionización** generalmente…', choices: ['Aumenta', 'Disminuye', 'No cambia'], correct: 1 },
  { q: 'A lo largo de un **periodo** (→), la **electronegatividad** tiende a…', choices: ['Disminuir', 'Aumentar', 'Oscilar'], correct: 1 },
  { q: 'Los **metales alcalinos** (Grupo 1) son usualmente…', choices: ['Muy reactivos', 'Gases nobles', 'Metaloides'], correct: 0 },
  { q: 'El **Elemento 119** se espera que pertenezca al grupo de…', choices: ['Metales Alcalinos', 'Gases Nobles', 'Halógenos'], correct: 0 },
  { q: 'En un grupo, al bajar (↓), el **radio atómico** tiende a…', choices: ['Disminuir', 'Aumentar', 'No cambiar'], correct: 1 },
];

function buildElementQuestion(elements){
  const e = elements[Math.floor(Math.random()*elements.length)];
  const type = [QTypes.NAME_TO_SYMBOL, QTypes.Z_TO_NAME, QTypes.MAIN_USE][Math.floor(Math.random()*3)];
  if(type===QTypes.NAME_TO_SYMBOL){
    const distract = sample(elements.filter(x=>x.symbol!==e.symbol).map(x=>x.symbol), 3);
    const opts = shuffle([e.symbol, ...distract]);
    return {
      type, element: e,
      text: `¿Cuál es el **símbolo** de **${e.name}**?`,
      options: opts,
      correctIndex: opts.indexOf(e.symbol)
    };
  }
  if(type===QTypes.Z_TO_NAME){
    const distract = sample(elements.filter(x=>x.name!==e.name).map(x=>x.name), 3);
    const opts = shuffle([e.name, ...distract]);
    return {
      type, element: e,
      text: `El elemento con **Z = ${e.Z}** es…`,
      options: opts,
      correctIndex: opts.indexOf(e.name)
    };
  }
  if(type===QTypes.MAIN_USE){
    const distract = sample(elements.filter(x=>x.name!==e.name).map(x=>x.mainUse).filter(Boolean), 3);
    const opts = shuffle([e.mainUse, ...distract]);
    return {
      type, element: e,
      text: `¿Cuál es un **uso principal** de **${e.name}**?`,
      options: opts,
      correctIndex: opts.indexOf(e.mainUse)
    };
  }
}

function buildTrendQuestion(){ // para batalla final
  const t = TrendBank[Math.floor(Math.random()*TrendBank.length)];
  return { type: QTypes.TREND, text: t.q, options: t.choices, correctIndex: t.correct };
}

/* ==================== Temporizador de pregunta ==================== */
let activeInterval = null;
function startQuestionTimer(seconds, onTick, onEnd){
  clearInterval(activeInterval);
  const T = seconds;
  let t = seconds;
  setTimerLabel(t);
  showTimerBar(true);
  const bar = dom.timerBar.querySelector('i');
  bar.style.width = '100%';
  activeInterval = setInterval(()=>{
    if(ctx.paused) return;
    t -= 1;
    setTimerLabel(Math.max(0,t));
    const pct = Math.max(0, (t/T)*100);
    bar.style.width = pct + '%';
    if(onTick) onTick(t, T);
    if(t<=0){
      clearInterval(activeInterval);
      showTimerBar(false);
      if(onEnd) onEnd();
    }
  }, 1000);
  return { stop: ()=>{ clearInterval(activeInterval); showTimerBar(false); } };
}

/* ==================== UI de pregunta ==================== */
function renderQuestion(q){
  clearStage();
  const card = document.createElement('div');
  card.className = 'card';
  const opts = q.options.map((op,i)=>`<button class="choice" data-i="${i}"><span class="tag">${String.fromCharCode(65+i)}</span> ${op}</button>`).join('');
  card.innerHTML = `<h3>${q.text}</h3><div class="choices">${opts}</div>`;
  dom.stage.appendChild(card);
  return card;
}

function lockChoices(card){ $$('.choice', card).forEach(b=>b.disabled = true); }

function attachChoiceHandlers(card, correctIndex, onChoose){
  $$('.choice', card).forEach(btn=>{
    btn.addEventListener('click', ()=>{
      onChoose(Number(btn.dataset.i));
    });
  });
  // Atajos A-D
  function keyHandler(e){
    const map = {a:0,b:1,c:2,d:3};
    const k = e.key.toLowerCase();
    if(map[k]!=null){
      const i = map[k];
      const btn = card.querySelector(`.choice[data-i="${i}"]`);
      if(btn && !btn.disabled) btn.click();
    }
  }
  document.addEventListener('keydown', keyHandler, { once: true });
}

/* ==================== Flash cards ==================== */
function showMasterCard(element){
  clearStage();
  const card = document.createElement('div');
  card.className = 'card master';
  card.innerHTML = `${element.name} <span style="opacity:.8">(${element.symbol})</span>`;
  dom.stage.appendChild(card);
}
function showFlashCards(element, {count=3, interval=1000}){
  const layer = document.createElement('div');
  layer.className = 'flash-layer';
  dom.stage.appendChild(layer);
  const fields = [
    ['Número atómico', element.Z],
    ['Origen', element.origin],
    ['Descubridor', element.discovery],
    ['Uso principal', element.mainUse],
    ...((element.facts||[]).map((f,i)=>['Dato '+(i+1), f]))
  ].filter(Boolean);
  let i = 0, active = [];
  function spawn(){
    const [k,v] = fields[i % fields.length];
    const box = document.createElement('div');
    box.className = 'flash enter';
    box.style.left = Math.random()*70+10+'%';
    box.style.top  = Math.random()*70+10+'%';
    box.innerHTML = `<h4>${k}</h4><div>${v}</div>`;
    layer.appendChild(box); active.push(box);
    if(active.length>count){ const first = active.shift(); first.classList.add('leave'); setTimeout(()=>first.remove(),240); }
    i++; if(i<fields.length+count) setTimeout(spawn, interval);
  }
  spawn();
}

/* ==================== Juego y estados ==================== */
function resetTeams(){
  const base = GameConfig.baseMana;
  const names = (dom.inpTeamNames?.value || '').split(/\n/).map(s=>s.trim()).filter(Boolean);
  ctx.teams = JSON.parse(JSON.stringify(GameConfig.teamsDefault));
  ctx.teams.forEach((t,i)=>{ t.mana = base; t.elixir = 0; t.alive = true; if(names[i]) t.name = names[i]; });
}

function saveSettings(){
  const m = Math.max(1, Math.min(20, Number(dom.inpMana.value)||5));
  GameConfig.baseMana = m;
  ctx.teams.forEach(t=>{ if(t.alive && t.mana>m) t.mana = m; });
  localStorage.setItem('memorama_mana', String(m));
  const names = (dom.inpTeamNames.value || '').split(/\n/).map(s=>s.trim());
  ctx.teams.forEach((t,i)=>{ if(names[i]) t.name = names[i]; });
  renderBoard();
}

function pickElement(){ return ctx.elements[Math.floor(Math.random()*ctx.elements.length)]; }

function speak(kind){ renderNarrator(kind); }

function koIfNeeded(team){
  if(team.mana<=0){ team.alive=false; vfxOnTeam(team.id, false); sfx.play('ko'); }
}

const sm = new StateMachine().use(ctx);

sm
.register(States.LOBBY, {
  async enter(){
    ctx.qCountThisRound = 0;
    ctx.roundIndex = 1;
    setRoundLabel(ctx.roundIndex);
    setTimerLabel(0);
    clearStage();
    renderBoard();
    speak('intro');
  }
})
.register(States.ROUND_INTRO, {
  async enter(){ 
    clearStage();
    const card=document.createElement('div'); 
    card.className='card';
    card.innerHTML=`<h2>Ronda ${ctx.roundIndex}</h2><p>Prepárense…</p>`; 
    dom.stage.appendChild(card);
    sfx.play('round');
    speak('intro');
    await new Promise(r=>setTimeout(r,1200)); 
    sm.go(States.MASTER_CARD);
  }
})
.register(States.MASTER_CARD, {
  async enter(){
    ctx.currentElement = pickElement();
    showMasterCard(ctx.currentElement);
    await new Promise(r=>setTimeout(r,900));
    sm.go(States.FLASH_CARDS);
  }
})
.register(States.FLASH_CARDS, {
  async enter(){
    const round = GameConfig.rounds[Math.min(GameConfig.rounds.length-1, ctx.roundIndex-1)];
    showFlashCards(ctx.currentElement,{count:round.parallelCards, interval:round.flashIntervalMs});
    await new Promise(r=>setTimeout(r, round.flashIntervalMs*3));
    sm.go(States.PICK_TEAM);
  }
})
.register(States.PICK_TEAM, {
  async enter(){
    const pool = aliveTeams();
    if(pool.length<=1){
      sm.go(States.QUESTION); // saltar ruleta si solo hay uno
      return;
    }
    ctx.pickedTeamId = await spinRouletteVisual(pool);
    sm.go(States.QUESTION);
  }
})
.register(States.QUESTION, {
  async enter(){
    if(!ctx.pickedTeamId){
      const pool = aliveTeams();
      ctx.pickedTeamId = pool.length? pool[Math.floor(Math.random()*pool.length)].id : null;
    }
    const round = GameConfig.rounds[Math.min(GameConfig.rounds.length-1, ctx.roundIndex-1)];
    const q = buildElementQuestion(ctx.elements);
    const card = renderQuestion(q);
    let timerStopped = false;
    const timer = startQuestionTimer(round.timePerQuestion, null, ()=>{
      if(!timerStopped){ timerStopped = true; resolveQuestion(false, q, card, null, 0); }
    });
    attachChoiceHandlers(card, q.correctIndex, (choice)=>{
      if(timerStopped) return;
      const timeLeft = Number(dom.lblTimer.textContent);
      const fast = timeLeft > (round.timePerQuestion/2) ? 5 : 0;
      const correct = choice === q.correctIndex;
      timerStopped = true; timer.stop();
      resolveQuestion(correct, q, card, choice, fast);
    });
    // 20% hint
    if(Math.random()<0.20) speak('hint');
  }
})
.register(States.RESOLVE, {
  async enter(_context, payload){
    const {correct, fastBonus=0} = payload;
    const team = teamById(ctx.pickedTeamId);
    const round = GameConfig.rounds[Math.min(GameConfig.rounds.length-1, ctx.roundIndex-1)];
    if(correct){
      team.elixir += (10 + fastBonus);
      vfxOnTeam(team.id, true);
      sfx.play('correct');
      speak('praise');
    } else {
      team.mana -= round.manaPenalty;
      koIfNeeded(team);
      vfxOnTeam(team.id, false);
      sfx.play('wrong');
      speak('roast');
    }
    renderBoard();
    await new Promise(r=>setTimeout(r,900));
    sm.go(States.ELIM_CHECK);
  }
})
.register(States.ELIM_CHECK, {
  async enter(){
    // ¿queda un equipo?
    const alive = aliveTeams();
    if(alive.length===1){
      sm.go(States.FINAL_BATTLE);
      return;
    }
    // avanzar conteo de ronda
    ctx.qCountThisRound = (ctx.qCountThisRound||0) + 1;
    if(ctx.qCountThisRound >= GameConfig.questionsPerRound){
      ctx.qCountThisRound = 0;
      ctx.roundIndex++;
      setRoundLabel(ctx.roundIndex);
      sm.go(States.ROUND_INTRO);
    } else {
      sm.go(States.MASTER_CARD);
    }
  }
})
.register(States.FINAL_BATTLE, {
  async enter(){
    // Parámetros duros de batalla final
    const fb = GameConfig.finalBattle;
    const alive = aliveTeams();
    if(alive.length===0){
      // revive al top por elixir
      const top = [...ctx.teams].sort((a,b)=>b.elixir-a.elixir)[0];
      top.alive = true; top.mana = 1;
    }
    clearStage();
    const d=document.createElement('div'); d.className='card';
    d.innerHTML=`<h2>⚡ Batalla Final — Elemento 119</h2><p>Secuencia rápida de preguntas.</p>`;
    dom.stage.appendChild(d);
    await new Promise(r=>setTimeout(r,1000));

    // Ejecutar N preguntas trend
    for(let i=0;i<fb.questions;i++){
      // escoger elemento a mostrar de fondo
      ctx.currentElement = pickElement();
      showFlashCards(ctx.currentElement,{count:fb.parallelCards, interval:fb.flashIntervalMs});
      // equipo
      const pool = aliveTeams();
      if(pool.length===0) break;
      ctx.pickedTeamId = pool.length===1? pool[0].id : await spinRouletteVisual(pool);
      const q = i===fb.questions-1
        ? { type: QTypes.TREND, text: 'El “Elemento 119” se espera que se ubique…', options: ['Grupo 1 (alcalinos)', 'Grupo 18 (nobles)', 'Grupo 17 (halógenos)'], correctIndex: 0 }
        : buildTrendQuestion();
      const card = renderQuestion(q);
      let answered = false;
      const timer = startQuestionTimer(fb.timePerQuestion, null, ()=>{
        if(!answered){ answered=true; timer.stop(); finish(false, card, q); }
      });
      attachChoiceHandlers(card, q.correctIndex, (choice)=>{
        if(answered) return;
        answered = true; timer.stop();
        finish(choice === q.correctIndex, card, q);
      });
      await new Promise(r=>setTimeout(r, fb.timePerQuestion*1000 + 900));
    }

    sm.go(States.PODIUM);

    function finish(correct, card, q){
      lockChoices(card);
      const choiceBtns = $$('.choice', card);
      choiceBtns[q.correctIndex]?.classList.add('pulse-good');
      if(!correct) card.classList.add('shake-bad');
      const roundPenalty = GameConfig.finalBattle.manaPenalty;
      const t = teamById(ctx.pickedTeamId);
      if(correct){ t.elixir += 12; sfx.play('correct'); vfxOnTeam(t.id, true); speak('praise'); }
      else { t.mana -= roundPenalty; koIfNeeded(t); sfx.play('wrong'); vfxOnTeam(t.id, false); speak('roast'); }
      renderBoard();
    }
  }
})
.register(States.PODIUM, {
  async enter(){
    clearStage();
    const survivors = aliveTeams();
    const winner = survivors.length? survivors[0] : [...ctx.teams].sort((a,b)=> b.elixir - a.elixir)[0];
    const pod=document.createElement('div');
    pod.className='card';
    const ranking = [...ctx.teams].sort((a,b)=> b.elixir - a.elixir).map((t,i)=> `<li>${i+1}. ${t.name} — ${t.elixir} ⚗️</li>`).join('');
    pod.innerHTML=`<h2>🏆 Ganador: ${winner.name}</h2><p>Elixir: ${winner.elixir}</p><ol>${ranking}</ol>`;
    dom.stage.appendChild(pod);
  }
});

/* ==================== Resolución de pregunta normal ==================== */
function resolveQuestion(correct, q, card, choice, fastBonus){
  lockChoices(card);
  const choiceBtns = $$('.choice', card);
  choiceBtns[q.correctIndex]?.classList.add('pulse-good');
  if(!correct) card.classList.add('shake-bad');
  sm.go(States.RESOLVE, { correct, fastBonus });
}

/* ==================== Control de botones y teclado ==================== */
function onStart(){ sm.go(States.ROUND_INTRO); }
function onPause(){ ctx.paused = !ctx.paused; dom.btnPause.textContent = ctx.paused? 'Reanudar':'Pausa'; }
function onNext(){ sm.go(States.MASTER_CARD); }
function onRepeat(){ if(ctx.currentElement) showMasterCard(ctx.currentElement); }
function onSkip(){ sm.go(States.ELIM_CHECK); }
async function onSpin(){ if(aliveTeams().length>1) ctx.pickedTeamId = await spinRouletteVisual(aliveTeams()); }
function onMute(){ ctx.mute = !ctx.mute; localStorage.setItem('memorama_mute', ctx.mute? '1':'0'); dom.btnMute.textContent = ctx.mute? '🔇':'🔊'; sfx.setEnabled(!ctx.mute); }

dom.btnStart.addEventListener('click', onStart);
dom.btnPause.addEventListener('click', onPause);
dom.btnNext.addEventListener('click', onNext);
dom.btnRepeat.addEventListener('click', onRepeat);
dom.btnSkip.addEventListener('click', onSkip);
dom.btnSpin.addEventListener('click', onSpin);
dom.btnMute.addEventListener('click', onMute);

// Settings & bank
dom.btnSettings.addEventListener('click', ()=> dom.dlgSettings.showModal());
dom.btnSaveSettings.addEventListener('click', (e)=>{ e.preventDefault(); saveSettings(); dom.dlgSettings.close(); });
dom.btnBank.addEventListener('click', async ()=>{
  dom.inpBank.value = JSON.stringify(getElements(), null, 2);
  dom.dlgBank.showModal();
});
dom.btnExport.addEventListener('click', (e)=>{
  e.preventDefault();
  dom.inpBank.value = JSON.stringify(getElements(), null, 2);
});
dom.btnImport.addEventListener('click', (e)=>{
  e.preventDefault();
  try{
    const obj = JSON.parse(dom.inpBank.value);
    if(!Array.isArray(obj)) throw new Error('Debe ser un arreglo');
    if(!obj.length) throw new Error('Vacío');
    // validación mínima
    obj.forEach(o=>{
      if(typeof o.name!=='string' || typeof o.symbol!=='string' || typeof o.Z!=='number') throw new Error('Faltan campos requeridos');
    });
    setElements(obj);
    ctx.elements = obj;
    dom.dlgBank.close();
    alert('Banco importado correctamente.');
  }catch(err){
    alert('Error: '+err.message);
  }
});

document.addEventListener('keydown', (e)=>{
  const k = e.key.toLowerCase();
  if(k===' '){ e.preventDefault(); onPause(); }
  if(k==='n') onNext();
  if(k==='r') onRepeat();
  if(['a','b','c','d'].includes(k)){
    // manejado en attachChoiceHandlers
  }
});

/* ==================== Inicio ==================== */
(async function init(){
  await ensureBanks();
  ctx.elements = getElements();
  ctx.narrators = getNarrators();
  // Settings iniciales
  const savedMana = Number(localStorage.getItem('memorama_mana')||GameConfig.baseMana);
  dom.inpMana.value = String(savedMana||5);
  GameConfig.baseMana = savedMana || 5;
  dom.inpTeamNames.value = GameConfig.teamsDefault.map(t=>t.name).join('\\n');

  resetTeams();
  renderBoard();
  setStateLabel(States.LOBBY);
  setRoundLabel(ctx.roundIndex);
  setTimerLabel(0);

  // Mute persisted
  sfx.setEnabled(!ctx.mute);
  dom.btnMute.textContent = ctx.mute? '🔇':'🔊';
})();
