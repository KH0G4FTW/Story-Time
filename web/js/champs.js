// Champs de formulaire et choix de photo, communs aux personnages et aux profils.
import { h, icon, btn, autosize, lirePhoto, choisirFichier, toast } from './util.js';

export function champ(o, cle, titre, { aide, lignes = 1, liste, type, requis } = {}) {
  const id = 'c-' + cle;
  const maj = e => { o[cle] = e.target.value; };
  const zone = lignes > 1
    ? autosize(h('textarea', { id, rows: lignes, placeholder: aide || '', value: o[cle] || '', oninput: maj }))
    : h('input', { id, type: type || 'text', placeholder: aide || '', value: o[cle] || '', oninput: maj, autocomplete: 'off', required: requis, 'data-liste': liste ? '1' : null });
  const e = h('div.champ', null, h('label', { for: id }, titre), zone);
  if (liste) e.append(h('div.puces', null, liste.map(v => h('button', { type: 'button', onclick: () => { zone.value = o[cle] = v; zone.dispatchEvent(new Event('input')); } }, v))));
  e.maj = () => { zone.value = o[cle] || ''; zone.dispatchEvent(new Event('input')); };
  return e;
}

// Photo : on touche pour choisir, on fait glisser pour recadrer.
export function champPhoto(o) {
  const cadre = h('div.photo');
  const rendre = () => {
    if (!o.photo) {
      cadre.replaceChildren(h('button.vide', { type: 'button', onclick: choisir }, icon('image'), h('span', null, 'Ajouter une photo')));
      return;
    }
    const im = h('img', { src: o.photo, alt: 'Photo choisie', draggable: 'false', style: `object-position:${o.cadre || '50% 20%'}` });
    let d = null;
    im.onpointerdown = e => { const [x, y] = (o.cadre || '50% 20%').split(' ').map(parseFloat); d = { x: e.clientX, y: e.clientY, px: x, py: y }; im.setPointerCapture(e.pointerId); };
    im.onpointermove = e => {
      if (!d) return;
      const r = im.getBoundingClientRect(), b = v => Math.min(100, Math.max(0, v));
      o.cadre = `${b(d.px - (e.clientX - d.x) / r.width * 100).toFixed(1)}% ${b(d.py - (e.clientY - d.y) / r.height * 100).toFixed(1)}%`;
      im.style.objectPosition = o.cadre;
    };
    im.onpointerup = im.onpointercancel = () => { d = null; };
    cadre.replaceChildren(im);
  };
  const choisir = async () => {
    const f = await choisirFichier('image/*');
    if (!f) return;
    try { o.photo = await lirePhoto(f); o.cadre = '50% 20%'; rendre(); boutons(); } catch { toast("Cette image ne s'ouvre pas. Essaie une photo JPG ou PNG."); }
  };
  const barre = h('div.photo-actions');
  const boutons = () => barre.replaceChildren(...(o.photo ? [h('p.aide', null, 'Fais glisser la photo pour la recadrer.'),
    h('div.rang', null, btn('Changer', choisir, 'calme petit'), btn('Retirer', () => { o.photo = ''; rendre(); boutons(); }, 'calme petit'))] : []));
  rendre(); boutons();
  const e = h('div.champ-photo', null, cadre, barre);
  e.maj = () => { rendre(); boutons(); };
  return e;
}
export const SEXES = ['Femme', 'Homme', 'Autre'];

export function choix(titre, options, valeur, f, aide) {
  const g = h('div.choix', { role: 'radiogroup', 'aria-label': titre });
  const rendre = v => g.replaceChildren(...options.map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === v), onclick: () => { rendre(k); f(k); } }, t)));
  rendre(valeur);
  return h('div.champ', null, h('div.etiquette', null, titre), g, aide && h('p.aide', null, aide));
}
export function curseur(titre, min, max, pas, valeur, f, dire = v => String(v).replace('.', ',')) {
  const out = h('output', null, dire(valeur));
  const id = 'r-' + titre.replace(/\W/g, '');
  return h('div.champ', null, h('div.etiquette', null, h('label', { for: id }, titre), out),
    h('input', { id, type: 'range', min: String(min), max: String(max), step: String(pas), value: String(valeur), oninput: e => { out.textContent = dire(+e.target.value); f(+e.target.value); } }));
}
export function bascule(titre, valeur, f, aide) {
  const b = h('button.bascule', { type: 'button', role: 'switch', 'aria-checked': String(!!valeur) }, h('span', null, h('span', null, titre), aide && h('span.aide', null, aide)), h('span.levier'));
  b.onclick = () => { valeur = !valeur; b.setAttribute('aria-checked', String(valeur)); f(valeur); };
  return b;
}
