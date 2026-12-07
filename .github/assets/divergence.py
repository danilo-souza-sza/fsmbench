# Generates divergence.svg (python3 .github/assets/divergence.py .github/assets/divergence.svg): the skill example
# load-python, script job.starts → >source.batch.2 → >source.batch.2; regenerate if that output changes.
import sys

T = 18      # seconds per loop
END = 94    # everything fades out between END and 97%, then the loop restarts
P, A, G, FG, BG, CARD, LINE = '#7C5CFA', '#F5A524', '#8B949E', '#E6EDF3', '#0d1117', '#161b22', '#30363d'
MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace"
SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

# step starts (% of the loop): intro, ① start, ② batch 2, ③ batch 2 again, verdict
S1, S2, S3, V = 10, 30, 50, 68
# windows: class -> (appear %, disappear %; None = until END). Elements without animation show the final frame.
W = {'n0': (0, S1), 'n1': (S1, S2), 'n2': (S2, S3), 'n3': (S3, V), 'n4': (V, None),
     'o_sched': (0, S2), 'o_src': (S2, None),
     'pend': (0, S1 + 6), 'load': (S1 + 6, None),
     'r0': (0, S2 + 6), 'r10m': (S2 + 6, None), 'r10c': (S2 + 6, S3 + 6), 'w3': (S3 + 6, None),
     'f2': (S2 + 6, S3), 'verdict': (V, None)}
FINAL_HIDDEN = {'n0', 'n1', 'n2', 'n3', 'o_sched', 'pend', 'r0', 'r10c', 'f2'}

def window(name, a, b):
    b = END if b is None else b
    fade = 97 if b == END else b + 1
    head = f'0%,{a - 1}%{{opacity:0}} ' if a > 0 else ''
    return (f'@keyframes {name}{{{head}{a}%,{b}%{{opacity:1}} {fade}%,100%{{opacity:0}}}}'
            f' .{name}{{animation:{name} {T}s linear infinite both}}')

# tokens travel from the outside-world box to both panels
OX, OY = 380, 104
DEST = {'m': (198 - OX, 168 - OY), 'c': (562 - OX, 168 - OY)}
def travel(name, start, dx, dy):
    return (f'@keyframes {name}{{0%,{start - 1}%{{opacity:0;transform:translate(0,0)}} '
            f'{start}%{{opacity:1;transform:translate(0,0)}} {start + 5}%{{opacity:1;transform:translate({dx}px,{dy}px)}} '
            f'{start + 6}%,100%{{opacity:0;transform:translate({dx}px,{dy}px)}}}}'
            f' .{name}{{opacity:0;animation:{name} {T}s ease-in-out infinite both}}')

TOKENS = [('t1', S1, 'start', G, False), ('t2', S2, 'batch 2', A, True), ('t3', S3, 'batch 2', A, True)]
css = [window(n, *w) for n, w in W.items()]
css += [travel(f'{t}{side}', s, *DEST[side]) for t, s, *_ in TOKENS for side in 'mc']
css.append(','.join('.' + n for n in sorted(FINAL_HIDDEN)) + '{opacity:0}')
css.append('@media (prefers-reduced-motion: reduce){*{animation:none !important}}')

o = [f'<rect x="1" y="1" width="758" height="418" rx="14" fill="{BG}" stroke="{LINE}" stroke-width="2"/>']

# narration, one line per step
def say(cls, text, color=FG):
    return f'<text class="{cls}" x="380" y="40" fill="{color}" font-family="{SANS}" font-size="17" font-weight="600" text-anchor="middle">{text}</text>'
o += [say('n0', 'A daily load waits for batches 1 and 2 from a data source, 10 rows each.'),
      say('n1', '① The scheduler starts the load.'),
      say('n2', '② The source delivers batch 2.'),
      say('n3', '③ The source delivers batch 2 again — a network retry. It happens.', A),
      say('n4', 'Same events, different answer: 20 rows, but only batch 2 has arrived.', A)]

# the outside world
o.append(f'<rect x="{OX - 90}" y="{OY - 22}" width="180" height="34" rx="17" fill="{CARD}" stroke="{LINE}" stroke-width="1.5"/>')
o.append(f'<text class="o_sched" x="{OX}" y="{OY}" fill="{G}" font-family="{SANS}" font-size="13" text-anchor="middle">scheduler</text>')
o.append(f'<text class="o_src" x="{OX}" y="{OY}" fill="{G}" font-family="{SANS}" font-size="13" text-anchor="middle">data source (async)</text>')

def panel(x0, title, sub, code):
    s = [f'<rect x="{x0}" y="160" width="348" height="150" rx="10" fill="{CARD}" stroke="{LINE}" stroke-width="1.5"/>']
    if code:
        s.append(f'<rect class="w3" x="{x0}" y="160" width="348" height="150" rx="10" fill="none" stroke="{A}" stroke-width="2.5"/>')
    s.append(f'<text x="{x0 + 16}" y="186" fill="{FG}" font-family="{SANS}" font-size="14" font-weight="700">{title}</text>')
    s.append(f'<text x="{x0 + 332}" y="186" fill="{G}" font-family="{SANS}" font-size="12" text-anchor="end">{sub}</text>')
    cx, cy = [x0 + 70, x0 + 174, x0 + 278], 222
    for i, name in enumerate(['pending', 'loading', 'loaded']):
        s.append(f'<circle cx="{cx[i]}" cy="{cy}" r="14" fill="none" stroke="{P}" stroke-opacity=".45" stroke-width="3"/>')
        s.append(f'<text x="{cx[i]}" y="{cy + 32}" fill="{G}" font-family="{MONO}" font-size="12" text-anchor="middle">{name}</text>')
    for i in range(2):
        s.append(f'<path d="M{cx[i] + 19} {cy}H{cx[i + 1] - 23}" stroke="{G}" stroke-opacity=".6" stroke-width="2.5" marker-end="url(#ar)"/>')
    s.append(f'<circle class="pend" cx="{cx[0]}" cy="{cy}" r="14" fill="{P}"/>')
    s.append(f'<circle class="load" cx="{cx[1]}" cy="{cy}" r="14" fill="{P}"/>')
    s.append(f'<text x="{x0 + 16}" y="295" fill="{G}" font-family="{MONO}" font-size="13">rows</text>')
    rows = lambda cls, v, col: f'<text class="{cls}" x="{x0 + 62}" y="296" fill="{col}" font-family="{MONO}" font-size="24" font-weight="700">{v}</text>'
    note = lambda cls, text, col: f'<text class="{cls}" x="{x0 + 332}" y="294" fill="{col}" font-family="{SANS}" font-size="13" text-anchor="end">{text}</text>'
    s += [rows('r0', 0, FG), note('f2', '+10', G)]
    if code:
        s += [rows('r10c', 10, FG), rows('w3', 20, A), note('w3', 'batch 2 counted twice', A)]
    else:
        s += [rows('r10m', 10, FG), note('w3', 'already received → ignored', G)]
    return s

o += panel(24, 'THE MACHINE', 'what should happen', False)
o += panel(388, 'YOUR CODE', 'load.py — what it does', True)

for t, _, label, col, asyn in TOKENS:
    dash = ' stroke-dasharray="5 4"' if asyn else ''
    for side in 'mc':
        o.append(f'<g class="{t}{side}"><rect x="{OX - 42}" y="{OY - 15}" width="84" height="24" rx="12" fill="{BG}" stroke="{col}" stroke-width="2"{dash}/>'
                 f'<text x="{OX}" y="{OY + 2}" fill="{col}" font-family="{MONO}" font-size="12" font-weight="700" text-anchor="middle">{label}</text></g>')

o.append(f'<g class="verdict"><rect x="24" y="328" width="712" height="74" rx="10" fill="{A}" fill-opacity=".12" stroke="{A}" stroke-width="1.5"/>'
         f'<text x="44" y="358" fill="{A}" font-family="{SANS}" font-size="16" font-weight="700">✗ Bug found — the code counts a repeated batch twice.</text>'
         f'<text x="44" y="385" fill="{G}" font-family="{MONO}" font-size="12">divergence at step 3 · model=10 code=20 · job.starts → &gt;source.batch.2 → &gt;source.batch.2</text></g>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="760" height="420" viewBox="0 0 760 420" role="img" aria-label="A daily load waits for batches 1 and 2, 10 rows each. The same three events drive the state machine (what should happen) and the real code: the load starts, the source delivers batch 2, then delivers batch 2 again. The machine ignores the repeat and keeps 10 rows; the code counts it twice and ends with 20. Bug found: divergence at step 3, rows model=10 code=20.">
<title>Bug found: the code counts a repeated batch twice</title>
<style>
{chr(10).join(css)}
</style>
<defs><marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="{G}"/></marker></defs>
{chr(10).join(o)}
</svg>
'''
open(sys.argv[1], 'w').write(svg)
