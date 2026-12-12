export const SHAPES = Object.freeze([
  { id: 'circle', name: 'Rond', svg: '<circle cx="32" cy="32" r="21"/>' },
  { id: 'triangle', name: 'Triangle', svg: '<path d="M32 9 57 53H7Z"/>' },
  { id: 'square', name: 'Carré', svg: '<rect x="12" y="12" width="40" height="40" rx="2"/>' },
  { id: 'star', name: 'Étoile', svg: '<path d="m32 6 8 17 19 3-14 14 3 19-16-9-17 9 3-19L4 26l20-3Z"/>' },
  { id: 'cross', name: 'Croix', svg: '<path d="M32 10v44M10 32h44"/>' },
  { id: 'waves', name: 'Vagues', svg: '<path d="M6 17c9-13 17 13 26 0s17 13 26 0M6 32c9-13 17 13 26 0s17 13 26 0M6 47c9-13 17 13 26 0s17 13 26 0"/>' },
  { id: 'diamond', name: 'Losange', svg: '<path d="m32 5 23 27-23 27L9 32Z"/>' },
  { id: 'hexagon', name: 'Hexagone', svg: '<path d="m20 10 24 0 12 22-12 22H20L8 32Z"/>' },
  { id: 'moon', name: 'Lune', svg: '<path d="M43 9A24 24 0 1 0 55 44 24 24 0 0 1 43 9Z"/>' },
  { id: 'heart', name: 'Cœur', svg: '<path d="M32 55 10 34C-7 14 19-1 32 17 45-1 71 14 54 34Z"/>' }
].map(Object.freeze));

export function validateConfig(shapeCount, total) {
  if (!Number.isInteger(shapeCount) || shapeCount < 3 || shapeCount > 10) throw new RangeError('Choisissez entre 3 et 10 formes.');
  if (!Number.isInteger(total) || total < 1 || total > 10000) throw new RangeError('Choisissez un nombre entier de 1 à 10 000 essais.');
}

// Rejection sampling avoids modulo bias, including for 3, 5, 6, 7, 9 and 10 shapes.
export function randomIndex(size, cryptoSource = globalThis.crypto) {
  if (!Number.isInteger(size) || size < 1 || size > 10) throw new RangeError('Nombre de formes invalide.');
  if (!cryptoSource?.getRandomValues) throw new Error('Ce navigateur ne dispose pas du générateur aléatoire requis.');
  const limit = 2 ** 32 - ((2 ** 32) % size);
  const buffer = new Uint32Array(1);
  do { cryptoSource.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % size;
}

export class Experiment {
  constructor(shapeCount, total, draw = randomIndex) {
    validateConfig(shapeCount, total);
    this.config = Object.freeze({ shapeCount, total });
    this.startedAt = new Date().toISOString();
    this.trials = [];
    this.draw = draw;
    this.ended = false;
  }
  get hits() { return this.trials.reduce((sum, trial) => sum + Number(trial.hit), 0); }
  get complete() { return this.trials.length === this.config.total; }
  predict(prediction) {
    if (this.ended || this.complete) throw new Error('Cette série est terminée.');
    if (!Number.isInteger(prediction) || prediction < 0 || prediction >= this.config.shapeCount) throw new RangeError('Prédiction invalide.');
    // Nothing is drawn in the constructor or while choosing. Draw only after commitment.
    const actual = this.draw(this.config.shapeCount);
    if (!Number.isInteger(actual) || actual < 0 || actual >= this.config.shapeCount) throw new Error('Tirage invalide.');
    const trial = Object.freeze({ number: this.trials.length + 1, prediction, actual, hit: actual === prediction, time: new Date().toISOString() });
    this.trials.push(trial);
    return trial;
  }
  stop() { this.ended = true; }
}

function logAdd(a, b) {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const max = Math.max(a, b);
  return max + Math.log1p(Math.exp(Math.min(a, b) - max));
}

// Exact one-sided binomial tail P(X >= hits), accumulated in log space.
export function binomialTail(n, hits, p) {
  if (!Number.isInteger(n) || !Number.isInteger(hits) || n < 0 || hits < 0 || hits > n || !(p > 0 && p < 1)) throw new RangeError('Paramètres binomiaux invalides.');
  if (hits === 0) return 1;
  let term = n * Math.log1p(-p);
  let tail = -Infinity;
  const odds = Math.log(p) - Math.log1p(-p);
  for (let k = 0; k <= n; k++) {
    if (k >= hits) tail = logAdd(tail, term);
    if (k < n) term += Math.log(n - k) - Math.log(k + 1) + odds;
  }
  return Math.min(1, Math.exp(tail));
}

export function wilsonInterval(hits, n) {
  if (n === 0) return [0, 1];
  const z = 1.959963984540054;
  const rate = hits / n;
  const divisor = 1 + z * z / n;
  const center = (rate + z * z / (2 * n)) / divisor;
  const margin = z * Math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n)) / divisor;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

export function summarize(experiment) {
  const n = experiment.trials.length;
  const hits = experiment.hits;
  const p = 1 / experiment.config.shapeCount;
  return {
    total: n, hits, rate: n ? hits / n : 0, chance: p, expected: n * p,
    complete: experiment.complete,
    pValue: experiment.complete ? binomialTail(n, hits, p) : null,
    interval: wilsonInterval(hits, n)
  };
}

export function trialsToCsv(experiment) {
  const rows = ['essai;prediction;tirage;bonne_reponse;horodatage;nombre_formes;essais_prevus'];
  for (const t of experiment.trials) rows.push([t.number, SHAPES[t.prediction].name, SHAPES[t.actual].name, Number(t.hit), t.time, experiment.config.shapeCount, experiment.config.total].join(';'));
  return '\uFEFF' + rows.join('\r\n');
}
