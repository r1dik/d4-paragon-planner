/* Paragon optimizer engine. Season 16, patch 3.3.0.74415 data. */
(function (G) {
'use strict';
const N = 21, NN = 441;
const ELEMENTS = ['Physical', 'Fire', 'Lightning', 'Cold', 'Poison', 'Shadow', 'Holy'];
const ATTRS = ['Strength', 'Intelligence', 'Willpower', 'Dexterity'];
// From PlayerClass/*.pcl arCoreStatBenefit: [main stat, crit-chance stat, resource stat]
const CLASSES = {
  Barbarian:   { file: 'barbarian',   main: 0, crit: 3, res: 2, cls: 2 },
  Druid:       { file: 'druid',       main: 2, crit: 3, res: 1, cls: 1 },
  Necromancer: { file: 'necromancer', main: 1, crit: 3, res: 2, cls: 4 },
  Paladin:     { file: 'paladin',     main: 0, crit: 1, res: 2, cls: 6 },
  Rogue:       { file: 'rogue',       main: 3, crit: 1, res: 0, cls: 3 },
  Sorcerer:    { file: 'sorcerer',    main: 1, crit: 3, res: 2, cls: 0 },
  Spiritborn:  { file: 'spiritborn',  main: 3, crit: 0, res: 1, cls: 5 },
  Warlock:     { file: 'warlock',     main: 2, crit: 0, res: 1, cls: 7 },
};
// channels
const A = 0, CD = 1, CC = 2, V = 3, AS = 4, LNM = 5, LIFEP = 6, FLATLIFE = 7, ARMP = 8, RES = 9,
  DODGE = 10, BLOCK = 11, BLOCKDR = 12, HEAL = 13, LNDR = 14, FORT = 15, BARR = 16, UTIL = 17,
  STR = 18, INT = 19, WIL = 20, DEX = 21, NCH = 22;
const CORE = { Strength_Core: STR, Intelligence_Core: INT, Willpower_Core: WIL, Dexterity_Core: DEX };

// Conditions the player sets (uptime 0..1)
const COND_DEFAULTS = {
  elite: 0.35, cc: 0.6, vuln: 0.7, enemyHealthy: 0.3, enemyInjured: 0.35, selfHealthy: 0.6,
  fortified: 0.5, barrier: 0.4, dot: 0.5, overpower: 0.1, shapeshift: 1, swap: 0.5,
};
const KEYWORD_COND = {
  vulnerable: 'vuln', healthy: 'enemyHealthy', injured: 'enemyInjured', fortify: 'fortified', fortified: 'fortified',
  overpower: 'overpower', crowdcontrol: 'cc', barrier: 'barrier', elite: 'elite', bleed: 'dot',
};

const norm = s => String(s || '').replace(/^Subpower\s+/i, '').replace(/^(Keyword_|Search_|Skill_)/, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

function pretty(s) {
  return String(s).replace(/^Subpower\s+/i, '').replace(/^(Keyword_|Search_|Skill_)/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
}

function elementIn(text) {
  for (const e of ELEMENTS) if (new RegExp('\\b' + e + '\\b', 'i').test(text || '')) return e;
  if (/non-physical/i.test(text || '')) return 'NonPhysical';
  return null;
}
const WEAPONS = ['Axe', 'Sword', 'Mace', 'Flail', 'Polearm', 'Two-Handed', 'Dagger', 'Bow', 'Crossbow', 'Staff', 'Wand', 'Scythe', 'Glaive', 'Quarterstaff', 'Shield', 'Focus', 'Totem'];
function weaponIn(text) {
  for (const w of WEAPONS) if (new RegExp('\\b' + w + '\\b', 'i').test(text || '')) return w;
  return null;
}

// ---------- effect of one attribute ----------
// returns array of [channel, value] or [] ; ctx = {build, cond, mult:false}
function attrEffect(a, pn, v, text, ctx, multiplicative) {
  const b = ctx.build, c = ctx.cond, out = [];
  const tagOn = t => t != null && b.tags.has(norm(t));
  const el = b.element;
  const add = (ch, val) => { if (val) out.push([ch, val]); };
  const dmg = (val, u) => {
    if (!val || !u) return;
    if (multiplicative) add(LNM, Math.log(1 + val * u));
    else add(A, val * u);
  };
  const name = multiplicative ? a.replace(/^Multiplicative_/, '') : a;
  const pe = pn || elementIn(text);
  switch (name) {
    case 'Damage_Percent_All_From_Skills': dmg(v, 1); break;
    case 'Damage_Type_Percent_Bonus': dmg(v, pe === el ? 1 : 0); break;
    case 'NonPhysical_Damage_Percent_Bonus': case 'Nonphysical_Damage_Percent_Bonus': dmg(v, el !== 'Physical' ? 1 : 0); break;
    case 'Damage_Percent_Bonus_Per_Skill_Tag': case 'Power_Damage_Percent_Bonus':
    case 'Imbued_Skill_Damage_Percent_Bonus': case 'Warlock_Demonform_Damage_Bonus':
    case 'Warlock_Shadowform_Damage_Bonus': case 'Paladin_Arbiter_WingStrike_Damage': {
      let t = pn;
      if (name === 'Imbued_Skill_Damage_Percent_Bonus') t = 'Imbued';
      if (name === 'Warlock_Demonform_Damage_Bonus') t = 'Demonform';
      if (name === 'Warlock_Shadowform_Damage_Bonus') t = 'Shadowform';
      if (name === 'Paladin_Arbiter_WingStrike_Damage') t = 'Arbiter';
      dmg(v, tagOn(t) ? 1 : 0); break;
    }
    case 'Damage_Percent_Bonus_To_Targets_Affected_By_Skill_Tag': dmg(v, tagOn(pn) ? 0.8 : 0); break;
    case 'Damage_Percent_Bonus_While_Affected_By_Power': dmg(v, tagOn(pn) ? 0.8 : 0); break;
    case 'Damage_Percent_Bonus_While_Volatile': dmg(v, tagOn('Volatility') ? 0.8 : 0); break;
    case 'Damage_Percent_Bonus_Per_Shapeshift_Form': case 'Damage_Percent_Bonus_While_Shapeshifted': dmg(v, tagOn('Shapeshift') ? c.shapeshift : 0); break;
    case 'Damage_Percent_Bonus_Vs_Elites': dmg(v, c.elite); break;
    case 'Damage_Percent_Bonus_Vs_CC_All': case 'Damage_Percent_Bonus_Vs_CC_Target': dmg(v, c.cc); break;
    case 'Damage_Bonus_At_High_Health': dmg(v, c.selfHealthy); break;
    case 'Damage_Bonus_To_High_Health': dmg(v, c.enemyHealthy); break;
    case 'Damage_Bonus_To_Low_Health': dmg(v, c.enemyInjured); break;
    case 'Damage_Bonus_To_Near': dmg(v, b.range === 'melee' ? 1 : 0.15); break;
    case 'Damage_Bonus_To_Far': dmg(v, b.range === 'ranged' ? 0.9 : 0.05); break;
    case 'Damage_Percent_Bonus_When_Fortified': dmg(v, c.fortified); break;
    case 'Damage_Increase_While_Having_Shield': dmg(v, c.barrier); break;
    case 'Damage_Percent_Bonus_When_Weapon_Swapping': dmg(v, c.swap); break;
    case 'DOT_DPS_Bonus_Percent': dmg(v, c.dot); break;
    case 'DOT_DPS_Bonus_Percent_Per_Damage_Type': dmg(v, pe === el ? c.dot : 0); break;
    case 'Damage_Percent_Bonus_Against_Dot_Type': dmg(v, pe === el || !pe ? c.dot : 0); break;
    case 'Damage_Percent_Bonus_Per_Weapon_Requirement': dmg(v, b.weapons.has(norm(weaponIn(text))) ? 1 : 0); break;
    case 'Overpower_Damage_Bonus_Per_Stack': dmg(v, c.overpower * 3); break;
    case 'Vulnerable_Health_Damage_Bonus':
      if (multiplicative) add(LNM, Math.log(1 + v * c.vuln)); else add(V, v); break;
    case 'Crit_Damage_Percent':
      if (multiplicative) add(LNM, Math.log(1 + v * 0.35)); else add(CD, v); break;
    case 'Crit_Damage_Percent_Per_Skill_Tag': if (tagOn(pn)) add(CD, v); break;
    case 'Crit_Percent_Bonus': add(CC, v); break;
    case 'Attack_Speed_Percent_Bonus': add(AS, v); break;
    case 'Attack_Speed_Percent_Bonus_Per_Skill_Tag': if (tagOn(pn)) add(AS, v); break;
    case 'Pet_Attack_Speed_Bonus_Percent': case 'NecroArmy_Pet_Type_Attack_Speed_Bonus_Pct': if (tagOn('Summon') || tagOn('Companion') || tagOn('Minion')) add(AS, v * 0.5); break;
    case 'Armor_Percent': add(ARMP, v); break;
    case 'Resistance_All_Bonus_Percent': add(RES, v); break;
    case 'Hitpoints_Max_Percent_Bonus': add(LIFEP, v); break;
    case 'Flat_Hitpoints_Max_Bonus': add(FLATLIFE, v); break;
    case 'Block_Chance': add(BLOCK, v); break;
    case 'Block_Damage_Percent_Bonus': add(BLOCKDR, v); break;
    case 'Dodge_Chance_Bonus': case 'Dodge_Chance_Bonus_Additive': add(DODGE, v); break;
    case 'Bonus_Healing_Received_Percent': add(HEAL, v); break;
    case 'Blood_Orb_Pickup_Healing_Percent_Bonus': add(HEAL, v * 0.2); break;
    case 'Barrier_Bonus_Percent': add(BARR, v); break;
    case 'Fortified_Health_Application_Bonus': add(FORT, v); break;
    case 'Power_Cooldown_Reduction_Percent_All': add(UTIL, v * 1.0); break;
    case 'Skill_Tag_Cooldown_Reduction_Percent': if (tagOn(pn)) add(UTIL, v); break;
    case 'Resource_Cost_Reduction_Percent_All': add(UTIL, v * 1.0); break;
    case 'Resource_Gain_And_Regen_Bonus_Percent_All_Primary': case 'Resource_Gain_Bonus_Percent_All_Primary': add(UTIL, v * 0.7); break;
    case 'Resource_All_Primary_Max_Bonus': case 'Resource_Max_Bonus': add(UTIL, v * 0.002); break;
    case 'Resource_On_Kill': add(UTIL, v * 0.003); break;
    case 'Combat_Effect_Chance_Bonus': add(UTIL, v * 0.5); break;
    case 'Movement_Bonus_Run_Speed': add(UTIL, v * 0.3); break;
    case 'CC_Duration_Reduction': add(UTIL, v * 0.3); break;
    case 'AoE_Size_Bonus_Per_Power': case 'Power_Duration_Bonus_Pct': case 'Bonus_Percent_Per_Power':
      if (tagOn(pn)) add(UTIL, v * 0.4); break;
    case 'Trap_Arm_Time_Reduction_Seconds': if (tagOn('Trap')) add(UTIL, 0.02); break;
    default:
      if (CORE[a] != null) add(CORE[a], v);
  }
  return out;
}

function vec() { return new Float64Array(NCH); }
function addEff(vv, effs, scale) { for (const [ch, x] of effs) vv[ch] += x * (scale == null ? 1 : scale); }

// ---------- powers (legendary nodes, glyph threshold powers) ----------
const MULT_RE = /(\d+(?:\.\d+)?)%\[x\]/g;
function parsePower(desc, tags) {
  const p = { mults: [], dr: 0, life: 0, armor: 0, res: 0, dyn: null, scored: true };
  const d = desc || '';
  let m;
  while ((m = MULT_RE.exec(d))) p.mults.push(parseFloat(m[1]) / 100);
  const dbl = /(\d+(?:\.\d+)?)% chance to deal double/i.exec(d);
  if (dbl) p.mults.push(parseFloat(dbl[1]) / 100);
  const dyn = /equal to (\d+(?:\.\d+)?)% of your (Damage Reduction granted from Armor|Block chance|Bonus Attack Speed)/i.exec(d);
  if (dyn) p.dyn = { k: parseFloat(dyn[1]) / 100, src: /Armor/i.test(dyn[2]) ? 'armor' : /Block/i.test(dyn[2]) ? 'block' : 'as' };
  const g = (re) => { const r = re.exec(d); return r ? parseFloat(r[1]) / 100 : 0; };
  p.dr = g(/(\d+(?:\.\d+)?)% Damage Reduction(?! granted)/i);
  p.life = g(/(\d+(?:\.\d+)?)% (?:increased )?Maximum Life/i);
  p.armor = g(/(\d+(?:\.\d+)?)% (?:increased |bonus )?(?:Total )?Armor\b/i);
  p.res = g(/(\d+(?:\.\d+)?)% (?:increased )?(?:to )?(?:All )?Resistance/i);
  if (!p.mults.length && !p.dyn && !p.dr && !p.life && !p.armor && !p.res) p.scored = false;
  p.tags = (tags || []).filter(t => /^Keyword_|^Skill_/.test(t)).map(norm);
  return p;
}
// default uptime for a power given build
function powerDefaultUptime(p, build, cond, desc) {
  const els = ELEMENTS.filter(e => new RegExp('\\b' + e + '\\b', 'i').test(desc || ''));
  if (/\bBurning\b/i.test(desc || '')) els.push('Fire');
  if (/\b(Chill|Frozen|Freeze)\b/i.test(desc || '')) els.push('Cold');
  if (/\bPoison(ed)?\b/i.test(desc || '')) els.push('Poison');
  if (els.length && !els.includes(build.element) && !(/non-physical/i.test(desc || '') && build.element !== 'Physical')) return 0;
  if (!p.tags.length) return /Elite/i.test(desc) ? cond.elite : 1;
  let u = 0, skillish = false;
  for (const t of p.tags) {
    if (KEYWORD_COND[t]) u = Math.max(u, cond[KEYWORD_COND[t]]);
    else { skillish = true; if (build.tags.has(t)) u = 1; }
  }
  if (!skillish && u === 0) u = 0.5;
  return u;
}
function powerEffects(p, u) {
  const out = [];
  if (!u) return out;
  if (p.mults.length) {
    const s = [...p.mults].sort((a, b) => b - a);
    let tot = Math.log(1 + s[0] * u);
    for (let i = 1; i < s.length; i++) tot += Math.log(1 + s[i] * u * 0.5);
    out.push([LNM, tot]);
  }
  if (p.dr) out.push([LNDR, Math.log(1 - Math.min(0.9, p.dr * u))]);
  if (p.life) out.push([LIFEP, p.life * u]);
  if (p.armor) out.push([ARMP, p.armor * u]);
  if (p.res) out.push([RES, p.res * u]);
  return out;
}

// ---------- geometry ----------
function rot(r, c, k) { for (let i = 0; i < k; i++) { const t = r; r = c; c = N - 1 - t; } return [r, c]; }
function sideOf(r, c) { return r === 0 ? 'top' : r === N - 1 ? 'bottom' : c === 0 ? 'left' : c === N - 1 ? 'right' : null; }
const OPP = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const STEP = { top: [-1, 0], bottom: [1, 0], left: [0, -1], right: [0, 1] };

function rotatedGrid(board, k) {
  const g = new Array(NN).fill(null);
  for (let i = 0; i < NN; i++) {
    const id = board.grid[i]; if (!id) continue;
    const [r, c] = rot((i / N) | 0, i % N, k);
    g[r * N + c] = id;
  }
  return g;
}
function bfsLocal(grid, from) {
  const d = new Int16Array(NN).fill(-1); const q = [from]; d[from] = 0;
  while (q.length) {
    const i = q.shift(), r = (i / N) | 0, c = i % N;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
      const j = rr * N + cc; if (grid[j] && d[j] < 0) { d[j] = d[i] + 1; q.push(j); }
    }
  }
  return d;
}

// ---------- model ----------
function Model(classData, glyphData, settings) {
  this.cd = classData; this.gd = glyphData; this.s = settings;
  this.cls = CLASSES[settings.cls];
  this.build = {
    element: settings.element, range: settings.range,
    tags: new Set((settings.tags || []).map(norm)),
    weapons: new Set((settings.weapons || []).map(norm)),
  };
  this.cond = Object.assign({}, COND_DEFAULTS, settings.cond || {});
  this.ctx = { build: this.build, cond: this.cond };
  this.nodeCache = new Map();
  this.glyphs = glyphData.glyphs.filter(g => g.classes[this.cls.cls]);
  this.powerOverride = settings.powerUptime || {};
}
Model.prototype.nodeInfo = function (id, equipIdx) {
  const key = id + '@' + equipIdx;
  let x = this.nodeCache.get(key); if (x) return x;
  const n = this.cd.nodes[id];
  x = { id, k: n.k, name: n.name, base: vec(), bonus: null, thrAttr: -1, thrVal: 0, power: null, puptime: 0 };
  for (const at of n.attrs || []) addEff(x.base, attrEffect(at.a, at.pn, at.v, at.t, this.ctx, false));
  if (n.k === 'rare' && n.bonus && n.bonus.length && n.thr && n.thr.length) {
    x.bonus = vec();
    for (const bi of n.bonus) { const at = n.attrs[bi]; if (at) addEff(x.bonus, attrEffect(at.a, at.pn, at.v, at.t, this.ctx, false)); }
    const t = n.thr[0]; x.thrAttr = ATTRS.indexOf(t.attr); x.thrVal = t.byBoard[Math.min(4, equipIdx)];
  }
  if (n.k === 'legendary') {
    const p = parsePower(n.desc, n.tags); x.power = p;
    const u = this.powerOverride[id] != null ? this.powerOverride[id] : powerDefaultUptime(p, this.build, this.cond, n.desc);
    x.puptime = u;
    addEff(x.base, powerEffects(p, u));
    if (p.dyn) x.dyn = { k: p.dyn.k * u, src: p.dyn.src };
  }
  this.nodeCache.set(key, x); return x;
};
Model.prototype.legendaryList = function () {
  const out = [];
  for (const [id, n] of Object.entries(this.cd.nodes)) if (n.k === 'legendary') {
    const x = this.nodeInfo(id, 1);
    out.push({ id, name: n.name, desc: n.desc, uptime: x.puptime, scored: x.power.scored || !!x.power.dyn });
  }
  return out;
};
// glyph at given level -> static description of effects
Model.prototype.glyphInfo = function (g) {
  const L = this.s.glyphLevel, gi = { id: g.id, name: (/^Rare_(\w+?)_Generic$/.exec(g.name) ? { Str: 'Strength', Int: 'Intelligence', Dex: 'Dexterity', Will: 'Willpower' }[/^Rare_(\w+?)_Generic$/.exec(g.name)[1]] + ' glyph' : g.name), conv: [], boost: [], thr: [], leg: vec(), legOn: L >= 50, power: null, pu: 0 };
  for (const a of g.affixes) {
    const scal = a.start + a.per * Math.max(0, L - 1);
    if (a.op === 2 && a.src) {
      const perPoint = (a.budget || 0) * scal; // value per attribute point
      const effs = attrEffect(a.dst, a.dstp, perPoint, a.text, this.ctx, false);
      gi.conv.push({ src: ATTRS.indexOf(a.src), effs, perPoint, text: a.text });
    } else if (a.op === 1) {
      gi.boost.push({ rarity: a.nodeRarity, pct: (a.budget || 0.001) * scal, affects: a.affects });
    } else if (a.op === 5) {
      const p = parsePower(a.desc, a.tags); gi.power = p; gi.powerDesc = a.desc;
      const ov = this.powerOverride[g.id];
      const u = ov != null ? ov : powerDefaultUptime(p, this.build, this.cond, a.desc);
      gi.pu = u; gi.powerEff = powerEffects(p, u);
      for (const t of a.thr || []) if (!t.cls || t.cls[this.cls.cls]) { gi.thr.push({ attr: ATTRS.indexOf(t.attr), val: t.byBoard[0] }); break; }
      if (!gi.thr.length && a.thr && a.thr[0]) gi.thr.push({ attr: ATTRS.indexOf(a.thr[0].attr), val: a.thr[0].byBoard[0] });
    } else if (a.op === 4 && L >= 50) {
      const val = a.start + a.per * L;
      addEff(gi.leg, attrEffect(a.dst, a.dstp, val, a.text, this.ctx, true));
    }
  }
  return gi;
};

// ---------- world (placed boards) ----------
function World(model, boardIds) {
  this.m = model; this.boards = []; this.n = 0;
  const cd = model.cd;
  const byId = Object.fromEntries(cd.boards.map(b => [b.id, b]));
  const start = cd.boards.find(b => b.start);
  this.place(start, 0, 0, 0, -1, -1, -1);
  for (const bid of boardIds) {
    const b = byId[bid]; if (!b || b.start) continue;
    if (this.boards.length >= 5) break;
    this.attachBest(b);
  }
  this.finish();
}
World.prototype.place = function (b, k, R0, C0, parent, parentGate, entry) {
  const grid = rotatedGrid(b, k);
  const p = { b, k, R0, C0, grid, parent, parentGate, entry, equip: this.boards.length, used: new Set() };
  if (parentGate >= 0) this.boards[parent].used.add(parentGate);
  // anchor = entry gate (or start node) local index
  if (entry < 0) p.anchor = grid.findIndex(id => id && this.m.cd.nodes[id].k === 'start');
  else p.anchor = entry;
  p.dist = bfsLocal(grid, p.anchor);
  this.boards.push(p);
  return p;
};
World.prototype.overlaps = function (R0, C0) {
  return this.boards.some(p => Math.abs(p.R0 - R0) < N && Math.abs(p.C0 - C0) < N);
};
World.prototype.attachBest = function (b) {
  const cd = this.m.cd; let best = null;
  const gateIdx = b.grid.map((id, i) => id && cd.nodes[id].k === 'gate' ? i : -1).filter(i => i >= 0);
  const legIdx = b.grid.findIndex(id => id && cd.nodes[id].k === 'legendary');
  const sockIdx = b.grid.findIndex(id => id && cd.nodes[id].k === 'socket');
  for (let pi = 0; pi < this.boards.length; pi++) {
    const p = this.boards[pi];
    for (let gi = 0; gi < NN; gi++) {
      const id = p.grid[gi]; if (!id || cd.nodes[id].k !== 'gate' || gi === p.anchor || p.used.has(gi)) continue;
      const side = sideOf((gi / N) | 0, gi % N); if (!side || p.dist[gi] < 0) continue;
      const [dr, dc] = STEP[side];
      const nR = p.R0 + ((gi / N) | 0) + dr, nC = p.C0 + (gi % N) + dc;
      for (const eg of gateIdx) {
        for (let k = 0; k < 4; k++) {
          const [er, ec] = rot((eg / N) | 0, eg % N, k);
          if (sideOf(er, ec) !== OPP[side]) continue;
          const R0 = nR - er, C0 = nC - ec;
          if (this.overlaps(R0, C0)) continue;
          const d = bfsLocal(b.grid, eg);
          const cost = p.dist[gi] + pi * 2 + (legIdx >= 0 ? d[legIdx] : 0) + (sockIdx >= 0 ? d[sockIdx] * 0.6 : 0);
          if (!best || cost < best.cost) {
            const [lr, lc] = rot((eg / N) | 0, eg % N, k);
            best = { cost, k, R0, C0, pi, gi, entry: lr * N + lc };
          }
        }
      }
    }
  }
  if (best) this.place(b, best.k, best.R0, best.C0, best.pi, best.gi, best.entry);
};
World.prototype.finish = function () {
  // world node ids: p*441+i
  const m = this.m; const cnt = this.boards.length * NN;
  this.size = cnt;
  this.exists = new Uint8Array(cnt);
  this.cost = new Uint8Array(cnt).fill(1);
  this.info = new Array(cnt);
  this.adj = new Array(cnt);
  for (let p = 0; p < this.boards.length; p++) {
    const B = this.boards[p];
    for (let i = 0; i < NN; i++) {
      const id = B.grid[i]; if (!id) continue;
      const w = p * NN + i; this.exists[w] = 1;
      this.info[w] = m.nodeInfo(id, B.equip);
      const nb = []; const r = (i / N) | 0, c = i % N;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
        if (B.grid[rr * N + cc]) nb.push(p * NN + rr * N + cc);
      }
      this.adj[w] = nb;
    }
    if (B.parent >= 0) {
      const a = B.parent * NN + B.parentGate, e = p * NN + B.entry;
      this.adj[a].push(e); this.adj[e].push(a);
      this.cost[e] = 0; // entry gate comes with the attachment
    }
  }
  this.startNode = this.boards[0].anchor;
  // sockets
  this.sockets = [];
  for (let p = 0; p < this.boards.length; p++) {
    const B = this.boards[p];
    const si = B.grid.findIndex(id => id && m.cd.nodes[id].k === 'socket');
    if (si >= 0) this.sockets.push({ p, i: si, w: p * NN + si, glyph: null });
  }
};
World.prototype.inRadius = function (sock, w, r) {
  const p = (w / NN) | 0; if (p !== sock.p) return false;
  const i = w % NN; const dr = Math.abs(((i / N) | 0) - ((sock.i / N) | 0)), dc = Math.abs((i % N) - (sock.i % N));
  return dr + dc <= r && w !== sock.w;
};
World.prototype.label = function (w) {
  const x = this.info[w]; const n = this.m.cd.nodes[x.id];
  if (n.k === 'rare' || n.k === 'legendary' || n.k === 'socket' || n.k === 'gate' || n.k === 'start') return n.name;
  return (n.attrs || []).map(a => attrLabel(a)).join(', ');
};
function attrLabel(a) {
  const fix = {
    Damage_Bonus_To_High_Health: v => `+${(v * 100).toFixed(1)}% Damage to Healthy Enemies`,
    Overpower_Damage_Bonus_Per_Stack: v => `+${(v * 100).toFixed(1)}% Overpower Damage`,
    Power_Cooldown_Reduction_Percent_All: v => `${(v * 100).toFixed(1)}% Cooldown Reduction`,
    Movement_Bonus_On_Elite_Kill: v => `+${(v * 100).toFixed(0)}% Movement Speed after Elite Kill`,
    Movement_Bonus_On_Elite_Kill_Duration: () => '',
  };
  if (fix[a.a]) return fix[a.a](a.v);
  return String(a.t || a.a).replace(/\|4[^;]*;/g, 's').replace(/Damage_Percent_Bonus_Per_Shapeshift_Form/, '');
}

// ---------- glyph radius ----------
function glyphRadius(level, levels) {
  let r = 0; for (let i = 0; i < levels.length; i++) if (level >= levels[i]) r = i + 1; return r;
}

// ---------- state & scoring ----------
function State(world) {
  this.w = world; this.v = vec(); this.alloc = new Uint8Array(world.size);
  this.rares = []; this.sock = world.sockets.map(() => ({ boost: vec(), pts: new Float64Array(4) }));
}
State.prototype.clone = function () {
  const s = Object.create(State.prototype);
  s.w = this.w; s.v = this.v.slice(); s.alloc = this.alloc; s.rares = this.rares.slice();
  s.sock = this.sock.map(o => ({ boost: o.boost.slice(), pts: o.pts.slice() }));
  s.extra = this.extra ? this.extra.slice() : null;
  return s;
};
State.prototype.add = function (w) {
  const W = this.w, x = W.info[w];
  const b = x.base; for (let c = 0; c < NCH; c++) this.v[c] += b[c];
  if (x.bonus) this.rares.push(x);
  if (x.dyn) (this.extra || (this.extra = [])).push(x.dyn);
  for (let si = 0; si < W.sockets.length; si++) {
    const S = W.sockets[si]; if (!S.g || !W.inRadius(S, w, S.r)) continue;
    const o = this.sock[si];
    for (let k = 0; k < 4; k++) o.pts[k] += b[STR + k];
    for (const bo of S.g.boost) {
      if (bo.rarity === kindRarity(x.k)) for (let c = 0; c < NCH; c++) o.boost[c] += b[c] * bo.pct;
    }
  }
};
function kindRarity(k) { return k === 'normal' ? 1 : k === 'magic' ? 2 : k === 'rare' ? 3 : -1; }

Model.prototype.evaluate = function (st, isAlloc) {
  const s = this.s, cls = this.cls, W = st.w;
  const v = st.v.slice();
  // glyphs
  for (let si = 0; si < W.sockets.length; si++) {
    const S = W.sockets[si]; if (!S.g || !isAlloc(S.w)) continue;
    const o = st.sock[si];
    for (let c = 0; c < NCH; c++) v[c] += o.boost[c];
    for (const cv of S.g.conv) { const pts = o.pts[cv.src]; for (const [ch, x] of cv.effs) v[ch] += x * pts; }
    for (const t of S.g.thr) if (o.pts[t.attr] >= t.val && S.g.powerEff) for (const [ch, x] of S.g.powerEff) v[ch] += x;
    for (let c = 0; c < NCH; c++) v[c] += S.g.leg[c];
  }
  // attribute totals
  const T = [s.attr[0] + v[STR], s.attr[1] + v[INT], s.attr[2] + v[WIL], s.attr[3] + v[DEX]];
  for (const r of st.rares) if (T[r.thrAttr] >= r.thrVal) for (let c = 0; c < NCH; c++) v[c] += r.bonus[c];
  const pStr = v[STR], pInt = v[INT], pWil = v[WIL], pDex = v[DEX];
  const P = [pStr, pInt, pWil, pDex];
  const Tm = s.attr[cls.main] + P[cls.main];
  // offense
  const add = s.addGear + v[A];
  const mainB = 1 + Tm * s.mainPer;
  const crit = Math.min(1, s.critGear + v[CC] + (s.attr[cls.crit] + P[cls.crit]) * 0.0002);
  // Maxroll in-depth damage guide: crit damage and vulnerable damage are additive;
  // crits get a separate x1.5 and vulnerable targets a separate x1.2.
  const cdA = s.cdGear + v[CD], vA = s.vulnGear + v[V], vu = this.cond.vuln;
  const hit = a => (1 - crit) * (1 + a) + crit * (1 + a + cdA) * 1.5;
  const addCritVuln = (1 - vu) * hit(add) + vu * 1.2 * hit(add + vA);
  const asTot = s.asGear + v[AS];
  const asB = 1 + asTot * s.asWeight;
  // defense pieces needed for dynamic legendaries
  const armor = (s.armor + pStr) * (1 + s.armorPctGear + v[ARMP]);
  // Maxroll defense guide: 85% cap at the armor cap, and each 76 armor short of it costs 1%.
  const adr = Math.max(0, Math.min(0.85, 0.85 - (s.armorCap - armor) / ((s.armorPer1 || 76) * 100)));
  const block = Math.min(0.75, s.block + v[BLOCK]);
  let lnm = v[LNM];
  for (const d of st.extra || []) {
    const src = d.src === 'armor' ? adr : d.src === 'block' ? block : asTot;
    lnm += Math.log(1 + d.k * src);
  }
  const dmg = Math.log(addCritVuln) + Math.log(mainB) + Math.log(asB) + lnm;
  // defense
  const res = Math.min(s.resCap, s.res + v[RES] + pInt * 0.00025);
  const life = (s.life + v[FLATLIFE]) * (1 + s.lifePctGear + v[LIFEP]);
  const dodge = Math.min(0.5, s.dodge + v[DODGE] + pDex * 0.00025);
  const taken = (s.physShare * (1 - adr) + (1 - s.physShare) * (1 - res)) * (1 - dodge) * (1 - block * (s.blockDR + v[BLOCKDR])) * Math.exp(v[LNDR]);
  const ehp = Math.log(life) - Math.log(taken);
  const sustain = 0.5 * Math.log(1 + v[HEAL] + pWil * 0.001) + 0.3 * Math.log(1 + v[FORT] * 3) + 0.3 * Math.log(1 + v[BARR]);
  const def = ehp + sustain;
  const util = v[UTIL];
  return { dmg, def, util, total: s.wOff * dmg + (1 - s.wOff) * def + s.wUtil * util, T, crit, adr, res, life };
};

// ---------- glyph assignment ----------
Model.prototype.assignGlyphs = function (W, forced) {
  const levels = this.gd.radiusLevels, r = glyphRadius(this.s.glyphLevel, levels);
  const infos = this.glyphs.map(g => this.glyphInfo(g));
  const byId = Object.fromEntries(infos.map(g => [g.id, g]));
  for (const S of W.sockets) { S.r = r; S.g = null; }
  // forced picks first
  const taken = new Set();
  W.sockets.forEach((S, si) => { const f = forced && forced[si]; if (f && byId[f]) { S.g = byId[f]; S.forced = true; taken.add(f); } else S.forced = false; });
  const pairs = [];
  W.sockets.forEach((S, si) => {
    if (S.g) return;
    for (const g of infos) {
      if (taken.has(g.id)) continue;
      pairs.push({ si, g, val: this.glyphValue(W, si, g) });
    }
  });
  pairs.sort((a, b) => b.val - a.val);
  for (const pr of pairs) {
    const S = W.sockets[pr.si]; if (S.g || taken.has(pr.g.id)) continue;
    S.g = pr.g; S.val = pr.val; taken.add(pr.g.id);
  }
  return infos;
};
Model.prototype.glyphValue = function (W, si, g) {
  const S = W.sockets[si];
  const save = W.sockets.map(x => x.g);
  W.sockets.forEach(x => { x.g = null; });
  const st0 = new State(W);
  const nodes = [];
  for (let w = S.p * NN; w < (S.p + 1) * NN; w++) if (W.exists[w] && W.inRadius(S, w, S.r)) nodes.push(w);
  for (const w of nodes) st0.add(w);
  const all = () => true;
  const base = this.evaluate(st0, all).total;
  S.g = g;
  const st1 = new State(W);
  for (const w of nodes) st1.add(w);
  const val = this.evaluate(st1, all).total - base;
  W.sockets.forEach((x, i) => { x.g = save[i]; });
  return val;
};

// ---------- board ranking ----------
Model.prototype.rankBoards = function () {
  const out = [];
  const W = { sockets: [] };
  const all = () => true;
  for (const b of this.cd.boards) {
    if (b.start) continue;
    const dummy = new World0(this, b);
    const st = new State(dummy); const base = this.evaluate(st, all).total;
    const leg = b.grid.findIndex(id => id && this.cd.nodes[id].k === 'legendary');
    let vLeg = 0, vRest = 0;
    if (leg >= 0) { const s2 = st.clone(); s2.add(leg); vLeg = this.evaluate(s2, all).total - base; }
    const s3 = st.clone(); let cnt = 0;
    for (let i = 0; i < NN; i++) { const id = b.grid[i]; if (!id) continue; const k = this.cd.nodes[id].k; if (k === 'rare' || k === 'magic') { s3.add(i); cnt++; } }
    vRest = this.evaluate(s3, all).total - base;
    const ln = leg >= 0 ? this.cd.nodes[b.grid[leg]] : null;
    out.push({ id: b.id, name: b.name, legendary: ln ? ln.name : '', desc: ln ? ln.desc : '', legId: ln ? b.grid[leg] : null, vLeg, vRest, score: vLeg + 0.35 * vRest });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
};
// single-board pseudo world for ranking (board index 1, all thresholds treated as met)
function World0(m, b) {
  this.m = m; this.size = NN; this.sockets = [];
  this.info = new Array(NN); this.exists = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) { const id = b.grid[i]; if (!id) continue; this.exists[i] = 1; const x = m.nodeInfo(id, 1); this.info[i] = x.bonus ? Object.assign({}, x, { base: sumv(x.base, x.bonus), bonus: null }) : x; }
}
World0.prototype.inRadius = () => false;
function sumv(a, b) { const v = a.slice(); for (let i = 0; i < NCH; i++) v[i] += b[i]; return v; }


// ---------- build vocabulary ----------
const TAG_ATTRS = new Set(['Damage_Percent_Bonus_Per_Skill_Tag','Power_Damage_Percent_Bonus','Attack_Speed_Percent_Bonus_Per_Skill_Tag','Damage_Percent_Bonus_While_Affected_By_Power','Damage_Percent_Bonus_To_Targets_Affected_By_Skill_Tag','Skill_Tag_Cooldown_Reduction_Percent','AoE_Size_Bonus_Per_Power','Power_Duration_Bonus_Pct','Bonus_Percent_Per_Power','Crit_Damage_Percent_Per_Skill_Tag']);
const CLASS_EXTRA = { Rogue: ['Imbued', 'Trap'], Warlock: ['Demonform', 'Shadowform'], Paladin: ['Arbiter'], Druid: ['Shapeshift'], Necromancer: ['Minion'], Barbarian: [], Sorcerer: [], Spiritborn: [] };
function buildVocab(cd, gd, clsName) {
  const ci = CLASSES[clsName].cls, map = new Map(), weapons = new Map();
  const put = (t, src) => { if (!t) return; const k = norm(t); if (!k || KEYWORD_COND[k] || k === 'damage') return; if (!map.has(k)) map.set(k, { key: k, label: pretty(t), n: 0 }); map.get(k).n += src; };
  for (const n of Object.values(cd.nodes)) {
    for (const a of n.attrs || []) if (TAG_ATTRS.has(a.a) && a.pn) put(a.pn, 1);
    if (n.k === 'legendary') for (const t of n.tags || []) if (/^Keyword_/.test(t)) put(t, 3);
  }
  for (const g of gd.glyphs) if (g.classes[ci]) for (const a of g.affixes) {
    if ((a.op === 2 || a.op === 4) && a.dstp) put(a.dstp, 2);
    if (a.op === 2 && a.dst === 'Damage_Percent_Bonus_Per_Weapon_Requirement') { const w = weaponIn(a.text); if (w) weapons.set(norm(w), w); }
    if (a.op === 5) for (const t of a.tags || []) if (/^Keyword_/.test(t)) put(t, 1);
  }
  for (const t of CLASS_EXTRA[clsName] || []) put(t, 1);
  const tags = [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  return { tags, weapons: [...weapons.values()] };
}

// ---------- greedy planner ----------
Model.prototype.plan = function (W, budget, preAlloc) {
  const alloc = new Uint8Array(W.size);
  const isAlloc = w => alloc[w] === 1;
  let st = new State(W);
  alloc[W.startNode] = 1; st.add(W.startNode);
  const steps = [];
  const pre = (preAlloc || []).filter(w => w < W.size && W.exists[w]);
  for (const w of pre) if (!alloc[w]) { alloc[w] = 1; st.add(w); }
  let spent = pre.filter(w => w !== W.startNode && W.cost[w] > 0).length;
  // auto-allocate entry gates whose parent gate is allocated
  const autoEntries = () => {
    for (let p = 1; p < W.boards.length; p++) {
      const B = W.boards[p]; const a = B.parent * NN + B.parentGate, e = p * NN + B.entry;
      if (alloc[a] && !alloc[e]) { alloc[e] = 1; st.add(e); }
    }
  };
  autoEntries();
  let cur = this.evaluate(st, isAlloc);
  const baseline = cur;
  const dist = new Int16Array(W.size), par = new Int32Array(W.size);
  let guard = 0;
  while (spent < budget && guard++ < 1000) {
    // 0-1 BFS from allocated set
    dist.fill(-1); const dq = [];
    for (let w = 0; w < W.size; w++) if (alloc[w]) { dist[w] = 0; par[w] = -1; dq.push(w); }
    let head = 0; const order = [];
    // simple Dijkstra-ish layered BFS (costs 0/1)
    const buckets = [dq];
    for (let d = 0; d < buckets.length; d++) {
      const B = buckets[d]; if (!B) continue;
      for (let qi = 0; qi < B.length; qi++) {
        const u = B[qi]; if (dist[u] !== d) continue;
        if (!alloc[u]) order.push(u);
        for (const nb of W.adj[u]) {
          if (alloc[nb]) continue;
          const nd = d + W.cost[nb];
          if (nd > budget - spent || nd > 45) continue;
          if (dist[nb] < 0 || nd < dist[nb]) { dist[nb] = nd; par[nb] = u; (buckets[nd] || (buckets[nd] = [])).push(nb); }
        }
      }
    }
    let best = null;
    const tmpAlloc = alloc.slice();
    for (const t of order) {
      const k = W.info[t].k; const c = dist[t]; if (c <= 0) continue;
      // path
      const path = []; let u = t; while (u >= 0 && !alloc[u]) { path.push(u); u = par[u]; }
      path.reverse();
      const s2 = st.clone();
      for (const w of path) { s2.add(w); tmpAlloc[w] = 1; }
      const e = this.evaluate(s2, w => tmpAlloc[w] === 1);
      for (const w of path) tmpAlloc[w] = alloc[w];
      const gain = e.total - cur.total;
      const ratio = gain / c;
      if (!best || ratio > best.ratio) best = { t, path, c, gain, ratio, e };
    }
    if (!best) break;
    const before = cur;
    for (const w of best.path) {
      alloc[w] = 1; st.add(w);
      if (W.cost[w] > 0) spent++;
      autoEntries();
    }
    cur = this.evaluate(st, isAlloc);
    for (const w of best.path) {
      if (W.cost[w] === 0) continue;
      steps.push({ w, target: w === best.t, goal: best.t, dDmg: cur.dmg - before.dmg, dDef: cur.def - before.def, at: steps.length + 1 });
    }
  }
  return { steps, baseline, final: cur, pre: pre.length };
};
// evaluate the state after the first n plan steps
Model.prototype.evalAt = function (W, steps, n, preAlloc) {
  const alloc = new Uint8Array(W.size); const st = new State(W);
  alloc[W.startNode] = 1; st.add(W.startNode);
  const doAdd = w => { if (!alloc[w]) { alloc[w] = 1; st.add(w); } };
  for (const w of preAlloc || []) if (w < W.size && W.exists[w]) doAdd(w);
  for (let i = 0; i < Math.min(n, steps.length); i++) {
    doAdd(steps[i].w);
    for (let p = 1; p < W.boards.length; p++) { const B = W.boards[p]; if (alloc[B.parent * NN + B.parentGate]) doAdd(p * NN + B.entry); }
  }
  return { e: this.evaluate(st, w => alloc[w] === 1), alloc };
};

const API = { buildVocab, CLASSES, ELEMENTS, ATTRS, COND_DEFAULTS, Model, World, State, glyphRadius, norm, pretty, attrLabel, N, NN, weaponIn, elementIn, parsePower };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.Paragon = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
