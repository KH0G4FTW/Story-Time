// Cartes de personnage SillyTavern (PNG ou JSON) : lecture et écriture.
import { nomComplet } from './util.js';

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const deB64 = t => new TextDecoder().decode(Uint8Array.from(atob(t), c => c.charCodeAt(0)));

function carteDansPng(b) {
  const v = new DataView(b.buffer);
  const vus = {};
  for (let p = 8; p + 12 <= b.length;) {
    const n = v.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (type === 'tEXt') {
      const d = b.subarray(p + 8, p + 8 + n), z = d.indexOf(0);
      vus[new TextDecoder('latin1').decode(d.subarray(0, z)).toLowerCase()] = new TextDecoder('latin1').decode(d.subarray(z + 1));
    }
    if (type === 'IEND') break;
    p += 12 + n;
  }
  const t = vus.ccv3 || vus.chara;
  if (!t) throw new Error("Cette image ne contient pas de fiche de personnage.");
  return JSON.parse(deB64(t));
}

export async function importer(fichier) {
  const b = new Uint8Array(await fichier.arrayBuffer());
  const png = b[0] === 0x89 && b[1] === 0x50;
  let j;
  try { j = png ? carteDansPng(b) : JSON.parse(new TextDecoder().decode(b)); } catch (e) {
    throw e instanceof SyntaxError ? new Error("Ce fichier n'est pas une carte de personnage.") : e;
  }
  const d = j.data || j;
  const st = d.extensions && d.extensions.storytime;
  if (st) return { fiche: { ...st }, image: png ? fichier : null };
  if (!d.name && !d.char_name) throw new Error("Ce fichier n'est pas une carte de personnage.");
  const [prenom, ...reste] = String(d.name || d.char_name).trim().split(/\s+/);
  return {
    fiche: {
      prenom, nom: reste.join(' '), comportement: d.personality || '', details: [d.description || d.char_persona, d.mes_example && 'Exemples de dialogue :\n' + d.mes_example.replace(/<START>/gi, '').trim()].filter(Boolean).join('\n\n'),
      scene: d.scenario || d.world_scenario || '', premier: d.first_mes || d.char_greeting || '',
    },
    image: png ? fichier : null,
  };
}

export async function exporterPng(c) {
  const { photo, id, creeLe, vuLe, cuir, cadre, ...st } = c;
  const lignes = [c.age && 'Âge : ' + c.age, c.sexe && 'Sexe : ' + c.sexe, c.interets && "Centres d'intérêt : " + c.interets, c.obsessions && 'Obsessions : ' + c.obsessions, c.naimepas && "N'aime pas : " + c.naimepas, c.details].filter(Boolean);
  const carte = { spec: 'chara_card_v2', spec_version: '2.0', data: { name: nomComplet(c), description: lignes.join('\n'), personality: c.comportement || '', scenario: c.scene || '', first_mes: c.premier || '', mes_example: '', creator_notes: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: 'Story Time', character_version: '1', extensions: { storytime: st } } };
  const toile = document.createElement('canvas');
  toile.width = 600; toile.height = 800;
  const x = toile.getContext('2d');
  x.fillStyle = '#7a1420'; x.fillRect(0, 0, 600, 800);
  if (photo) {
    const im = new Image(); im.src = photo; await im.decode();
    const k = Math.max(600 / im.width, 800 / im.height), [px, py] = (cadre || '50% 20%').split(' ').map(v => parseFloat(v) / 100);
    x.drawImage(im, (600 - im.width * k) * px, (800 - im.height * k) * py, im.width * k, im.height * k);
  }
  const png = new Uint8Array(await (await new Promise(r => toile.toBlob(r, 'image/png'))).arrayBuffer());
  const texte = new TextEncoder().encode('tEXtchara\0' + b64(new TextEncoder().encode(JSON.stringify(carte))));
  const bloc = new Uint8Array(texte.length + 8), v = new DataView(bloc.buffer);
  v.setUint32(0, texte.length - 4); bloc.set(texte, 4); v.setUint32(texte.length + 4, crc(texte));
  const fin = png.length - 12, out = new Uint8Array(png.length + bloc.length);
  out.set(png.subarray(0, fin)); out.set(bloc, fin); out.set(png.subarray(fin), fin + bloc.length);
  return b64(out);
}
export const enBase64 = t => b64(new TextEncoder().encode(t));
