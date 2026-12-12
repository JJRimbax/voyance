import { SHAPES, Experiment, summarize, validateConfig, trialsToCsv } from './experiment.js';

const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const percent = (value) => number.format(value * 100) + ' %';
const svg = (shape) => `<svg class="shape-svg" viewBox="0 0 64 64" aria-hidden="true">${shape.svg}</svg>`;
const historyKey = 'karte-experiments-v1';
let phase = 'setup';
let selected = null;
let experiment = null;
let revealTimer = null;
let history = [];
let storageAvailable = true;
let historySaved = false;

try {
  const parsed = JSON.parse(localStorage.getItem(historyKey) || '[]');
  if (Array.isArray(parsed)) history = parsed.filter(isValidRecord).slice(0, 20);
} catch { storageAvailable = false; }

function isValidRecord(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.date !== 'string' || !Number.isFinite(Date.parse(item.date)) || !Array.isArray(item.trials)) return false;
  try { validateConfig(item.shapeCount, item.planned); } catch { return false; }
  return item.trials.length <= item.planned && item.trials.every((t, i) => t && t.number === i + 1 && Number.isInteger(t.prediction) && t.prediction >= 0 && t.prediction < item.shapeCount && Number.isInteger(t.actual) && t.actual >= 0 && t.actual < item.shapeCount && typeof t.time === 'string' && t.hit === (t.prediction === t.actual));
}

function config() { return { shapes: Number($('shape-count').value), total: Number($('trial-count').value) }; }

function setError(message = '') {
  $('config-error').textContent = message;
  $('config-error').hidden = !message;
  $('trial-count').setAttribute('aria-invalid', String(Boolean(message)));
}

function updateConfig() {
  if (phase !== 'setup') return;
  const { shapes, total } = config();
  const valid = Number.isInteger(total) && total >= 1 && total <= 10000;
  $('shape-count-value').value = shapes;
  $('shape-count').style.background = `linear-gradient(to right,#587cf1 ${(shapes - 3) / 7 * 100}%,#dce2f1 ${(shapes - 3) / 7 * 100}%)`;
  $('chance-denom').textContent = shapes;
  $('chance-explainer').textContent = `${percent(1 / shapes)} de bonnes réponses.`;
  $('shape-preview').innerHTML = SHAPES.slice(0, shapes).map(svg).join('');
  $('metric-chance').innerHTML = `${number.format(100 / shapes)} <small>%</small>`;
  $('metric-expected').textContent = valid ? `Soit ${number.format(total / shapes)} réponses justes sur ${number.format(total)}` : 'Fixez le nombre d’essais avant de jouer';
  $('metric-progress').innerHTML = `0 <small>/ ${valid ? number.format(total) : '—'}</small>`;
  $('progress-label').textContent = `0 / ${valid ? number.format(total) : '—'}`;
  $('progress').setAttribute('aria-valuemax', valid ? total : 1);
  document.querySelectorAll('[data-total]').forEach((button) => {
    const active = Number(button.dataset.total) === total;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
  renderChoices(shapes, true);
  setError();
}

function renderChoices(count, disabled = false) {
  $('choices').innerHTML = SHAPES.slice(0, count).map((shape, index) => `<button class="shape-choice" data-shape="${index}" type="button" aria-label="Prédire : ${shape.name}" aria-pressed="false" ${disabled ? 'disabled' : ''}>${svg(shape)}<span>${shape.name}</span></button>`).join('');
}

function choose(index) {
  if (phase !== 'choosing') return;
  selected = index;
  document.querySelectorAll('[data-shape]').forEach((button) => {
    const active = Number(button.dataset.shape) === selected;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('confirm-button').disabled = false;
  $('stage-description').textContent = `${SHAPES[selected].name} sélectionné. Confirmez pour lancer le tirage.`;
}

function start(event) {
  event.preventDefault();
  if (phase === 'finished') { reset(); return; }
  if (phase !== 'setup') return;
  const { shapes, total } = config();
  try {
    validateConfig(shapes, total);
    if (!globalThis.crypto?.getRandomValues) throw new Error('Ce navigateur ne permet pas le tirage aléatoire sécurisé requis.');
    experiment = new Experiment(shapes, total);
  } catch (error) { setError(error.message); $('trial-count').focus(); return; }
  historySaved = false;
  $('settings-fields').disabled = true;
  $('start-button').hidden = true;
  $('stop-button').hidden = false;
  $('protocol-tag').textContent = `${shapes} FORMES · ${number.format(total)} ESSAIS`;
  $('protocol-tag').classList.add('locked');
  document.querySelector('.workspace').classList.add('running');
  nextTrial();
  if (matchMedia('(max-width:640px)').matches) $('stage-heading').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}

function nextTrial() {
  if (!experiment || experiment.ended) return;
  if (experiment.complete) { finish(); return; }
  phase = 'choosing';
  selected = null;
  $('stage-badge').textContent = 'VOTRE PRÉDICTION';
  $('trial-label').textContent = `Essai ${number.format(experiment.trials.length + 1)} sur ${number.format(experiment.config.total)}`;
  $('stage-title').textContent = 'Quelle forme va sortir ?';
  $('stage-title').className = '';
  $('stage-description').textContent = 'Choisissez une forme, puis confirmez votre intuition.';
  $('card-content').innerHTML = '?';
  $('card-content').className = 'question-mark';
  $('card-caption').textContent = 'L’INCONNU';
  $('mystery-card').className = 'mystery-card';
  $('confirm-button').hidden = false;
  $('confirm-button').disabled = true;
  $('next-button').hidden = true;
  $('keyboard-hint').textContent = 'Un choix. Puis le tirage.';
  renderChoices(experiment.config.shapeCount);
  updateMetrics();
  $('choices').querySelector('button').focus({ preventScroll: true });
}

function confirmPrediction() {
  if (phase !== 'choosing' || selected === null) return;
  phase = 'drawing';
  $('confirm-button').disabled = true;
  $('stop-button').disabled = true;
  document.querySelectorAll('[data-shape]').forEach((button) => { button.disabled = true; });
  let trial;
  try { trial = experiment.predict(selected); }
  catch (error) {
    phase = 'choosing';
    $('stage-description').textContent = error.message;
    $('confirm-button').disabled = false;
    $('stop-button').disabled = false;
    document.querySelectorAll('[data-shape]').forEach((button) => { button.disabled = false; });
    return;
  }
  $('mystery-card').classList.add('drawing');
  $('stage-badge').textContent = 'TIRAGE';
  $('stage-title').textContent = 'Votre choix est enregistré.';
  $('stage-description').textContent = 'Le hasard entre en jeu…';
  revealTimer = setTimeout(() => reveal(trial), matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 550);
}

function reveal(trial) {
  phase = 'revealed';
  $('stop-button').disabled = false;
  $('mystery-card').className = `mystery-card revealed${trial.hit ? ' hit' : ''}`;
  $('card-content').className = '';
  $('card-content').innerHTML = svg(SHAPES[trial.actual]);
  $('card-caption').textContent = SHAPES[trial.actual].name.toLocaleUpperCase('fr-FR');
  $('stage-badge').textContent = trial.hit ? 'BIEN VU' : 'TIRAGE RÉVÉLÉ';
  $('stage-title').textContent = trial.hit ? 'Vous aviez vu juste.' : 'Le hasard a choisi autrement.';
  $('stage-title').className = trial.hit ? 'success' : '';
  $('stage-description').textContent = `Votre choix : ${SHAPES[trial.prediction].name}. Tirage : ${SHAPES[trial.actual].name}.`;
  document.querySelectorAll('[data-shape]').forEach((button) => {
    const index = Number(button.dataset.shape);
    button.classList.toggle('correct', index === trial.actual);
    button.classList.toggle('incorrect', index === trial.prediction && !trial.hit);
  });
  $('confirm-button').hidden = true;
  $('next-button').hidden = false;
  $('next-button').textContent = experiment.complete ? 'Voir mon bilan' : 'Essai suivant';
  $('keyboard-hint').textContent = experiment.complete ? 'Votre série est terminée.' : 'Chaque tirage repart de zéro.';
  updateMetrics();
  if (experiment.complete) saveHistory();
  $('next-button').focus({ preventScroll: true });
}

function updateMetrics() {
  const s = summarize(experiment);
  $('progress-label').textContent = `${number.format(s.total)} / ${number.format(experiment.config.total)}`;
  $('progress-fill').style.width = `${s.total / experiment.config.total * 100}%`;
  $('progress').setAttribute('aria-valuenow', s.total);
  $('metric-rate').innerHTML = s.total ? `${number.format(s.rate * 100)} <small>%</small>` : '—';
  $('metric-hits').textContent = s.total ? `${number.format(s.hits)} bonne${s.hits === 1 ? '' : 's'} réponse${s.hits === 1 ? '' : 's'} sur ${number.format(s.total)}` : 'En attente de votre premier essai';
  $('metric-progress').innerHTML = `${number.format(s.total)} <small>/ ${number.format(experiment.config.total)}</small>`;
  $('metric-status').textContent = s.complete ? 'Série complète · bilan disponible' : 'Le résultat se lit à la fin de la série';
}

function formatP(value) { return value < 0.000001 ? '< 0,0001 %' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 }).format(value * 100) + ' %'; }

function finish() {
  phase = 'finished';
  experiment.stop();
  clearTimeout(revealTimer);
  const s = summarize(experiment);
  saveHistory();
  $('play-view').hidden = true;
  $('results-view').hidden = false;
  $('stop-button').hidden = true;
  $('start-button').hidden = false;
  $('start-button').querySelector('span').textContent = 'Nouvelle expérience';
  $('start-button').querySelector('svg').style.display = 'none';
  $('stage-badge').textContent = s.complete ? 'SÉRIE TERMINÉE' : 'SÉRIE INCOMPLÈTE';
  $('trial-label').textContent = 'Les chiffres prennent le relais.';
  $('protocol-tag').textContent = s.complete ? 'TERMINÉE' : 'INTERROMPUE';
  document.querySelector('.workspace').classList.remove('running');
  document.querySelector('.workspace').classList.add('finished');
  $('metric-status').textContent = s.complete ? 'Série complète · bilan disponible' : 'Série arrêtée · score descriptif';
  const unusual = s.complete && s.pValue < 0.05;
  const title = !s.complete ? 'Une série interrompue, un score descriptif.' : unusual ? 'Un résultat inhabituel selon le modèle du hasard.' : 'Un résultat compatible avec le hasard.';
  const description = !s.complete
    ? 'Le nombre d’essais fixé n’a pas été atteint. Le test statistique n’est pas interprété ; le score reste consultable.'
    : unusual
      ? 'Au seuil de 5 % fixé avant la série, ce score mérite une réplication indépendante. Il ne démontre pas un don de voyance.'
      : 'Les fluctuations du hasard suffisent à rendre ce score non inhabituel au seuil de 5 %. Cette série ne met pas en évidence de réussite supérieure au hasard.';
  $('results-view').innerHTML = `
    <p class="results-eyebrow">VOTRE TAUX DE RÉUSSITE</p>
    <div class="result-score">${number.format(s.rate * 100)} <small>%</small></div>
    <p class="result-comparison">${number.format(s.hits)} bonne${s.hits === 1 ? '' : 's'} réponse${s.hits === 1 ? '' : 's'} sur ${number.format(s.total)} · hasard attendu : ${percent(s.chance)}</p>
    <div class="verdict ${unusual ? 'unusual' : ''}" role="status"><h3>${title}</h3><p>${description}</p></div>
    <dl class="result-stats"><div><dt>Probabilité d’au moins ce score au hasard</dt><dd>${s.complete ? formatP(s.pValue) : 'Non interprétée'}</dd></div><div><dt>Intervalle de réussite à 95 % (Wilson)</dt><dd>${s.total ? `${percent(s.interval[0])} à ${percent(s.interval[1])}` : 'Aucun essai'}</dd></div></dl>
    ${s.total ? chart(experiment) : ''}
    <div class="results-actions"><button class="button primary" id="restart-result">Nouvelle expérience</button><button class="button quiet" id="export-result">Exporter les essais</button></div>
    <p class="results-note">Le hasard attendait ${number.format(s.expected)} réponse${s.expected === 1 ? '' : 's'} juste${s.expected === 1 ? '' : 's'} en moyenne. ${storageAvailable ? 'Série conservée dans ce navigateur.' : 'Stockage indisponible : exportez vos essais pour les conserver.'} Recommencer jusqu’à obtenir un bon score rend le seuil de 5 % trompeur.</p>
    ${s.total ? ledger(experiment.trials) : ''}`;
  $('restart-result').addEventListener('click', reset);
  $('export-result').addEventListener('click', () => download(trialsToCsv(experiment), `karte-voyance-${experiment.startedAt.slice(0,10)}.csv`, 'text/csv;charset=utf-8'));
  $('results-view').setAttribute('tabindex', '-1');
  $('results-view').focus({ preventScroll: true });
}

function chart(exp) {
  const n = exp.trials.length;
  const width = 540, height = 125, left = 30, right = 12, top = 14, bottom = 22;
  const x = (index) => left + (n === 1 ? (width-left-right)/2 : index / (n - 1) * (width-left-right));
  const y = (rate) => height-bottom-rate*(height-top-bottom);
  let hits = 0;
  const allPoints = exp.trials.map((t, i) => { hits += Number(t.hit); return { index:i, rate:hits/(i+1) }; });
  // Keep the entire sequence for statistics; subsample only SVG rendering.
  const step = Math.max(1, Math.ceil(n / 500));
  const points = allPoints.filter((_, i) => i % step === 0 || i === n - 1).map((p) => `${x(p.index).toFixed(2)},${y(p.rate).toFixed(2)}`).join(' ');
  return `<div class="chart-header"><span>Réussite cumulée</span><span class="chart-legend"><i class="chart-line-key"></i>Vous<i class="chart-line-key chance"></i>Hasard</span></div><svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Courbe du taux de réussite cumulé. Score final ${percent(hits/n)}, référence du hasard ${percent(1/exp.config.shapeCount)}.">${[0,.5,1].map((rate) => `<line x1="${left}" x2="${width-right}" y1="${y(rate)}" y2="${y(rate)}" stroke="#2b3954" stroke-width=".6"/><text x="0" y="${y(rate)+3}">${rate*100}%</text>`).join('')}<line x1="${left}" x2="${width-right}" y1="${y(1/exp.config.shapeCount)}" y2="${y(1/exp.config.shapeCount)}" stroke="#8195bc" stroke-width="1" stroke-dasharray="4 4"/><polyline points="${points}" fill="none" stroke="#a5b8ff" stroke-width="1.7" stroke-linejoin="round"/><circle cx="${x(n-1)}" cy="${y(hits/n)}" r="3" fill="#c4d2ff"/><text x="${left}" y="${height-3}">Essai 1</text><text x="${width-right}" y="${height-3}" text-anchor="end">Essai ${number.format(n)}</text></svg>`;
}

function ledger(trials) {
  // All trials are exported. Cap the visible ledger to avoid a 10,000-row DOM.
  const recent = trials.slice(-100);
  return `<details class="trial-ledger"><summary>Consulter les ${trials.length > 100 ? '100 derniers essais' : 'essais'}</summary><div class="trial-table-scroll"><table><caption class="sr-only">Prédictions et tirages de la série</caption><thead><tr><th scope="col">Essai</th><th scope="col">Prédiction</th><th scope="col">Tirage</th><th scope="col">Résultat</th></tr></thead><tbody>${recent.map((t) => `<tr><td>${t.number}</td><td>${SHAPES[t.prediction].name}</td><td>${SHAPES[t.actual].name}</td><td class="${t.hit ? 'good' : ''}">${t.hit ? 'Juste' : 'Manqué'}</td></tr>`).join('')}</tbody></table></div></details>`;
}

function saveHistory() {
  if (historySaved || !experiment) return;
  historySaved = true;
  history.unshift({ id:globalThis.crypto.randomUUID?.() || String(Date.now()), date:experiment.startedAt, shapeCount:experiment.config.shapeCount, planned:experiment.config.total, complete:experiment.complete, trials:[...experiment.trials] });
  history = history.slice(0,20);
  try { localStorage.setItem(historyKey,JSON.stringify(history)); } catch { storageAvailable = false; }
  updateHistoryCount();
}

function updateHistoryCount() { $('history-count').textContent = history.length; }

function renderHistory() {
  const list = $('history-list');
  list.replaceChildren();
  if (!history.length) { const p=document.createElement('p');p.className='history-empty';p.textContent='Votre carnet est encore vide. Une série terminée ou arrêtée apparaîtra ici.';list.append(p); }
  history.forEach((record) => {
    const item=document.createElement('article');item.className='history-item';
    const hits=record.trials.reduce((sum,t)=>sum+Number(t.hit),0), n=record.trials.length;
    // Only validated numeric values and static strings go into HTML; dates use textContent.
    item.innerHTML=`<div class="history-item-top"><time></time><strong>${n ? percent(hits/n) : '—'}</strong></div><div class="history-meta">${record.shapeCount} formes · ${number.format(n)} / ${number.format(record.planned)} essais · ${hits} juste${hits===1?'':'s'} · ${n===record.planned?'Complète':'Incomplète'}</div><button class="history-export">Exporter les essais CSV</button>`;
    const date=item.querySelector('time');date.dateTime=record.date;date.textContent=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(record.date));
    item.querySelector('button').addEventListener('click',()=>download(trialsToCsv({config:{shapeCount:record.shapeCount,total:record.planned},trials:record.trials}),`karte-voyance-${record.date.slice(0,10)}.csv`,'text/csv;charset=utf-8'));
    list.append(item);
  });
  $('clear-history').hidden=!history.length;
  $('storage-note').textContent=storageAvailable?'Données conservées uniquement dans ce navigateur.':'Stockage indisponible. Les séries restent en mémoire uniquement pour cette page.';
}

function download(content, name, type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function reset() {
  clearTimeout(revealTimer);
  phase='setup';experiment=null;selected=null;historySaved=false;
  $('settings-fields').disabled=false;$('start-button').hidden=false;$('stop-button').hidden=true;
  $('start-button').querySelector('span').textContent='Commencer l’expérience';$('start-button').querySelector('svg').style.display='';
  $('protocol-tag').textContent='À DÉFINIR';$('protocol-tag').classList.remove('locked');
  $('play-view').hidden=false;$('results-view').hidden=true;$('results-view').replaceChildren();
  $('stage-badge').textContent='À VOUS DE JOUER';$('trial-label').textContent='Une intuition. Un choix.';
  $('stage-title').textContent='La suite, vous la connaissez ?';$('stage-title').className='';$('stage-description').textContent='Lancez l’expérience, puis choisissez votre forme.';
  $('card-content').innerHTML='?';$('card-content').className='question-mark';$('card-caption').textContent='L’INCONNU';$('mystery-card').className='mystery-card';
  $('confirm-button').hidden=false;$('confirm-button').disabled=true;$('next-button').hidden=true;$('keyboard-hint').textContent='Un choix. Puis le tirage.';
  $('progress-fill').style.width='0%';$('progress').setAttribute('aria-valuenow','0');$('metric-rate').textContent='—';$('metric-hits').textContent='En attente de votre premier essai';$('metric-status').textContent='Le résultat se lit à la fin de la série';
  document.querySelector('.workspace').classList.remove('running','finished');
  updateConfig();$('shape-count').focus({preventScroll:true});
}

$('settings-form').addEventListener('submit', start);
$('shape-count').addEventListener('input',updateConfig);
$('trial-count').addEventListener('input',updateConfig);
document.querySelectorAll('[data-total]').forEach((button)=>button.addEventListener('click',()=>{$('trial-count').value=button.dataset.total;updateConfig();}));
$('choices').addEventListener('click',(event)=>{const button=event.target.closest('[data-shape]');if(button&&!button.disabled)choose(Number(button.dataset.shape));});
$('choices').addEventListener('keydown',(event)=>{
  if(phase!=='choosing'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();const buttons=[...$('choices').querySelectorAll('button')];const current=buttons.indexOf(document.activeElement);const direction=['ArrowRight','ArrowDown'].includes(event.key)?1:-1;const index=(current+direction+buttons.length)%buttons.length;buttons[index].focus();choose(index);
});
$('confirm-button').addEventListener('click',confirmPrediction);
$('next-button').addEventListener('click',nextTrial);
for(const id of ['method-open','method-bottom'])$(id).addEventListener('click',()=>$('method-dialog').showModal());
$('history-open').addEventListener('click',()=>{renderHistory();$('history-dialog').showModal();});
$('stop-button').addEventListener('click',()=>{if(experiment?.complete){finish();return;}$('stop-dialog').showModal();});
$('stop-confirm').addEventListener('click',()=>{$('stop-dialog').close();if(experiment&&phase!=='drawing')finish();});
$('clear-history').addEventListener('click',()=>{history=[];try{localStorage.removeItem(historyKey);}catch{storageAvailable=false;}updateHistoryCount();renderHistory();});
document.querySelectorAll('[data-close]').forEach((button)=>button.addEventListener('click',()=>button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach((dialog)=>dialog.addEventListener('click',(event)=>{if(event.target!==dialog)return;const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}));
window.addEventListener('beforeunload',(event)=>{if(experiment&&!experiment.complete&&!experiment.ended&&experiment.trials.length>0){event.preventDefault();event.returnValue='';}});
updateConfig();updateHistoryCount();
