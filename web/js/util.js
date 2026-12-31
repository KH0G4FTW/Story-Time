// Petits outils partagés : construction du DOM, icônes en pixels, feuilles, messages.

export const $ = (s, r = document) => r.querySelector(s);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className += ' ' + v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
export function add(e, kids) {
  for (const k of [kids].flat(9)) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}

// Icônes dessinées sur une grille de 11 x 11.
const GRID = {
  crane: '...........|...#####...|..#######..|..#######..|..#..#..#..|..#..#..#..|..###.###..|...#####...|...#.#.#...|...#.#.#...|...........',
  loupe: '...........|...####....|..#....#...|.#......#..|.#......#..|.#......#..|..#....##..|...#######.|.......###.|........###|.........#.',
  epee: '........###|.......####|......####.|.....####..|....####...|.#.####....|.#####.....|..###......|.#####.....|##..#......|#..........',
  fusee: '.....#.....|....###....|...#####...|...##.##...|...##.##...|...#####...|..#######..|.#########.|.#.#####.#.|....#.#....|....#.#....',
  masque: '...........|..#######..|.#########.|.#..###..#.|.#..###..#.|.#########.|..#######..|.##.###.##.|.##.#.#.##.|.##.###.##.|...........',
  ancre: '....###....|....#.#....|....###....|.....#.....|..#######..|.....#.....|.....#.....|.#...#...#.|.##..#..##.|..#######..|....###....',
  cactus: '....###....|....###....|.#..###....|##..###..#.|##..###..##|##..###..##|#######..##|.##########|....######.|....###....|..#######..',
  puce: '..#..#..#..|..#..#..#..|###########|..#######..|..##...##..|####...####|..##...##..|..#######..|###########|..#..#..#..|..#..#..#..',
  temple: '.....#.....|...#####...|.#########.|###########|...........|.##.###.##.|.##.###.##.|.##.###.##.|.##.###.##.|...........|###########',
  oeil: '...........|...........|...#####...|..#.....#..|.#..###..#.|#..##.##..#|.#..###..#.|..#.....#..|...#####...|...........|...........',
  feu: '.....#.....|.....##....|....###....|...####.#..|..#####.##.|..########.|.#########.|.####.####.|.###...###.|..##...##..|...##.##...',
  lune: '...####....|..###......|.###.......|.###.....#.|.###....###|.###.....#.|.####......|..####...#.|...#######.|.....###...|...........',
  de: '...........|.#########.|.#.......#.|.#.##.##.#.|.#.......#.|.#...#...#.|.#.......#.|.#.##.##.#.|.#.......#.|.#########.|...........',
  coeur: '...........|..##...##..|.####.####.|.#########.|.#########.|.#########.|..#######..|...#####...|....###....|.....#.....|...........',
  coeurvide: '...........|..##...##..|.#..#.#..#.|.#...#...#.|.#.......#.|.#.......#.|..#.....#..|...#...#...|....#.#....|.....#.....|...........',
  sac: '...........|....###....|...#...#...|..#######..|.#########.|.###...###.|.#########.|.#.......#.|.#########.|..#######..|...........',
  carnet: '...........|..########.|.##......#.|..#.####.#.|.##......#.|..#.####.#.|.##......#.|..#.##...#.|.##......#.|..########.|...........',
  cadenas: '...........|...#####...|...#...#...|...#...#...|.#########.|.####.####.|.###...###.|.####.####.|.####.####.|.#########.|...........',
  retour: '...........|.....#.....|....##.....|...##......|..#########|.##########|..#########|...##......|....##.....|.....#.....|...........',
  points: '...........|...........|...........|...........|.##.##.##..|.##.##.##..|...........|...........|...........|...........|...........',
  plus: '...........|....###....|....###....|....###....|.#########.|.#########.|.#########.|....###....|....###....|....###....|...........',
  envoyer: '...........|.##........|.####......|.######....|...######..|.#########.|...######..|.######....|.####......|.##........|...........',
  bas: '...........|....###....|....###....|....###....|....###....|.#########.|..#######..|...#####...|....###....|.....#.....|...........',
  suite: '...........|.#...#.....|.##..##....|.###.###...|.#########.|.##########|.#########.|.###.###...|.##..##....|.#...#.....|...........',
  stop: '...........|...........|..#######..|..#######..|..#######..|..#######..|..#######..|..#######..|..#######..|...........|...........',
  refaire: '...........|...####.#..|..#....##..|.#....###..|.#.........|.#.........|.#.......#.|.#.......#.|..#.....#..|...#####...|...........',
  gauche: '...........|......##...|.....##....|....##.....|...##......|..##.......|...##......|....##.....|.....##....|......##...|...........',
  droite: '...........|...##......|....##.....|.....##....|......##...|.......##..|......##...|.....##....|....##.....|...##......|...........',
  copier: '...........|.#######...|.#.....#...|.#.#######.|.#.#.....#.|.#.#.....#.|.#.#.....#.|.###.....#.|...#.....#.|...#######.|...........',
  voix: '...........|.....#...#.|....##.#..#|.####..#..#|.####..#..#|.####..#..#|.####..#..#|.####..#..#|....##.#..#|.....#...#.|...........',
  retenir: '...........|..#######..|..#######..|..#######..|..#######..|..#######..|..#######..|..###.###..|..##...##..|..#.....#..|...........',
  crayon: '...........|.......##..|......####.|.....####..|....####...|...####....|..####.....|.####......|.###.......|.#.........|...........',
  poubelle: '...........|....###....|.#########.|...........|..#######..|..#.#.#.#..|..#.#.#.#..|..#.#.#.#..|..#.#.#.#..|..#######..|...........',
  branche: '...........|.##.....##.|.##.....##.|.#......#..|.#.....#...|.#...##....|.###.......|.#.........|.##........|.##........|...........',
  reglages: '....###....|.#..###..#.|.#########.|..###.###..|###.....###|##.......##|###.....###|..###.###..|.#########.|.#..###..#.|....###....',
  pc: '...........|.#########.|.#.......#.|.#.......#.|.#.......#.|.#.......#.|.#########.|.....#.....|....###....|..#######..|...........',
  profil: '...........|....###....|...#####...|...#####...|...#####...|....###....|...........|..#######..|.#########.|.#########.|...........',
  etincelle: '...........|.....#.....|.....#.....|....###....|..#######..|.#########.|..#######..|....###....|.....#...#.|.....#..###|.........#.',
  coche: '...........|...........|.........#.|........##.|.......##..|.#....##...|.##..##....|..####.....|...##......|...........|...........',
  fermer: '...........|.##.....##.|..##...##..|...##.##...|....###....|....###....|...##.##...|..##...##..|.##.....##.|...........|...........',
  telecharger: '...........|....###....|....###....|....###....|..#######..|...#####...|....###....|.#...#...#.|.#.......#.|.#########.|...........',
  image: '...........|.#########.|.#.......#.|.#.##....#.|.#.##....#.|.#.....#.#.|.#..#.###.#|.#.#######.|.#########.|...........|...........',
  livre: '...........|.####.####.|.#..###..#.|.#...#...#.|.#...#...#.|.#...#...#.|.#...#...#.|.###.#.###.|....###....|...........|...........',
};
const PATHS = {};
export function icon(name) {
  if (!PATHS[name]) {
    let d = '';
    GRID[name].split('|').forEach((row, y) => {
      for (const m of row.matchAll(/#+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    PATHS[name] = d;
  }
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 11 11');
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name]);
  s.append(p);
  return s;
}
export const iconBtn = (name, label, onclick, cls = '') =>
  h('button.ib', { type: 'button', 'aria-label': label, title: label, onclick, class: cls }, icon(name));
export const btn = (label, onclick, cls = '', ic) =>
  h('button.btn', { type: 'button', onclick, class: cls }, ic && icon(ic), h('span', null, label));

export function toast(text, ms = 3200) {
  const t = h('div.toast', null, text);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}

// Feuille qui monte du bas. Renvoie une fonction de fermeture.
const open = [];
export function sheet(title, content, { onclose } = {}) {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    open.splice(open.indexOf(close), 1);
    veil.remove();
    onclose && onclose();
  };
  const body = h('div.feuille-corps');
  const box = h('div.feuille', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.feuille-tete', null, h('h2', null, title), iconBtn('fermer', 'Fermer', close)), body);
  const veil = h('div.voile', { onclick: e => e.target === veil && close() }, box);
  add(body, typeof content === 'function' ? content(close) : content);
  $('#couche').append(veil);
  open.push(close);
  return close;
}
export const closeTopSheet = () => { const c = open[open.length - 1]; if (c) c(); return !!c; };
export const closeAllSheets = () => { while (open.length) open[open.length - 1](); };

export const menu = (title, items) => sheet(title, close => h('div.menu', null, items.filter(Boolean).map(([ic, label, fn, cls]) =>
  h('button', { type: 'button', class: cls || '', onclick: () => { close(); fn(); } }, icon(ic), h('span', null, label)))));

export const confirmer = (title, text, action, cls = 'danger') => new Promise(res => {
  let v = false;
  sheet(title, close => [h('p', null, text), h('div.rang', null,
    btn('Annuler', close, 'calme'), btn(action, () => { v = true; close(); }, cls))], { onclose: () => res(v) });
});

export function autosize(t) {
  const f = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  t.addEventListener('input', f);
  requestAnimationFrame(f);
  return t;
}

export function quand(ts) {
  if (!ts) return '';
  const d = new Date(ts), n = new Date(), j = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
  if (j <= 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (j === 1) return 'hier';
  if (j < 7) return d.toLocaleDateString('fr-FR', { weekday: 'long' });
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
export const go = o => (o / 1e9).toFixed(1).replace('.', ',') + ' Go';

export const nomComplet = c => [c.prenom, c.nom].filter(Boolean).join(' ') || 'Sans nom';

// Photo réduite avant stockage : l'app reste légère même avec beaucoup de personnages.
export async function lirePhoto(file, max = 900) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    const c = h('canvas');
    c.width = Math.round(im.naturalWidth * k);
    c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d');
    x.fillStyle = '#2a0b11';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .86);
  } finally { URL.revokeObjectURL(url); }
}
export const portrait = (p, cls = '') => p.photo
  ? h('img', { src: p.photo, alt: '', class: cls, style: `object-position:${p.cadre || '50% 20%'}` })
  : h('div.initiale', { class: cls, 'aria-hidden': 'true' }, (p.prenom || p.nom || '?')[0].toUpperCase());

export function choisirFichier(accept) {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, style: 'display:none' });
    i.onchange = () => { res(i.files[0] || null); i.remove(); };
    i.addEventListener('cancel', () => { res(null); i.remove(); });
    document.body.append(i);
    i.click();
  });
}
