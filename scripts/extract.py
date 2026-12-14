"""Build per-class Paragon data for the optimizer page from DiabloTools/d4data (JSON dump of game files).

Usage: python3 -I extract.py <d4data_root> <out_dir>
"""
import json, os, re, sys, glob, math

ROOT = sys.argv[1]
OUT = sys.argv[2]
META = os.path.join(ROOT, 'json/base/meta')
STR = os.path.join(ROOT, 'json/enUS_Text/meta/StringList')

def load(p):
    with open(p) as f:
        return json.load(f)

def strings(name):
    p = os.path.join(STR, name + '.stl.json')
    if not os.path.exists(p):
        return {}
    return {e['szLabel']: e['szText'] for e in load(p)['arStrings']}

# ---- Power budget multipliers (globals.glo arParagonPowerBudgetMultiplier) ----
# Index order calibrated against in-game values shown by d4guides.gg for Season 16 / 3.3.0
# (Castle + Shield Bearer boards, Conjurer glyph) and 3.3.0 patch-note glyph/legendary values.
glob_ = load(os.path.join(META, 'Global/globals.glo.json'))['ptContent'][0]
B = glob_['arParagonPowerBudgetMultiplier']
BUDGET = {
    'ParagonPowerBudgetMultiplierNodeMagicOffensive': B[1],
    'ParagonPowerBudgetMultiplierNodeMagicDefensive': B[2],
    'ParagonPowerBudgetMultiplierNodeRareMajorOffensive': B[3],
    'ParagonPowerBudgetMultiplierNodeRareMajorDefensive': B[4],
    'ParagonPowerBudgetMultiplierNodeRareMinorOffensive': B[5],
    'ParagonPowerBudgetMultiplierNodeRareMinorDefensive': B[6],
    'ParagonPowerBudgetMultiplierNodeLegendary': B[7],
    'ParagonPowerBudgetMultiplierGlyphStatBonusRare': B[9],
    'ParagonPowerBudgetMultiplierGlyphThresholdBonusRare': B[10],
}
RADIUS_LEVELS = glob_['arGlyphRadiusLevels']

# ---- Attribute formulas ----
AF = {}
for e in load(os.path.join(META, 'GameBalance/AttributeFormulas.gam.json'))['ptData'][0]['tEntries']:
    AF[e['tHeader']['szName']] = e['arRanges'][0]['tFormula']['value'] if e['arRanges'] else ''

def ev(expr, sf=None, extra=None):
    """Evaluate a game formula. Returns float or None."""
    if expr is None:
        return None
    s = expr.strip()
    if s == '':
        return None
    for k, v in BUDGET.items():
        s = s.replace(k + '()', repr(v))
    if 'ParagonPowerBudget' in s:
        return None
    env = {'Min': min, 'MIN': min, 'Max': max, 'MAX': max, 'Floor': math.floor, 'FLOOR': math.floor, 'Abs': abs}
    if extra:
        env.update(extra)
    if sf:
        for i, v in enumerate(sf):
            if v is not None:
                env['SF_%d' % i] = v
    s = s.replace('{', '').replace('}', '')
    if re.search(r'[A-Za-z_]\w*\.|#|\?|"', s):
        return None
    try:
        v = eval(s, {'__builtins__': {}}, env)
        return float(v)
    except Exception:
        return None

def eval_sf_list(formulas):
    vals = [None] * len(formulas)
    for _ in range(3):
        for i, f in enumerate(formulas):
            if vals[i] is None:
                vals[i] = ev(f, vals)
    return vals

# ---- Skill tag names (hash = lowercase *33) ----
def h33(s):
    x = 0
    for c in s.lower():
        x = (x * 33 + ord(c)) & 0xFFFFFFFF
    return x

TAGNAME = {}
st = strings('SkillTags')
for lbl, txt in st.items():
    if lbl.endswith('_TagName'):
        TAGNAME[h33(lbl[:-8])] = re.sub(r'\{[^}]*\}', '', txt)
# Skill_* tags referenced by Affix_Damage_Tag_* strings
for p in glob.glob(os.path.join(STR, 'Affix_Damage_Tag_*.stl.json')):
    nm = os.path.basename(p)[len('Affix_Damage_Tag_'):-len('.stl.json')]
    for cand in ['Skill_' + nm, 'Skill_Primary_' + nm, 'Skill_Category_' + nm]:
        TAGNAME.setdefault(h33(cand), nm)

def tag_name(param, node_tags):
    if param is None or param == -1:
        return None
    u = param & 0xFFFFFFFF
    if u in node_tags:
        n = node_tags[u]
        return re.sub(r'^(Skill_Primary_|Skill_Nature_Magic_|Skill_|Keyword_|Search_)', '', n).replace('_', ' ')
    if u in TAGNAME:
        return TAGNAME[u]
    return None

TOC = load(os.path.join(ROOT, 'json/base/CoreTOC.dat.json'))
POWER_NAMES = TOC.get('29', {})

DMG_TYPES = {0: 'Physical', 1: 'Fire', 2: 'Lightning', 3: 'Cold', 4: 'Poison', 5: 'Shadow', 6: 'Holy'}
RES_TYPES = {0: 'Mana', 1: 'Fury', 5: 'Spirit', 6: 'Energy', 9: 'Essence', 10: 'Vigor', 11: 'Faith'}

ATTR_DESC = strings('AttributeDescriptions')

def clean_text(t):
    t = re.sub(r'\{/?(c_[a-z_]+|u|b|/c|c)\}', '', t)
    t = t.replace('{/c}', '').replace('{/u}', '').replace('{/b}', '')
    return t

def fmt_num(v, fmt):
    if v is None:
        return '?'
    pct = '%' in fmt
    digits = 1 if '1' in fmt else (0 if abs(v - round(v)) < 1e-6 else 1)
    s = ('%.' + str(digits) + 'f') % v
    if digits and s.endswith('.0') and '1' not in fmt:
        s = s[:-2]
    sign = '+' if '+' in fmt else ''
    if pct:
        if 'x' in fmt:
            return sign + s + '%[x]'
        return sign + s + '%'
    return sign + s

def render(template, env_sf, extra_env=None):
    def rep(m):
        inner = m.group(1)
        parts = inner.split('|')
        expr = parts[0]
        fmt = parts[1] if len(parts) > 1 else ''
        v = ev(expr, env_sf, extra_env)
        return fmt_num(v, fmt)
    t = re.sub(r'\[([^\[\]]*)\]', rep, template)
    t = re.sub(r'\|\d*[a-zA-Z]+:[^;]*;', '', t)
    return clean_text(t).strip()

def attr_text(name, param, value, node_tags):
    key = name
    pname = None
    if name in ('Damage_Type_Percent_Bonus', 'Damage_Percent_Bonus_Against_Dot_Type', 'DOT_DPS_Bonus_Percent_Per_Damage_Type'):
        pname = DMG_TYPES.get(param, str(param))
    elif name in ('Resource_Max_Bonus', 'Resource_On_Kill'):
        pname = RES_TYPES.get(param, 'Resource')
    elif name in ('Power_Damage_Percent_Bonus', 'Power_Duration_Bonus_Pct', 'AoE_Size_Bonus_Per_Power', 'Bonus_Percent_Per_Power', 'Damage_Percent_Bonus_While_Affected_By_Power'):
        pn = POWER_NAMES.get(str(param), '')
        pname = re.sub(r'^(Barbarian|Necromancer|Sorcerer|Druid|Rogue|Paladin|Warlock|Spiritborn)_', '', pn)
        pname = re.sub(r'_(Passive|Proc|Sub)', '', pname).replace('_', ' ').replace('Proc ', '').strip()
    else:
        pname = tag_name(param, node_tags)
    tpl = ATTR_DESC.get(name + '#' + (pname or ''), None) or ATTR_DESC.get(name)
    if tpl is None:
        txt = name.replace('_', ' ') + (' (' + pname + ')' if pname else '') + ': ' + ('?' if value is None else ('%g' % value))
        return txt, pname
    env = {'VALUE': value, 'VALUE2': value, 'VALUE1': 0}
    def rep(m):
        inner = m.group(1)
        parts = inner.split('|')
        expr = re.sub(r'\{value2\}', 'VALUE2', parts[0], flags=re.I)
        expr = re.sub(r'\{value\}', 'VALUE', expr, flags=re.I)
        fmt = parts[1] if len(parts) > 1 else ''
        if value is None:
            return '?'
        try:
            v = eval(expr, {'__builtins__': {}}, {'VALUE': value, 'VALUE2': value})
        except Exception:
            return '?'
        return fmt_num(float(v), fmt)
    t = re.sub(r'\[([^\[\]]*)\]', rep, tpl)
    t = t.replace('{VALUE1}', pname or '').replace('{VALUE}', '' if value is None else '%g' % value)
    return clean_text(t).replace('  ', ' ').strip(), pname

# ---- Thresholds ----
def threshold(name):
    p = os.path.join(META, 'ParagonThreshold', name + '.pth.json')
    if not os.path.exists(p):
        return None
    d = load(p)
    out = []
    for t in d['ptThresholds']:
        attr = t['tThresholdAttribute']['__eAttribute_name__'].replace('_Total', '').replace('_Core', '')
        f = t['tThresholdValueFormula']['value']
        vals = [ev(f, extra={'ParagonBoardEquipIndex': i}) for i in range(5)]
        out.append({'attr': attr, 'byBoard': vals, 'cls': d.get('arUsableByClass', [1] * 8)})
    return out

# ---- Nodes ----
RARITY = {0: 'normal', 1: 'normal', 2: 'magic', 3: 'rare', 4: 'legendary'}
node_cache = {}

def node(name):
    if name in node_cache:
        return node_cache[name]
    p = os.path.join(META, 'ParagonNode', name + '.pgn.json')
    d = load(p)
    tags = {t['__raw__'] & 0xFFFFFFFF: t['name'] for t in d['arSkillTags']}
    rar = d.get('eRarityOverride', 0)
    if name.startswith('Generic_Normal'):
        kind = 'normal'
    elif d['bHasSocket']:
        kind = 'socket'
    elif d['bIsGate']:
        kind = 'gate'
    elif name.startswith('StartNode'):
        kind = 'start'
    else:
        kind = RARITY.get(rar, 'normal')
        if '_Legendary_' in name:
            kind = 'legendary'
        elif '_Rare_' in name:
            kind = 'rare'
        elif '_Magic' in name:
            kind = 'magic'
    disp = strings('ParagonNode_' + name).get('Name', '')
    attrs = []
    for a in d['ptAttributes']:
        gb = (a.get('gbidFormula') or {}).get('name')
        val = ev(AF.get(gb, '')) if gb else None
        if val is None:
            val = ev(a['szAttributeFormula']['value'])
        nm = a['__eAttribute_name__']
        txt, pname = attr_text(nm, a['nParam'], val, tags)
        attrs.append({'a': nm, 'p': a['nParam'], 'pn': pname, 'v': None if val is None else round(val, 6), 't': txt})
    if kind == 'gate':
        attrs = [{'a': s + '_Core', 'p': -1, 'pn': None, 'v': 5, 't': '+5 ' + s} for s in ('Strength', 'Intelligence', 'Willpower', 'Dexterity')]
    thr = []
    for t in d['arThresholdSelector']:
        r = threshold(t['name'])
        if r:
            thr.extend(r)
    out = {'name': disp or name, 'k': kind, 'attrs': attrs, 'tags': sorted(set(tags.values()))}
    if d['ptBonusAttributeIndices']:
        out['bonus'] = d['ptBonusAttributeIndices']
        out['thr'] = thr
    if kind == 'legendary' and d.get('snoPassivePower'):
        pw = d['snoPassivePower']['name']
        pd = load(os.path.join(META, 'Power', pw + '.pow.json'))
        sfs = eval_sf_list([x['tFormula']['value'] for x in pd['ptScriptFormulas']])
        s = strings('Power_' + pw)
        out['desc'] = render(s.get('desc', ''), sfs)
        out['sf'] = [None if v is None else round(v, 6) for v in sfs]
        out['pw'] = pw
        out['ptags'] = sorted(set(t['name'] for t in pd.get('arSkillTags', []) if isinstance(t, dict) and 'name' in t))
    node_cache[name] = out
    return out

# ---- Glyphs ----
CLASS_INDEX = {'Sorcerer': 0, 'Druid': 1, 'Barbarian': 2, 'Rogue': 3, 'Necromancer': 4, 'Spiritborn': 5, 'Paladin': 6, 'Warlock': 7}  # from fUsableByClass of class-only glyphs

def glyph(name):
    d = load(os.path.join(META, 'ParagonGlyph', name + '.gph.json'))
    nm = strings('Item_ParagonGlyph_' + name).get('Name', name).replace('Glyph: ', '')
    affs = []
    for a in d['arAffixes']:
        if not a:
            continue
        ad = load(os.path.join(META, 'ParagonGlyphAffix', a['name'] + '.gaf.json'))
        s = strings('ParagonGlyphAffix_' + a['name'])
        bud = (ad.get('gbidPowerBudgetFormula') or {}).get('name')
        budv = ev(AF.get(bud, '')) if bud else None
        info = {'id': a['name'], 'op': ad['eBonusOperation'], 'req': ad['eRequiredRarity'],
                'start': ad['flStartingBonusScalar'], 'per': ad['flAddedBonusScalarPerLevel'],
                'budget': budv, 'nodeRarity': ad['eAffectedNodeRarity'],
                'tags': [t['name'] for t in ad['arAffixSkillTags']]}
        conv = ad.get('unk_e80c332') or []
        if conv:
            info['src'] = conv[0]['tSourceAttribute']['__eAttribute_name__'].replace('_Core', '')
            info['dst'] = conv[0]['tDestinationAttribute']['__eAttribute_name__']
            info['dstp'] = tag_name(conv[0]['tDestinationAttribute']['nParam'], {t['__raw__'] & 0xFFFFFFFF: t['name'] for t in ad['arAffixSkillTags']})
        if ad['arBonusAttributes']:
            ba = ad['arBonusAttributes'][0]
            info['dst'] = ba['__eAttribute_name__']
            info['dstp'] = tag_name(ba['nParam'], {t['__raw__'] & 0xFFFFFFFF: t['name'] for t in ad['arAffixSkillTags']})
        if ad['arAffectedNodeAttributeList']:
            info['affects'] = [x.get('__eAttribute_name__') for x in ad['arAffectedNodeAttributeList']]
        if ad['arThresholdSelector']:
            info['thr'] = []
            for t in ad['arThresholdSelector']:
                r = threshold(t['name'])
                if r:
                    info['thr'].extend(r)
        info['text'] = clean_text(s.get('Desc', ''))
        if ad.get('snoBonusPassivePower'):
            pw = ad['snoBonusPassivePower']['name']
            pd = load(os.path.join(META, 'Power', pw + '.pow.json'))
            sfs = eval_sf_list([x['tFormula']['value'] for x in pd['ptScriptFormulas']])
            info['desc'] = render(strings('Power_' + pw).get('desc', ''), sfs)
            info['sf'] = [None if v is None else round(v, 6) for v in sfs]
        affs.append(info)
    return {'id': name, 'name': nm, 'classes': d['fUsableByClass'], 'affixes': affs}

# ---- Boards ----
CLASSES = {
    'Barbarian': 'Barb', 'Druid': 'Druid', 'Necromancer': 'Necro', 'Paladin': 'Paladin',
    'Rogue': 'Rogue', 'Sorcerer': 'Sorc', 'Spiritborn': 'Spirit', 'Warlock': 'Warlock'}

glyphs = [glyph(os.path.basename(p)[:-9]) for p in sorted(glob.glob(os.path.join(META, 'ParagonGlyph', '*.gph.json'))) if 'Bad Data' not in p]

os.makedirs(OUT, exist_ok=True)
summary = {}
for cls, pre in CLASSES.items():
    boards = []
    for p in sorted(glob.glob(os.path.join(META, 'ParagonBoard', 'Paragon_%s_*.pbd.json' % pre))):
        bid = os.path.basename(p)[:-9]
        d = load(p)
        w = d['nWidth']
        grid = []
        for e in d['arEntries']:
            if e is None:
                grid.append(None)
            else:
                node(e['name'])
                grid.append(e['name'])
        bname = strings('ParagonBoard_' + bid).get('Name', bid)
        leg = next((g for g in grid if g and node_cache[g]['k'] == 'legendary'), None)
        boards.append({'id': bid, 'name': bname, 'w': w, 'grid': grid, 'legendary': leg,
                       'start': any(g and node_cache[g]['k'] == 'start' for g in grid)})
    used = sorted(set(g for b in boards for g in b['grid'] if g))
    ci = CLASS_INDEX[cls]
    nodes = {}
    for u in used:
        n = dict(node_cache[u])
        if 'thr' in n:
            n['thr'] = [{'attr': t['attr'], 'byBoard': t['byBoard']} for t in n['thr'] if t['cls'][ci]]
        nodes[u] = n
    summary[cls] = {'boards': len(boards), 'nodes': len(used)}
    json.dump({'class': cls, 'boards': boards, 'nodes': nodes}, open(os.path.join(OUT, cls.lower() + '.json'), 'w'), separators=(',', ':'))

json.dump({'glyphs': glyphs, 'radiusLevels': RADIUS_LEVELS, 'budget': BUDGET,
           'build': open(os.path.join(ROOT, 'buildVersion.txt')).read().strip()},
          open(os.path.join(OUT, 'glyphs.json'), 'w'), separators=(',', ':'))
print(json.dumps(summary, indent=1))
print('glyphs', len(glyphs))
