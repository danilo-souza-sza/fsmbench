import { describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIndexes, checkOkf, parseFrontmatter, writeIndexes } from '../src/okf';
import { missingStates } from '../src/checks/states';
import { checkRefs } from '../src/checks/symbols';
import { machineTransitions } from '../src/checks/trace';

const TS = `export type Status = 'pending' | 'paid' | 'cancelled';`;

describe('parseFrontmatter', () => {
  it('scalars, quoted strings, inline list, block list; the body is preserved', () => {
    const text = [
      '---', 'type: State Machine', 'title: "Order: the paid one"', "description: 'One sentence.'", '# a comment',
      'tags: [money, "a, b", \'c\']', 'x-fsmbench-code-states:', '  - order.ts#Status', '  - "load.py#Load"',
      'x-fsmbench-internal-transitions: [4, M1.2]', 'empty:', '---', '', '# 01 — Order', '---', 'not frontmatter'
    ].join('\n');
    const { data, body } = parseFrontmatter(text);
    expect(data).toEqual({
      type: 'State Machine', title: 'Order: the paid one', description: 'One sentence.', tags: ['money', 'a, b', 'c'],
      'x-fsmbench-code-states': ['order.ts#Status', 'load.py#Load'], 'x-fsmbench-internal-transitions': ['4', 'M1.2'], empty: ''
    });
    expect(body).toBe('\n# 01 — Order\n---\nnot frontmatter');
  });

  it('no block: empty data and the whole text as body (a later --- is not frontmatter)', () => {
    for (const text of ['# Title\n\n---\ntype: Flow\n---\n', '', '---\nnever closed\n'])
      expect(parseFrontmatter(text)).toEqual({ data: {}, body: text });
  });
});

describe('machine metadata: frontmatter first, comments still read', () => {
  const table = '## States\n| State |\n|---|\n| `pending` |\n| `paid` |\n## Transitions\n| # |\n|---|\n| 1 | a |\n| 2 | b |\n';

  it('code states from x-fsmbench-code-states (inline or block list), and the citation is still verified', () => {
    for (const fm of ['x-fsmbench-code-states: [order.ts#Status]', 'x-fsmbench-code-states:\n  - order.ts#Status']) {
      const doc = `---\ntype: State Machine\n${fm}\n---\n\n${table}`;
      expect(missingStates(doc, () => TS).missing).toEqual(["order.ts#Status → 'cancelled'"]);
      expect(checkRefs([{ name: 'm.md', text: doc }], { files: ['order.ts'], readFile: () => TS })).toEqual({ total: 1, problems: [] });
      expect(checkRefs([{ name: 'm.md', text: doc.replace('#Status', '#Gone') }], { files: ['order.ts'], readFile: () => TS }).problems).toHaveLength(1);
    }
  });

  it('internal transitions from x-fsmbench-internal-transitions', () => {
    expect([...machineTransitions(`---\ntype: State Machine\nx-fsmbench-internal-transitions: [2]\n---\n${table}`).internal]).toEqual(['2']);
  });

  it('the comments are the fallback, and the frontmatter key wins when both exist', () => {
    const comments = `---\ntype: State Machine\n---\n<!-- code-states: order.ts#Status -->\n<!-- internal-transitions: 1 -->\n${table}`;
    expect(missingStates(comments, () => TS).missing).toEqual(["order.ts#Status → 'cancelled'"]);
    expect([...machineTransitions(comments).internal]).toEqual(['1']);
    const both = comments.replace('type: State Machine', 'type: State Machine\nx-fsmbench-code-states: []\nx-fsmbench-internal-transitions: [2]');
    expect(missingStates(both, () => TS).refs).toEqual([]);
    expect([...machineTransitions(both).internal]).toEqual(['2']);
  });
});

/** A small bundle on disk: one machine, one flow, a file with no type, a hidden folder, an empty folder. */
function bundle(): string {
  const root = join(mkdtempSync(join(tmpdir(), 'okf-')), 'docs');
  const put = (path: string, text: string) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
  put('states/02-b.md', '---\ntype: State Machine\ntitle: B\ndescription: Second.\n---\n# 02\n');
  put('states/01-a.md', '---\ntype: State Machine\ntitle: A\ndescription: First.\n---\n# 01\n');
  put('states/README.md', '---\ntype: Reference\ntitle: Guide\n---\n');
  put('states/notes.md', '# no frontmatter, not a concept\n');
  put('states/log.md', '---\ntype: Log\n---\n');
  put('states/resolved/01-a.md', '---\ntype: Archive\n---\n');
  put('flows/01-f.md', '---\ntype: Flow\ntitle: F\ndescription: A journey.\n---\n');
  put('.hidden/x.md', '---\ntype: Flow\n---\n');
  mkdirSync(join(root, 'empty'));
  return root;
}

describe('index generation', () => {
  it('groups by type, sorts by filename, lists folders, skips non-concepts, reserved names and hidden folders', () => {
    const root = bundle();
    const { files, collisions } = buildIndexes(root);
    expect(collisions).toEqual([]);
    expect([...files.keys()].map(p => p.slice(root.length + 1)).sort()).toEqual(['flows/index.md', 'index.md', 'states/index.md', 'states/resolved/index.md']);
    expect(files.get(join(root, 'states/index.md'))).toBe([
      '# Reference', '', '* [Guide](README.md)', '',
      '# State Machine', '', '* [A](01-a.md) - First.', '* [B](02-b.md) - Second.', '',
      '# Folders', '', '* [resolved](resolved/) - Archive', ''
    ].join('\n'));
    expect(files.get(join(root, 'states/resolved/index.md'))).toBe('# Archive\n\n* [01-a](01-a.md)\n');
    expect(files.get(join(root, 'index.md'))).toBe([
      '---', 'okf_version: "0.3"', 'title: State machines and flows',
      'description: Elements, state machines, flows and findings of this project, kept true to the code by fsmbench check.', '---', '',
      '# Folders', '', '* [flows](flows/) - Flow', '* [states](states/) - Archive, Reference, State Machine', ''
    ].join('\n'));
  });

  it('keeps the existing root frontmatter (adding okf_version only if it lacks it), and a second run writes nothing', () => {
    const root = bundle();
    writeFileSync(join(root, 'index.md'), '---\ntitle: My project\ndescription: Mine.\n---\n\nold body\n');
    expect(writeIndexes(root).written).toHaveLength(4);
    expect(readFileSync(join(root, 'index.md'), 'utf8')).toMatch(/^---\nokf_version: "0\.3"\ntitle: My project\ndescription: Mine\.\n---\n\n# Folders\n/);
    expect(writeIndexes(root).written).toEqual([]);
  });

  it('a file named INDEX.md blocks the index of its folder (same file on a case-insensitive disk)', () => {
    const root = bundle();
    writeFileSync(join(root, 'flows/INDEX.md'), '# hand-written guide\n');
    const { files, collisions } = buildIndexes(root);
    expect(collisions).toEqual([join(root, 'flows/INDEX.md')]);
    expect(files.has(join(root, 'flows/index.md'))).toBe(false);
  });
});

describe('[okf] check is opt-in', () => {
  const docs = [
    { name: 'docs/states/01-a.md', text: '---\ntype: State Machine\ntitle: A\ndescription: First.\n---\n' },
    { name: 'docs/states/03-c.md', text: '<!-- code-states: order.ts#Status -->\n# 03\n' },
    { name: 'docs/flows/02-g.md', text: '---\ntype: Flow\ntitle: G\n---\n' }
  ];

  it('not opted in (no root index.md, or one without okf_version): silent', () => {
    const root = bundle();
    expect(checkOkf(root, docs)).toBeNull();
    writeFileSync(join(root, 'index.md'), '# hand-written\n');
    expect(checkOkf(root, docs)).toBeNull();
  });

  it('opted in: missing keys, a stale index, a missing index and an index with nothing to list are reported', () => {
    const root = bundle();
    writeIndexes(root);
    expect(checkOkf(root, docs.slice(0, 1))).toEqual([]);
    expect(checkOkf(root, docs)).toEqual([
      'docs/states/03-c.md: frontmatter is missing type, title, description',
      'docs/flows/02-g.md: frontmatter is missing description'
    ]);
    writeFileSync(join(root, 'states/03-c.md'), '---\ntype: State Machine\ntitle: C\ndescription: Third.\n---\n');
    mkdirSync(join(root, 'new'));
    writeFileSync(join(root, 'new/x.md'), '---\ntype: Reference\n---\n');
    writeFileSync(join(root, 'empty/index.md'), '# Folders\n');
    expect(checkOkf(root, [])!.map(p => p.slice(root.length + 1)).sort()).toEqual([
      'empty/index.md: no concept in this folder — delete it',
      'index.md: stale — run `fsmbench index`',
      'new/index.md: missing — run `fsmbench index`',
      'states/index.md: stale — run `fsmbench index`'
    ]);
  });
});
