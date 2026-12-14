#!/usr/bin/env node

// src/cli.ts
import { cpSync, existsSync as existsSync5, mkdirSync, readFileSync as readFileSync5, readdirSync as readdirSync4, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import { basename, dirname, join as join5, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// src/config.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
var DEFAULTS = {
  docs: "docs",
  machines: "docs/states",
  flows: "docs/flows",
  flowFilePattern: "^\\d\\d-.*\\.md$",
  skipDocs: []
};
function loadConfig(root = ".") {
  const p = join(root, "machines.config.json");
  if (!existsSync(p)) return { ...DEFAULTS };
  return { ...DEFAULTS, ...JSON.parse(readFileSync(p, "utf8")) };
}

// src/okf.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, readdirSync, statSync, writeFileSync } from "node:fs";
import { join as join2 } from "node:path";
var unquote = (s) => {
  const t = s.trim();
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0] ? t.slice(1, -1) : t;
};
function parseFrontmatter(text) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(text);
  if (!m || m.index !== 0) return { data: {}, body: text };
  const data = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item) {
      if (key) data[key] = [...Array.isArray(data[key]) ? data[key] : [], unquote(item[1])];
      continue;
    }
    const kv = /^([\w.-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const value = kv[2].trim();
    key = value ? null : kv[1];
    data[kv[1]] = value.startsWith("[") && value.endsWith("]") ? [...value.slice(1, -1).matchAll(/\s*("[^"]*"|'[^']*'|[^,]+)/g)].map((x) => unquote(x[1])).filter(Boolean) : unquote(value);
  }
  return { data, body: text.slice(m[0].length) };
}
function frontmatterList(text, key) {
  const v = parseFrontmatter(text).data[key];
  if (v === void 0) return null;
  return (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean);
}
var str = (v) => typeof v === "string" ? v.trim() : "";
var RESERVED = ["index.md", "log.md"];
var ROOT_FRONTMATTER = `---
okf_version: "0.3"
title: State machines and flows
description: Elements, state machines, flows and findings of this project, kept true to the code by fsmbench check.
---
`;
function rootFrontmatter(root) {
  const path = join2(root, "index.md");
  const text = existsSync2(path) ? readFileSync2(path, "utf8") : "";
  const { data, body } = parseFrontmatter(text);
  if (body === text) return ROOT_FRONTMATTER;
  const block = text.slice(0, text.length - body.length);
  return "okf_version" in data ? block : block.replace(/^(﻿?---[ \t]*\r?\n)/, '$1okf_version: "0.3"\n');
}
function buildIndexes(root) {
  const files = /* @__PURE__ */ new Map();
  const collisions = [];
  const walk = (dir) => {
    const groups = /* @__PURE__ */ new Map();
    const folders = [];
    const types = /* @__PURE__ */ new Set();
    let collision = false;
    for (const f of readdirSync(dir).sort()) {
      if (f.startsWith(".")) continue;
      const p = join2(dir, f);
      if (statSync(p).isDirectory()) {
        const sub = walk(p);
        if (sub.size) folders.push(`* [${f}](${f}/) - ${[...sub].sort().join(", ")}`);
        for (const t of sub) types.add(t);
      } else if (f.toLowerCase() === "index.md" && f !== "index.md") {
        collision = true;
        collisions.push(p);
      } else if (f.endsWith(".md") && !RESERVED.includes(f)) {
        const { data } = parseFrontmatter(readFileSync2(p, "utf8"));
        const type = str(data.type);
        if (!type) continue;
        const description = str(data.description);
        if (!groups.has(type)) groups.set(type, []);
        groups.get(type).push(`* [${str(data.title) || f.slice(0, -3)}](${encodeURI(f)})${description ? ` - ${description}` : ""}`);
        types.add(type);
      }
    }
    const sections = [...groups.keys()].sort().map((t) => `# ${t}

${groups.get(t).join("\n")}
`);
    if (folders.length) sections.push(`# Folders

${folders.join("\n")}
`);
    if (!collision && (sections.length || dir === root))
      files.set(join2(dir, "index.md"), (dir === root ? rootFrontmatter(root) + "\n" : "") + (sections.join("\n") || "# Folders\n"));
    return types;
  };
  if (existsSync2(root)) walk(root);
  return { files, collisions };
}
function okfOptedIn(root) {
  const path = join2(root, "index.md");
  return existsSync2(path) && "okf_version" in parseFrontmatter(readFileSync2(path, "utf8")).data;
}
function writeIndexes(root) {
  const { files, collisions } = buildIndexes(root);
  const written = [];
  for (const [path, text] of files) {
    if (existsSync2(path) && readFileSync2(path, "utf8") === text) continue;
    writeFileSync(path, text);
    written.push(path);
  }
  return { written, collisions };
}
function checkOkf(root, docs) {
  if (!okfOptedIn(root)) return null;
  const problems = [];
  for (const { name, text } of docs) {
    const { data } = parseFrontmatter(text);
    const missing = ["type", "title", "description"].filter((k) => !str(data[k]));
    if (missing.length) problems.push(`${name}: frontmatter is missing ${missing.join(", ")}`);
  }
  const { files, collisions } = buildIndexes(root);
  for (const c of collisions) problems.push(`${c}: collides with the reserved index.md \u2014 rename it (e.g. GUIDE.md) and run \`fsmbench index\``);
  for (const [path, text] of files)
    if (!existsSync2(path) || readFileSync2(path, "utf8") !== text) problems.push(`${path}: ${existsSync2(path) ? "stale" : "missing"} \u2014 run \`fsmbench index\``);
  const orphans = (dir) => {
    for (const f of readdirSync(dir)) {
      if (f.startsWith(".")) continue;
      const p = join2(dir, f);
      if (statSync(p).isDirectory()) orphans(p);
      else if (f === "index.md" && !files.has(p)) problems.push(`${p}: no concept in this folder \u2014 delete it`);
    }
  };
  orphans(root);
  return problems;
}

// src/checks/states.ts
var quoted = (s) => [...s.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
var esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function tsValues(source, ref) {
  const [name, field] = ref.split(".");
  let body = null;
  if (field) {
    const iface = new RegExp(`(?:interface|type)\\s+${esc(name)}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(source);
    const m = iface && new RegExp(`\\b${esc(field)}\\??\\s*:\\s*([^;\\n]+)`).exec(iface[1]);
    body = m && m[1];
  } else {
    const m = new RegExp(`type\\s+${esc(name)}\\s*=\\s*([^;]+);`).exec(source);
    body = m && m[1];
  }
  return body ? quoted(body) : null;
}
function pyClassBody(source, name) {
  const m = new RegExp(`^class\\s+${esc(name)}\\s*(?:\\(([^)]*)\\))?\\s*:[^\\n]*\\n((?:[ \\t]+[^\\n]*\\n|\\s*\\n)*)`, "m").exec(source + "\n");
  return m ? { bases: m[1] || "", body: m[2] } : null;
}
function pyLiteral(expr) {
  const m = /Literal\[([^\]]*)\]/.exec(expr);
  return m ? quoted(m[1]) : null;
}
function pyValues(source, ref) {
  const [name, field] = ref.split(".");
  if (field) {
    const cls2 = pyClassBody(source, name);
    const m = cls2 && new RegExp(`^[ \\t]+${esc(field)}\\s*:\\s*([^\\n=]+)`, "m").exec(cls2.body);
    return m ? pyLiteral(m[1]) : null;
  }
  const alias = new RegExp(`^(?:type\\s+)?${esc(name)}\\s*(?::\\s*TypeAlias\\s*)?=\\s*([^\\n]+)`, "m").exec(source);
  if (alias) {
    const lit = pyLiteral(alias[1]);
    if (lit) return lit;
  }
  const cls = pyClassBody(source, name);
  if (!cls || !/Enum/.test(cls.bases)) return null;
  const out = [];
  for (const m of cls.body.matchAll(/^[ \t]+([A-Za-z_]\w*)\s*=\s*([^\n#]+)/gm)) {
    const [, member, value] = m;
    const str2 = /^\s*['"]([^'"]*)['"]/.exec(value);
    out.push(str2 ? str2[1] : member);
  }
  return out.length ? out : null;
}
function declaredStates(source, file, ref) {
  return file.endsWith(".py") ? pyValues(source, ref) : tsValues(source, ref);
}
var escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function firstCells(section2) {
  return section2.split("\n").filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).map((l) => l.split("|")[1] || "").slice(1);
}
function codeSpans(section2) {
  return [...section2.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
}
function missingStates(doc, readSource) {
  const decl = frontmatterList(doc, "x-fsmbench-code-states") ?? (/<!--\s*(?:code-states|estados-do-codigo):\s*([^>]*?)\s*-->/.exec(doc)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!decl.length) return { refs: [], missing: [], unresolved: [], extra: [] };
  const states2 = (/^## (?:States|Estados)\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc) || [])[1] || "";
  const report = { refs: [], missing: [], unresolved: [], extra: [] };
  const cells2 = firstCells(states2);
  const spans = codeSpans(states2);
  const all = /* @__PURE__ */ new Set();
  for (const raw of decl) {
    const [file, ref] = raw.split("#");
    const src = readSource(file);
    const values = src == null || !ref ? null : declaredStates(src, file, ref);
    if (!values) {
      report.unresolved.push(raw);
      continue;
    }
    report.refs.push(raw);
    for (const v of values) {
      all.add(v);
      const re = new RegExp(`(^|[^\\w])${escRe(v)}([^\\w]|$)`);
      if (!cells2.some((c) => re.test(c)) && !spans.some((c) => re.test(c))) report.missing.push(`${raw} \u2192 '${v}'`);
    }
  }
  if (report.refs.length) {
    for (const c of cells2) for (const m of c.matchAll(/`([^`]+)`/g)) if (!all.has(m[1]) && /^[\w.-]+$/.test(m[1])) report.extra.push(m[1]);
  }
  return report;
}

// src/checks/symbols.ts
import { execSync } from "node:child_process";
import { existsSync as existsSync3, readFileSync as readFileSync3, readdirSync as readdirSync2, statSync as statSync2 } from "node:fs";
import { join as join3 } from "node:path";
var SEG = String.raw`[A-Za-z_$](?:[\w$-]*[\w$])?`;
var ITEM = String.raw`(?:(?:GET|POST|PUT|PATCH|DELETE|ALL|USE) \/[^\s,\x60|)]*|${SEG}(?:\.${SEG})*)`;
var SYMBOL_REF = new RegExp(String.raw`(?<![\w./-])((?:[\w.-]+\/)*[\w.-]+\.(?:tsx?|mjs|cjs|js|py|sql|ya?ml|json))#(${ITEM}(?:,${ITEM})*)`, "g");
var esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function declaredTs(src, name) {
  const n = esc2(name);
  return new RegExp(`\\b(?:function\\*?|class|interface|type|enum|namespace|const|let|var)\\s+${n}(?![\\w$])`).test(src) || new RegExp(`(?:^|[\\s{,;(])(?:(?:async|static|public|private|protected|readonly|override|abstract|get|set)\\s+)*['"]?${n}['"]?\\??\\s*(?:<[^>\\n]*>\\s*)?[:=(]`, "m").test(src);
}
function declaredPy(src, name) {
  const n = esc2(name);
  return new RegExp(`^[ \\t]*(?:async\\s+)?(?:def|class)\\s+${n}\\b`, "m").test(src) || new RegExp(`^[ \\t]*${n}\\s*(?::[^=\\n]+)?(?:=|$)`, "m").test(src) || new RegExp(`[(,]\\s*${n}\\s*=(?!=)`).test(src) || new RegExp(`\\b(?:task_id|dag_id)\\s*=\\s*['"]${n}['"]`).test(src) || new RegExp(`\\bDAG\\(\\s*['"]${n}['"]`).test(src);
}
function declaredSql(src, symbol) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\{#[\s\S]*?#\}/g, " ").replace(/--[^\n]*/g, " ");
  return symbol.split(".").every((name) => new RegExp(`(?<![\\w$])${esc2(name)}(?![\\w$])`, "i").test(code));
}
function declaredYaml(src, symbol) {
  const lines = src.split("\n");
  let from = 0, indent = -1;
  for (const seg of symbol.split(".")) {
    const key = new RegExp(`^(\\s*)(?:-\\s+)?(?:${esc2(seg)}\\s*:|name:\\s*['"]?${esc2(seg)}['"]?\\s*(?:#.*)?$)`);
    let found = -1;
    for (let i = from; i < lines.length; i++) {
      const m = key.exec(lines[i]);
      if (!m) continue;
      const ind = m[1].length;
      if (ind > indent) {
        found = i;
        indent = ind;
        break;
      }
    }
    if (found < 0) return false;
    from = found + 1;
  }
  return true;
}
function declaredJson(src, symbol) {
  let node;
  try {
    node = JSON.parse(src);
  } catch {
    return false;
  }
  for (const seg of symbol.split(".")) {
    if (Array.isArray(node)) node = node.find((x) => x && typeof x === "object" && (x.name === seg || x.id === seg));
    else if (node && typeof node === "object" && seg in node) node = node[seg];
    else return false;
    if (node === void 0) return false;
  }
  return true;
}
function hasSymbol(src, symbol, file) {
  const route = /^(GET|POST|PUT|PATCH|DELETE|ALL|USE) (\S+)$/.exec(symbol);
  if (route) return new RegExp(`\\.${route[1].toLowerCase()}\\(\\s*['"\`]${esc2(route[2])}['"\`]`).test(src);
  if (file.endsWith(".sql")) return symbol === file.split("/").pop().slice(0, -4) || declaredSql(src, symbol);
  if (/\.ya?ml$/.test(file)) return declaredYaml(src, symbol);
  if (file.endsWith(".json")) return declaredJson(src, symbol);
  const declared = file.endsWith(".py") ? declaredPy : declaredTs;
  return symbol.split(".").every((name) => declared(src, name));
}
function proseLines(text) {
  const out = [];
  let fence = false;
  text.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      return;
    }
    if (!fence) out.push([i, line]);
  });
  return out;
}
var filesCache;
function repoFiles(root = ".") {
  if (filesCache) return filesCache;
  try {
    filesCache = execSync("git ls-files --cached --others --exclude-standard", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
    return filesCache;
  } catch {
  }
  const out = [];
  const walk = (dir) => {
    for (const f of readdirSync2(join3(root, dir || "."))) {
      if (["node_modules", ".git", "dist", "build", "coverage", "__pycache__", ".venv"].includes(f)) continue;
      const p = dir ? `${dir}/${f}` : f;
      if (statSync2(join3(root, p)).isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk("");
  return filesCache = out;
}
function resolvePath(ref, docText, files) {
  const clean = ref.replace(/^\.\//, "");
  if (files.includes(clean)) return { path: clean };
  const cands = files.filter((f) => f.endsWith("/" + clean));
  if (cands.length === 1) return { path: cands[0] };
  if (!cands.length) return { missing: true };
  const inDoc = cands.filter((c) => docText.includes(c));
  return inDoc.length === 1 ? { path: inDoc[0] } : { ambiguous: cands };
}
function checkRefs(docs, opts) {
  const problems = [];
  let total = 0;
  const sources = /* @__PURE__ */ new Map();
  for (const { name, text } of docs) {
    for (const [i, line] of proseLines(text)) {
      for (const m of line.matchAll(SYMBOL_REF)) {
        const r = resolvePath(m[1], text, opts.files);
        if (opts.only && !(r.path && opts.only.includes(r.path))) continue;
        total += 1;
        const at = { doc: name, line: i + 1, ref: m[0] };
        if (!r.path) {
          problems.push({ ...at, problem: r.ambiguous ? `ambiguous path (${r.ambiguous.join(", ")})` : "file does not exist" });
          continue;
        }
        if (!sources.has(r.path)) sources.set(r.path, opts.readFile(r.path));
        const src = sources.get(r.path);
        if (src == null) {
          problems.push({ ...at, problem: "file does not exist" });
          continue;
        }
        const missing = m[2].split(",").filter((s) => !hasSymbol(src, s, r.path));
        if (missing.length) problems.push({ ...at, problem: `missing symbol: ${missing.join(", ")}` });
      }
    }
  }
  return { total, problems };
}
function markdownFiles(dir, skip = []) {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync2(d)) {
      const p = join3(d, f);
      if (statSync2(p).isDirectory()) {
        if (f !== "resolved" && f !== "resolvidos") walk(p);
      } else if (f.endsWith(".md") && !skip.includes(p)) out.push(p);
    }
  };
  if (existsSync3(dir)) walk(dir);
  return out.sort();
}
var readText = (f) => existsSync3(f) ? readFileSync3(f, "utf8") : null;

// src/checks/trace.ts
import { existsSync as existsSync4, readFileSync as readFileSync4, readdirSync as readdirSync3 } from "node:fs";
import { join as join4 } from "node:path";
var TRANSITION_REF = /(?<![\w#])(\d{2})#([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)/g;
function machineTransitions(doc) {
  const ids = /* @__PURE__ */ new Set();
  for (const [, body] of doc.matchAll(/^##+ [^\n]*Transi(?:[çc]|tion)[^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm)) {
    for (const line of body.split("\n")) {
      const m = /^\|\s*([^|]+?)\s*\|/.exec(line);
      if (m && /^[A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*$/.test(m[1]) && !/\((?:removed on|removida em) /.test(line)) ids.add(m[1]);
    }
  }
  const decl = /<!--\s*(?:internal-transitions|transicoes-internas):\s*([^>]*?)\s*-->/.exec(doc);
  const internal = new Set(frontmatterList(doc, "x-fsmbench-internal-transitions") ?? (decl ? decl[1].split(",").map((s) => s.trim()).filter(Boolean) : []));
  return { ids, internal };
}
function flowRefs(flows, { pathOnly = false } = {}) {
  const refs = /* @__PURE__ */ new Map();
  for (const { name, text } of flows) {
    text.split("\n").forEach((line, i) => {
      if (pathOnly && !/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!refs.has(key)) refs.set(key, []);
        refs.get(key).push(`${name}:${i + 1}`);
      }
    });
  }
  return refs;
}
function trace(machines, refs, pathRefs = refs) {
  const dangling = [];
  for (const [key, where] of refs) {
    const [nn, id] = key.split("#");
    if (!machines.get(nn)?.ids.has(id)) dangling.push(`${key} (in ${where.slice(0, 3).join(", ")})`);
  }
  const uncovered = [];
  for (const [nn, { ids, internal }] of machines) for (const id of ids) if (!pathRefs.has(`${nn}#${id}`) && !internal.has(id)) uncovered.push(`${nn}#${id}`);
  return { dangling, uncovered };
}
function loadMachinesAndFlows(machinesDir, flowsDir, flowPattern) {
  const machines = /* @__PURE__ */ new Map();
  const machineDocs = [];
  if (existsSync4(machinesDir)) {
    for (const f of readdirSync3(machinesDir).filter((f2) => /^\d\d-.*\.md$/.test(f2)).sort()) {
      const text = readFileSync4(join4(machinesDir, f), "utf8");
      machines.set(f.slice(0, 2), machineTransitions(text));
      machineDocs.push({ name: join4(machinesDir, f), text });
    }
  }
  const flows = existsSync4(flowsDir) ? readdirSync3(flowsDir).filter((f) => flowPattern.test(f)).sort().map((f) => ({ name: join4(flowsDir, f), text: readFileSync4(join4(flowsDir, f), "utf8") })) : [];
  return { machines, machineDocs, flows, refs: flowRefs(flows), pathRefs: flowRefs(flows, { pathOnly: true }) };
}

// src/checks/impact.ts
import { execSync as execSync2 } from "node:child_process";
function changedFiles(base, root = ".") {
  const run = (cmd2) => {
    try {
      return execSync2(cmd2, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
    } catch {
      return [];
    }
  };
  return [.../* @__PURE__ */ new Set([...run(`git diff --name-only ${base}`), ...run("git ls-files --others --exclude-standard")])];
}
var TEST_REF = /`?((?:[\w.-]+\/)*[\w.-]+\.(?:test|spec)\.[tj]sx?|(?:[\w.-]+\/)*test_[\w-]+\.py|(?:[\w.-]+\/)*[\w-]+_test\.py)\s*›\s*([^`|]+)`?/g;
var ROW_ID = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/;
function rowsOf(text, id) {
  const inside = [], any = [];
  let inTransitions = false;
  for (const line of text.split("\n")) {
    if (/^## /.test(line)) {
      inTransitions = /Transi/.test(line);
      continue;
    }
    if (ROW_ID.exec(line)?.[1] === id) (inTransitions ? inside : any).push(line);
  }
  return inside.length ? inside : any;
}
function compactRow(line, max = 110) {
  const text = line.split("|").slice(2, 5).map((c) => c.trim()).filter(Boolean).join(" \xB7 ");
  return text.length > max ? text.slice(0, max - 1) + "\u2026" : text;
}
var nodeId = (l) => /^#{2,6}\s+([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*)(?![\w.])/.exec(l)?.[1];
function nodeOf(text, id) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => nodeId(l) === id);
  if (start < 0) return null;
  const level = /^#+/.exec(lines[start])[0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = /^(#+)\s/.exec(lines[i]);
    if (h && (nodeId(lines[i]) || h[1].length <= level)) {
      end = i;
      break;
    }
  }
  const children = lines.slice(end).map(nodeId).filter((c) => !!c && c.startsWith(id + "."));
  return { text: lines.slice(start, end).join("\n").trimEnd(), children };
}
function impact(changed, machineDocs, flows, allDocs, files) {
  const code = changed.filter((f) => !f.endsWith(".md"));
  const transitions = /* @__PURE__ */ new Map();
  for (const { name, text } of machineDocs) {
    const nn = /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
    if (!nn) continue;
    for (const line of text.split("\n")) {
      const id = ROW_ID.exec(line)?.[1];
      if (!id) continue;
      for (const f of code) if (line.includes(f) || line.includes(f.split("/").pop() + "#")) {
        if (!transitions.has(f)) transitions.set(f, []);
        transitions.get(f).push(`${nn}#${id}`);
      }
    }
  }
  const wanted = new Set([...transitions.values()].flat());
  const flowsByTransition = /* @__PURE__ */ new Map();
  for (const { name, text } of flows) {
    text.split("\n").forEach((line, i) => {
      if (!/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!wanted.has(key)) continue;
        if (!flowsByTransition.has(key)) flowsByTransition.set(key, []);
        flowsByTransition.get(key).push(`${name}:${i + 1}`);
      }
    });
  }
  const { problems: staleRefs } = checkRefs(allDocs, { files, readFile: readText, only: code });
  const staleTests = [];
  const unquote2 = (s) => s.replace(/["“”]/g, "");
  for (const { name, text } of allDocs) {
    text.split("\n").forEach((line, i) => {
      for (const m of line.matchAll(TEST_REF)) {
        const file = files.find((f) => f === m[1] || f.endsWith("/" + m[1]));
        if (!file || !code.includes(file)) continue;
        const src = readText(file);
        if (src == null) continue;
        const title2 = unquote2(m[2].split("\u203A").pop()).split("\u2026")[0].trim().slice(0, 30);
        if (title2.length >= 8 && !unquote2(src).includes(title2)) staleTests.push(`${name}:${i + 1} cites a missing test: ${m[1]} \u203A ${title2}\u2026`);
      }
    });
  }
  return { transitions, flowsByTransition, staleRefs, staleTests };
}

// src/checks/neighbors.ts
var symbolKeys = (file, items) => items.split(",").map((s) => `${file.split("/").pop()}#${s.trim()}`);
function scan({ name, text }, kind) {
  const nn = kind === "machine" ? /(\d\d)-[^/]*\.md$/.exec(name)?.[1] : void 0;
  const out = [];
  let inTransitions = false, node, level = 0;
  text.split("\n").forEach((line, i) => {
    const h = /^(#+)\s/.exec(line);
    if (h) {
      if (h[1].length === 2) inTransitions = /Transi/.test(line);
      const id = nodeId(line);
      if (id) {
        node = id;
        level = h[1].length;
      } else if (h[1].length <= level) node = void 0;
    }
    const row = ROW_ID.exec(line)?.[1];
    const own = nn && inTransitions && row ? `${nn}#${row}` : void 0;
    const transitions = [...line.matchAll(TRANSITION_REF)].map((m) => `${m[1]}#${m[2]}`);
    const symbols = [...line.matchAll(SYMBOL_REF)].flatMap((m) => symbolKeys(m[1], m[2]));
    if (!own && !transitions.length && !symbols.length) return;
    const label2 = kind === "flow" ? node : row ?? node;
    out.push({ where: own ?? (label2 ? `${name} \u203A ${label2}` : `${name}:${i + 1}`), kind, own, row, transitions, symbols });
  });
  return out;
}
function neighbors(start, machineDocs, flows, allDocs, { depth = 1, hub = 8 } = {}) {
  const known = new Set([...machineDocs, ...flows].map((d) => d.name));
  const lines = [
    ...machineDocs.flatMap((d) => scan(d, "machine")),
    ...flows.flatMap((d) => scan(d, "flow")),
    ...allDocs.filter((d) => !known.has(d.name)).flatMap((d) => scan(d, "other"))
  ];
  const bySymbol = /* @__PURE__ */ new Map();
  for (const l of lines) if (l.own) for (const s of l.symbols) (bySymbol.get(s) ?? bySymbol.set(s, /* @__PURE__ */ new Set()).get(s)).add(l.own);
  const sym = SYMBOL_REF.exec(start);
  SYMBOL_REF.lastIndex = 0;
  const startSymbols = sym ? symbolKeys(sym[1], sym[2]) : [];
  const reached = /* @__PURE__ */ new Map();
  const hubs = /* @__PURE__ */ new Set();
  let frontier = sym ? [] : [start];
  const visit = (ref, hop, via, next) => {
    if (ref === start || reached.has(ref)) return;
    reached.set(ref, { ref, hop, via });
    next.push(ref);
  };
  for (const s of startSymbols) for (const t of bySymbol.get(s) ?? []) visit(t, 1, `cites ${s}`, frontier);
  for (let hop = sym ? 2 : 1; hop <= depth; hop++) {
    const next = [];
    for (const k of frontier) {
      for (const l of lines) {
        if (l.own === k) {
          for (const t of l.transitions) visit(t, hop, `${k} cites it`, next);
          for (const s of l.symbols) {
            const others = [...bySymbol.get(s) ?? []].filter((t) => t !== k);
            if (others.length > hub) hubs.add(`${s} (${others.length + 1} transitions)`);
            else for (const t of others) visit(t, hop, `shares ${s} with ${k}`, next);
          }
        } else if (l.own && l.transitions.includes(k)) visit(l.own, hop, `cites ${k}`, next);
      }
    }
    frontier = next;
  }
  const cites = (l, ref) => l.transitions.includes(ref) || startSymbols.some((s) => ref === start && l.symbols.includes(s));
  const flowsBy = /* @__PURE__ */ new Map();
  for (const ref of [start, ...reached.keys()]) {
    const nodes = [...new Set(lines.filter((l) => l.kind === "flow" && cites(l, ref)).map((l) => l.where))];
    if (nodes.length) flowsBy.set(ref, nodes);
  }
  const mentions = [...new Set(lines.filter((l) => l.kind !== "flow" && !l.own && cites(l, start)).map((l) => l.where))];
  const startCode = new Set(lines.filter((l) => l.own === start).flatMap((l) => l.symbols).filter((s) => bySymbol.get(s).size <= hub + 1));
  const sameCode = [...new Set(lines.filter((l) => l.kind === "other" && l.row && !mentions.includes(l.where) && l.symbols.some((s) => startCode.has(s))).map((l) => l.where))];
  const found = lines.some((l) => l.own === start) || reached.size > 0 || flowsBy.size > 0 || mentions.length > 0;
  return { found, transitions: [...reached.values()], flows: flowsBy, mentions, sameCode, hubs: [...hubs] };
}

// src/checks/diagram.ts
var START = "[*]";
var plain = (s) => s.replace(/[`*"]/g, "").replace(/\s+/g, " ").trim();
function states(side) {
  const bare = side.replace(/\([^)]*\)/g, "").trim() || side.trim();
  return bare.split(/\s*\/\s*/).map(plain).map((s) => !s || /^([—–-]|\[\])$/.test(s) ? START : s);
}
function parseTransitions(text) {
  const out = [];
  let inside = false;
  for (const line of text.split("\n")) {
    if (/^## /.test(line)) {
      inside = /Transi/.test(line);
      continue;
    }
    const id = ROW_ID.exec(line)?.[1];
    if (!inside || !id || /\((?:removed on|removida em) /.test(line)) continue;
    const cells2 = line.split("|").map((c) => c.trim());
    const [, , fromTo = "", trigger = "", channel = ""] = cells2;
    const both = fromTo.includes("\u21C4");
    const parts = fromTo.split(/→|⇄/);
    for (let i = 0; i + 1 < parts.length; i++) {
      const from = states(parts[i]);
      const same = /^(same|mesmo|idem)$/i.test(plain(parts[i + 1]).replace(/\([^)]*\)/g, "").trim());
      const pairs = same ? from.map((s) => [[s], [s]]) : [[from, states(parts[i + 1])]];
      for (const [f, t] of pairs) {
        out.push({ id, from: f, to: t, trigger: plain(trigger), channel: plain(channel) });
        if (both) out.push({ id, from: t, to: f, trigger: plain(trigger), channel: plain(channel) });
      }
    }
  }
  return out;
}
var cut = (s, max) => s.length > max ? s.slice(0, max - 1) + "\u2026" : s;
var label = (s) => plain(s.replace(/[:;<>{}|]/g, " ")).replace(/#/g, "#35;");
var title = (doc) => plain(/^#\s+(.+)$/m.exec(doc.text)?.[1] ?? doc.name);
var nnOf = (name) => /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
function stateDiagram(doc) {
  const ids = /* @__PURE__ */ new Map();
  const id = (s) => s === START ? START : ids.get(s) ?? ids.set(s, `s${ids.size}`).get(s);
  const arrows = [];
  for (const t of parseTransitions(doc.text)) {
    for (const f of t.from) for (const to of t.to) {
      arrows.push(`    ${id(f)} --> ${id(to)}: ${label(`${t.id} \xB7 ${cut(t.trigger, 44)}${t.channel ? ` (${cut(t.channel, 12)})` : ""}`)}`);
    }
  }
  const decl = [...ids].map(([name, k]) => `    state "${label(name)}" as ${k}`);
  return ["stateDiagram-v2", ...decl, ...arrows].join("\n");
}
function neighborDiagram(start, machineDocs, flows, allDocs) {
  const byNn = new Map(machineDocs.map((d) => [nnOf(d.name), d]));
  const parsed = new Map([...byNn].map(([k, d]) => [k, parseTransitions(d.text)]));
  const exists = (ref) => {
    const [m, t] = ref.split("#");
    return !!parsed.get(m)?.some((x) => x.id === t);
  };
  if (!exists(start)) return null;
  const drawn = /* @__PURE__ */ new Map();
  const draw = (ref) => {
    const [m, t] = ref.split("#");
    (drawn.get(m) ?? drawn.set(m, /* @__PURE__ */ new Set()).get(m)).add(t);
  };
  draw(start);
  const links = /* @__PURE__ */ new Map();
  for (const n of neighbors(start, machineDocs, flows, allDocs).transitions) {
    if (!exists(n.ref)) continue;
    draw(n.ref);
    links.set(`${start} ${n.ref}`, /shares (\S+)/.exec(n.via)?.[1] ?? n.via);
  }
  const node = (m, tid) => `t${m}_${tid.replace(/\W/g, "_")}`;
  const lines = ["flowchart LR"];
  for (const [m, ids] of drawn) {
    const stateIds = /* @__PURE__ */ new Map();
    const sid = (s) => stateIds.get(s) ?? stateIds.set(s, `m${m}s${stateIds.size}`).get(s);
    lines.push(`  subgraph M${m}["${label(title(byNn.get(m)))}"]`);
    const body = [];
    const seen = /* @__PURE__ */ new Set();
    for (const t of parsed.get(m)) {
      if (!ids.has(t.id)) continue;
      if (!seen.has(t.id)) {
        seen.add(t.id);
        body.push(`    ${node(m, t.id)}{{"${label(`${m}#${t.id} \xB7 ${cut(t.trigger, 36)}${t.channel ? ` (${cut(t.channel, 12)})` : ""}`)}"}}`);
      }
      for (const f of t.from) body.push(`    ${sid(f)} --> ${node(m, t.id)}`);
      for (const to of t.to) body.push(`    ${node(m, t.id)} --> ${sid(to)}`);
    }
    for (const [name, k] of stateIds) lines.push(`    ${k}(["${name === START ? "\u25CF" : label(name)}"])`);
    lines.push(...new Set(body), "  end");
  }
  for (const [pair, why] of links) {
    const [a, b] = pair.split(" ").map((r) => r.split("#"));
    lines.push(`  ${node(a[0], a[1])} -. "${label(cut(why, 48))}" .- ${node(b[0], b[1])}`);
  }
  const [sm, st] = start.split("#");
  lines.push(`  style ${node(sm, st)} stroke-width:3px`);
  return lines.join("\n");
}

// src/formal/types.ts
var MAX_MICRO_STEPS = 64;
function isActive(regionsByName, c, ref) {
  if (!ref) return true;
  const dot = ref.indexOf(".");
  const region = ref.slice(0, dot);
  if (c[region] !== ref.slice(dot + 1)) return false;
  return isActive(regionsByName, c, regionsByName.get(region)?.parent);
}
function normalize(model, c) {
  const byName = new Map(model.regions.map((r) => [r.name, r]));
  const out = { ...c };
  for (const r of model.regions) if (r.parent && !isActive(byName, out, r.parent)) out[r.name] = r.initial;
  return out;
}
function react(model, pre, event) {
  const byName = new Map(model.regions.map((r) => [r.name, r]));
  const next = { ...pre };
  const fired = [];
  const emits = [];
  for (const r of model.regions) {
    if (!isActive(byName, next, r.parent)) continue;
    const ts = model.transitions.filter(
      (t2) => t2.region === r.name && t2.event === event && (t2.from === "*" || t2.from === next[r.name]) && (!t2.guard || t2.guard(pre))
    );
    if (ts.length > 1) throw new Error(`nondeterministic: ${ts.length} transitions in ${r.name} for ${event} at ${JSON.stringify(pre)}`);
    const t = ts[0];
    if (!t) continue;
    next[r.name] = t.to;
    fired.push(t);
    if (t.emits) emits.push(...t.emits);
  }
  return { config: normalize(model, next), fired, emits };
}
function step(model, config, event) {
  let c = config;
  const fired = [];
  const processed = [];
  const pending = [];
  const queue = [event];
  for (let n = 0; queue.length; n++) {
    if (n >= MAX_MICRO_STEPS) throw new Error(`endless S chain starting at ${event}`);
    const e = queue.shift();
    const r = react(model, c, e);
    if (r.fired.length) processed.push(e);
    c = r.config;
    fired.push(...r.fired);
    for (const em of r.emits) (em.channel === "S" ? queue : pending).push(em.event);
  }
  return { config: c, fired, processed, pending };
}

// src/formal/bisim.ts
var TAU = "\u03C4";
function tauClosure(lts) {
  return lts.out.map((_, s) => {
    const seen = /* @__PURE__ */ new Set([s]);
    const stack = [s];
    while (stack.length) {
      const u = stack.pop();
      for (const [a, v] of lts.out[u]) if (a === TAU && !seen.has(v)) seen.add(v), stack.push(v);
    }
    return [...seen];
  });
}
function bisimulation(lts, weak = true) {
  const n = lts.label.length;
  const clo = weak ? tauClosure(lts) : null;
  let block = renumber(lts.label);
  let count = countOf(block);
  for (; ; ) {
    const after = weak ? clo.map((c) => [...new Set(c.map((v) => block[v]))]) : block.map((b) => [b]);
    const sigs = new Array(n);
    for (let s = 0; s < n; s++) {
      const moves = /* @__PURE__ */ new Set();
      for (const u of weak ? clo[s] : [s]) {
        if (weak) moves.add(`${TAU}:${block[u]}`);
        for (const [a, v] of lts.out[u]) {
          if (weak && a === TAU) continue;
          for (const b of after[v]) moves.add(`${a}:${b}`);
        }
      }
      sigs[s] = `${block[s]}|${[...moves].sort().join(",")}`;
    }
    const next = renumber(sigs);
    const nextCount = countOf(next);
    if (nextCount === count) return next;
    block = next;
    count = nextCount;
  }
}
function renumber(keys) {
  const ids = /* @__PURE__ */ new Map();
  return keys.map((k) => ids.has(k) ? ids.get(k) : (ids.set(k, ids.size), ids.size - 1));
}
var countOf = (block) => block.reduce((m, b) => Math.max(m, b + 1), 0);
function makeSettle(model) {
  const names = model.regions.map((r) => r.name);
  const ckey = (c) => names.map((r) => c[r]).join(",");
  const live = new Set(model.transitions.map((t) => t.event));
  const byEvent = /* @__PURE__ */ new Map();
  for (const t of model.transitions) byEvent.set(t.event, [...byEvent.get(t.event) || [], t]);
  const sub = /* @__PURE__ */ new Map();
  const subModel = (e) => {
    let m = sub.get(e);
    if (!m) {
      const evs = /* @__PURE__ */ new Set([e]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const t of model.transitions)
          if (evs.has(t.event)) {
            for (const em of t.emits || []) if (em.channel === "S" && !evs.has(em.event)) evs.add(em.event), grew = true;
          }
      }
      sub.set(e, m = { ...model, transitions: model.transitions.filter((t) => evs.has(t.event)) });
    }
    return m;
  };
  const memo = /* @__PURE__ */ new Map();
  const stepMemo = (c, k, e) => {
    const mk = `${k}#${e}`;
    let r = memo.get(mk);
    if (!r) {
      if (memo.size > 2e5) memo.clear();
      memo.set(mk, r = step(subModel(e), c, e));
    }
    return r;
  };
  const stats = { maxPending: 0 };
  const settle = (c, e, k = ckey(c)) => {
    if (!byEvent.get(e)?.some((t) => t.from === "*" || t.from === c[t.region])) return null;
    const r0 = stepMemo(c, k, e);
    if (!r0.fired.length) return null;
    const results = /* @__PURE__ */ new Map();
    const seen = /* @__PURE__ */ new Set();
    const stack = [[r0.config, [...new Set(r0.pending.filter((x) => live.has(x)))].sort()]];
    while (stack.length) {
      const [cfg2, pending] = stack.pop();
      const kk = ckey(cfg2);
      const nk = `${kk}|${pending.join(",")}`;
      if (seen.has(nk)) continue;
      seen.add(nk);
      stats.maxPending = Math.max(stats.maxPending, pending.length);
      if (!pending.length) {
        results.set(kk, cfg2);
        continue;
      }
      for (const x of pending) {
        const r = stepMemo(cfg2, kk, x);
        stack.push([r.config, [.../* @__PURE__ */ new Set([...pending.filter((y) => y !== x), ...r.pending.filter((y) => live.has(y))])].sort()]);
      }
    }
    return [...results.values()];
  };
  return { settle, ckey, stats };
}
function buildLTS(model, maxStates = 1e5) {
  const { settle, ckey, stats } = makeSettle(model);
  const configs = [];
  const index2 = /* @__PURE__ */ new Map();
  const parent = [];
  const depth = [];
  const out = [];
  let truncated = false;
  let nondeterministic = 0;
  const add = (c, from) => {
    const k = ckey(c);
    let i = index2.get(k);
    if (i === void 0) {
      if (configs.length >= maxStates) return truncated = true, -1;
      i = configs.length;
      index2.set(k, i);
      configs.push(c);
      parent.push(from);
      depth.push(from ? depth[from[0]] + 1 : 0);
      out.push([]);
    }
    return i;
  };
  add(model.initial(), null);
  for (let i = 0; i < configs.length; i++) {
    if (process.env.BISIM_PROGRESS && i % 1e4 === 0) console.error(`bisim: ${i}/${configs.length} (prof. ${depth[i]})`);
    const c = configs[i];
    const k = ckey(c);
    for (const e of model.externalEvents) {
      const next = settle(c, e, k);
      if (!next) {
        out[i].push([e, i]);
        continue;
      }
      if (next.length > 1) nondeterministic++;
      for (const n of next) {
        const j = add(n, [i, e]);
        if (j >= 0) out[i].push([e, j]);
      }
    }
  }
  return { configs, out, parent, depth, nondeterministic, maxPending: stats.maxPending, truncated };
}
function pathTo(lts, s) {
  const path = [];
  for (let p = lts.parent[s]; p; p = lts.parent[p[0]]) path.unshift(p[1]);
  return path;
}
function pairsWithin(lts, cls, fields, value, tag = () => "") {
  const byClass = /* @__PURE__ */ new Map();
  cls.forEach((k, i) => {
    const vk = JSON.stringify(fields.map((f) => value(i, f)));
    const m = byClass.get(k) || byClass.set(k, /* @__PURE__ */ new Map()).get(k);
    const cur = m.get(vk);
    if (cur === void 0 || lts.depth[i] < lts.depth[cur]) m.set(vk, i);
  });
  const best = /* @__PURE__ */ new Map();
  for (const m of byClass.values()) {
    const reps = [...m.values()];
    for (let x = 0; x < reps.length; x++)
      for (let y = x + 1; y < reps.length; y++) {
        const [i, j] = [reps[x], reps[y]];
        const differ = fields.filter((f) => value(i, f) !== value(j, f));
        const key = `${tag(i)}|${differ.join("+")}`;
        const cost = lts.depth[i] + lts.depth[j];
        const cur = best.get(key);
        if (cur && cost >= cur.cost) {
          cur.count++;
          continue;
        }
        best.set(key, { differ, count: (cur?.count || 0) + 1, cost, a: pathTo(lts, i), b: pathTo(lts, j), configA: lts.configs[i], configB: lts.configs[j] });
      }
  }
  return [...best.values()].sort((u, v) => u.cost - v.cost).map(({ cost: _cost, ...p }) => p);
}
function labelLTS(lts, observe) {
  return { out: lts.out, label: lts.configs.map((c) => JSON.stringify(observe(c))) };
}
function analyze(model, lts, opts) {
  if (lts.truncated) throw new Error("LTS truncated: raise maxStates or restrict the external events");
  const full = labelLTS(lts, model.observe);
  const cls = bisimulation(full, false);
  const names = model.regions.map((r) => r.name);
  const merges = [];
  const irrelevantRegions = [];
  for (const r of model.regions) {
    const groups = /* @__PURE__ */ new Map();
    lts.configs.forEach((c, i) => {
      const k = names.map((n) => n === r.name ? "" : c[n]).join(",");
      (groups.get(k) || groups.set(k, /* @__PURE__ */ new Map()).get(k)).set(c[r.name], cls[i]);
    });
    let all = true;
    for (let x = 0; x < r.states.length; x++)
      for (let y = x + 1; y < r.states.length; y++) {
        let pairs = 0;
        let ok = true;
        for (const g of groups.values()) {
          const [a, b] = [g.get(r.states[x]), g.get(r.states[y])];
          if (a === void 0 || b === void 0) continue;
          pairs++;
          if (a !== b) {
            ok = false;
            break;
          }
        }
        if (ok && pairs) merges.push({ region: r.name, states: [r.states[x], r.states[y]], pairs });
        else all = false;
      }
    if (all) irrelevantRegions.push(r.name);
  }
  const suspicious = pairsWithin(lts, cls, opts.business, (i, f) => lts.configs[i][f]);
  const obs = lts.configs.map((c) => model.observe(c));
  const screenLts = labelLTS(lts, (c) => {
    const o = model.observe(c);
    return opts.screen.map((f) => o[f]);
  });
  const scls = bisimulation(screenLts, false);
  const screenOf = (o) => opts.screen.map((f) => String(o[f])).join(" | ");
  const decoding = pairsWithin(lts, scls, opts.truth, (i, f) => obs[i][f], (i) => screenOf(obs[i])).map((p) => ({
    ...p,
    screen: screenOf(model.observe(p.configA))
  }));
  return {
    configs: lts.configs.length,
    edges: lts.out.reduce((s, o) => s + o.length, 0),
    nondeterministic: lts.nondeterministic,
    maxPending: lts.maxPending,
    observations: new Set(full.label).size,
    classes: countOf(cls),
    merges,
    irrelevantRegions,
    suspicious,
    screenClasses: countOf(scls),
    decoding
  };
}

// src/formal/reduce.ts
function fifo(model, c, events) {
  for (const e of events) for (const q = [e]; q.length; ) {
    const r = step(model, c, q.shift());
    c = r.config;
    q.push(...r.pending);
  }
  return c;
}
function reduceSlice(model, slice, opts, maxStates = 2e5) {
  const start = fifo(model, model.initial(), slice.setup || []);
  const m = { ...model, initial: () => start, externalEvents: slice.events };
  const lts = buildLTS(m, maxStates);
  return { lts, a: analyze(m, lts, opts) };
}
var cfgText = (c) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" ");
var pathText = (p) => p.length ? p.join(" \u2192 ") : "start";
var pairLines = (ps, max = 5) => ps.slice(0, max).flatMap((p) => [
  `    \xB7 differ in ${p.differ.join("+")}${p.count > 1 ? ` (${p.count} pairs)` : ""}`,
  `      A: ${cfgText(p.configA)}  \u2190 ${pathText(p.a)}`,
  `      B: ${cfgText(p.configB)}  \u2190 ${pathText(p.b)}`
]).concat(ps.length > max ? [`    \u2026 +${ps.length - max} patterns`] : []);
function formatAnalysis(name, a, ms) {
  const dec = /* @__PURE__ */ new Map();
  for (const p of a.decoding) dec.set(p.differ.join("+"), (dec.get(p.differ.join("+")) || 0) + 1);
  return [
    `## ${name}: ${a.configs} configurations \u2192 ${a.classes} classes (screen only: ${a.screenClasses})${ms != null ? ` in ${ms} ms` : ""}`,
    ...a.nondeterministic ? [`  \u26A0 nondeterminism: ${a.nondeterministic}`] : [],
    `  merges: ${a.merges.length ? a.merges.map((m) => `${m.region} ${m.states[0]}~${m.states[1]} (${m.pairs})`).join("; ") : "none"}`,
    `  irrelevant regions: ${a.irrelevantRegions.join(", ") || "none"}`,
    // merge = two states equivalent in every context; pair in the same class = equivalent only in that context
    `  pairs in the same class (the person can't tell them apart, but the business can): ${a.suspicious.length ? "" : "none"}`,
    ...pairLines(a.suspicious),
    `  same screen, different truth: ${dec.size ? [...dec].map(([k, n]) => `${k} (${n})`).join("; ") : "none"}`,
    ...pairLines(a.decoding)
  ];
}

// src/scaffoldFormal.ts
var ticks = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
var cells = (line) => line.split("|").slice(1, -1).map((c) => c.trim());
function section(doc, title2) {
  const m = new RegExp(`^## (?:${title2.source})[^\\n]*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(doc);
  return (m?.[1] ?? "").split("\n").filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).slice(1).map(cells);
}
function eventName(trigger) {
  const t = ticks(trigger).find((x) => /^[\w.>-]+$/.test(x));
  if (t) return t.replace(/^>/, "");
  const words = trigger.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !["a", "an", "the"].includes(w));
  return words.slice(0, 3).join(".") || "event";
}
function parseMachine(doc) {
  const stateRows = section(doc, /States|Estados/);
  const states2 = stateRows.map((r) => ticks(r[0])[0] ?? r[0]).filter(Boolean);
  const screens = Object.fromEntries(stateRows.map((r) => [ticks(r[0])[0] ?? r[0], (r[r.length - 1] || "").replace(/^"|"$/g, "")]));
  const rows = section(doc, /Transitions|Transições/).filter((r) => /^[A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*$/.test(r[0]) && !/\((?:removed|removida)/.test(r.join("|"))).map((r) => {
    const [fromCell = "", toCell = ""] = (r[1] || "").split("\u2192");
    const from = /\(any\)|\(qualquer\)/i.test(fromCell) ? ["*"] : ticks(fromCell);
    const to = ticks(toCell)[0] ?? (/same|mesmo/i.test(toCell) ? "(same)" : "");
    return { id: r[0], from, to, event: eventName(r[2] || ""), channel: (r[3] || "").trim(), condition: r[4] || "\u2014" };
  });
  return { states: states2, screens, rows };
}
function generate(doc, nn, slug, opts) {
  const { states: states2, screens, rows } = parseMachine(doc);
  const region = slug.replace(/-/g, "_");
  const events = [...new Set(rows.map((r) => r.event))];
  const lines = rows.map((r) => {
    const ids = `['${nn}#${r.id}']`;
    const head = `// ${nn}#${r.id}: ${r.channel === "A" ? "ASYNCHRONOUS \u2014 emit it with A('" + r.event + "') from the transition that requests it, and drop it from externalEvents. " : ""}condition: ${r.condition}`;
    if (!r.from.length || !r.to || r.to === "(same)")
      return `${head}
// TODO ${nn}#${r.id}: no state change in this region \u2014 model it in another (ghost) region, or list it in ignoredIds
`;
    const from = r.from.length === 1 ? `'${r.from[0]}'` : `[${r.from.map((f) => `'${f}'`).join(", ")}]`;
    return `${head}
t(${ids}, '${region}', ${from}, '${r.to}', '${r.event}');
`;
  });
  const model = `/** Formal model of machine ${nn} (${slug}) \u2014 generated by \`fsmbench scaffold-formal\`; complete the TODOs. */
import { A, and, is, region, transitions, type Model } from '<SKILL>/scripts/lib/index.mjs';

const { list, t } = transitions();
${lines.join("\n")}
/** What the person sees in each state (machine column "What the person sees"). */
const SCREEN: Record<string, string> = ${JSON.stringify(screens, null, 2)};

export const model: Model<{ screen: string }> = {
  regions: [region('${region}', '${nn}', ${JSON.stringify(states2)}, '${states2[0] ?? ""}')],
  transitions: list,
  externalEvents: ${JSON.stringify(events)}, // TODO: keep only events that come from outside (person, external system, time)
  initial: () => ({ ${region}: '${states2[0] ?? ""}' }),
  observe: c => ({ screen: SCREEN[c.${region}] }),
  invariants: [] // TODO: one per "must never happen" of the flow
};
`;
  const conformance = `// node conformance.ts \u2014 generated by \`fsmbench scaffold-formal\`; complete the driver and the TODOs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { conform, explore, formatDivergence, missingModelIds, ProcessDriver, randomScripts, scriptCoverage, unmodeledMachineIds } from '<SKILL>/scripts/lib/index.mjs';
import { model } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const machine = [{ nn: '${nn}', text: readFileSync(join(DIR, '<MACHINE>'), 'utf8') }];
const ids = [...missingModelIds(model, machine), ...unmodeledMachineIds(model, machine)];
console.log(\`model \xD7 machine IDs: \${ids.join(', ') || 'match'}\`);

const r = explore(model, { name: '${slug}', description: '', alphabet: model.externalEvents, maxExternal: 4 }, {
  maxDepth: 10, maxQueue: 3, maxStates: 100_000, historyEvents: new Set(), faults: { name: 'all', canDuplicate: () => true, canDrop: () => true }
});
console.log(\`model checking: \${r.states} states, violations: \${r.violations.map(v => v.invariant).join(', ') || 'none'}, model errors: \${r.modelErrors.length}\`);

const scripts = randomScripts(model, model.externalEvents, { runs: 300, depth: 8, seed: 1 }); // TODO: duplicate, lose, unsolicited
const cov = scriptCoverage(model, scripts);
console.log(\`coverage: \${cov.fired}/\${cov.total} transitions\${cov.uncovered.length ? '; never fired: ' + cov.uncovered.join('; ') : ''}\`);
${opts.py ? `// 4 drivers in parallel: only if each driver process has its own state (memory, own file/schema); otherwise length: 1
const drivers = Array.from({ length: 4 }, () => new ProcessDriver('python3', ['driver_${region}.py'], { cwd: DIR, env: { PYTHONPATH: '<SKILL>/scripts/python' } }));
try {
  const d = await conform(model, drivers, scripts, c => model.observe(c), ['screen']);
  console.log(d ? formatDivergence(d) : \`conformance: code = model in \${scripts.length} scripts\`);
  if (ids.length || r.violations.length || r.modelErrors.length || d) process.exitCode = 1;
} finally {
  await Promise.all(drivers.map(d => d.close()));
}` : `// TODO: an in-process driver ({ reset, apply, observe, close }) calling the TS code, then:
// const d = await conform(model, [driver1, driver2], scripts, c => model.observe(c), ['screen']);
if (ids.length || r.violations.length || r.modelErrors.length) process.exitCode = 1;`}
`;
  const out = { "model.ts": model, "conformance.ts": conformance };
  if (opts.py) out[`driver_${region}.py`] = `"""Conformance driver for machine ${nn} (${slug}) \u2014 generated; call the real code in each handler."""
from machines_driver import Driver

d = Driver()


@d.on_reset
def reset() -> None:
    raise NotImplementedError("create a fresh instance of the code under test")

${events.map((e) => `
@d.on("${e}")
def ${e.replace(/[^a-zA-Z0-9]+/g, "_")}() -> None:
    raise NotImplementedError("${e}")
`).join("\n")}
@d.on_prefix(">")
def delivery(event: str) -> None:
    raise NotImplementedError(f"asynchronous delivery {event}")


@d.on_observe
def observe() -> dict[str, str]:
    raise NotImplementedError('return {"screen": <the text the person sees>}')


if __name__ == "__main__":
    d.serve()
`;
  return out;
}

// src/cli.ts
var VERSION = true ? "0.1.0" : "dev";
var HERE = dirname(fileURLToPath(import.meta.url));
var ROOT = join5(HERE, "..");
var cfg = loadConfig();
var [cmd = "help", ...args] = process.argv.slice(2);
function check() {
  let ok = true;
  const { machines, machineDocs, flows, refs, pathRefs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  console.log(`[states] ${machineDocs.length} machines`);
  for (const { name, text } of machineDocs) {
    const r = missingStates(text, readText);
    if (r.missing.length || r.unresolved.length) ok = false;
    for (const m of r.missing) console.log(`  \u2717 ${name}: missing from the States table: ${m}`);
    for (const u of r.unresolved) console.log(`  \u2717 ${name}: type not found in code: ${u}`);
    if (r.extra.length) console.log(`  \u26A0 ${name}: states in the machine that no listed type declares (derived or not coded yet?): ${r.extra.join(", ")}`);
  }
  const { dangling, uncovered } = trace(machines, refs, pathRefs);
  console.log(`[flows\xD7machines] ${flows.length} flows; broken references: ${dangling.length}; transitions without a journey: ${uncovered.length}`);
  for (const d of dangling) console.log(`  \u2717 ${d}`);
  for (const u of uncovered) console.log(`  \u2717 ${u} (no **Path** line and not marked internal)`);
  if (dangling.length || uncovered.length) ok = false;
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map((name) => ({ name, text: readFileSync5(name, "utf8") }));
  const { total, problems } = checkRefs(docs, { files: repoFiles(), readFile: readText });
  console.log(`[citations] ${total} file#symbol citations; broken: ${problems.length}`);
  for (const p of problems) console.log(`  \u2717 ${p.doc}:${p.line} ${p.ref} \u2192 ${p.problem}`);
  if (problems.length) ok = false;
  const okf = checkOkf(cfg.docs, [...machineDocs, ...flows]);
  if (okf) {
    console.log(`[okf] ${machineDocs.length + flows.length} machines and flows; problems: ${okf.length}`);
    for (const p of okf) console.log(`  \u2717 ${p}`);
    if (okf.length) ok = false;
  }
  return ok;
}
function index() {
  const { written, collisions } = writeIndexes(cfg.docs);
  for (const c of collisions) console.log(`\u26A0 ${c}: index.md is a reserved name \u2014 rename this file (e.g. GUIDE.md); no index written in its folder`);
  for (const w of written) console.log(`written: ${w}`);
  if (!written.length) console.log(`index: up to date (${cfg.docs})`);
}
function machineRows(machineDocs, ref) {
  const [nn, id] = ref.split("#");
  const doc = machineDocs.find((d) => new RegExp(`(^|/)${nn}-[^/]*\\.md$`).test(d.name));
  return doc && id ? rowsOf(doc.text, id) : [];
}
function showRows(refs) {
  const { machineDocs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  for (const ref of refs) {
    const rows = machineRows(machineDocs, ref);
    console.log(`
${ref}`);
    if (!rows.length) {
      console.log("  not found");
      process.exitCode = 1;
    }
    for (const row of rows) console.log(row);
  }
}
function showNodes(ids) {
  const { flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  for (const id of ids) {
    const hit = flows.map((f) => ({ name: f.name, node: nodeOf(f.text, id) })).find((h) => h.node);
    if (!hit?.node) {
      console.log(`
${id}
  not found`);
      process.exitCode = 1;
      continue;
    }
    console.log(`
(${hit.name})
${hit.node.text}`);
    if (hit.node.children.length) console.log(`
Sub-nodes: ${hit.node.children.join(", ")}`);
  }
}
function showNeighbors(refs, depth) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map((name) => ({ name, text: readFileSync5(name, "utf8") }));
  const summary = (ref) => compactRow(machineRows(machineDocs, ref)[0] || "");
  for (const ref of refs) {
    const r = neighbors(ref, machineDocs, flows, docs, { depth });
    console.log(`
${ref}  ${summary(ref)}`);
    if (!r.found) {
      console.log("  not found");
      process.exitCode = 1;
      continue;
    }
    for (const n of r.transitions) console.log(`  ${"\xB7".repeat(n.hop)} ${n.ref}  ${summary(n.ref)}  \u2190 ${n.via}`);
    for (const [t, nodes] of r.flows) console.log(`  flows ${t}: ${nodes.join(", ")}`);
    if (r.mentions.length) console.log(`  also mentioned in: ${r.mentions.join(", ")}`);
    if (r.sameCode.length) console.log(`  same code cited in: ${r.sameCode.join(", ")}`);
    if (r.hubs.length) console.log(`  not walked (cited by too many transitions): ${r.hubs.join(", ")}`);
  }
  console.log("\nRead the rows that matter: `fsmbench row NN#id`. Walk further: `--depth 2`.");
}
function showDiagram(ref) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const [nn, id] = (ref || "").split("#");
  const doc = machineDocs.find((d) => new RegExp(`(^|/)${nn}-[^/]*\\.md$`).test(d.name));
  const docs = id ? markdownFiles(cfg.docs, cfg.skipDocs).map((name) => ({ name, text: readFileSync5(name, "utf8") })) : [];
  const drawing = !nn || !doc ? null : id ? neighborDiagram(ref, machineDocs, flows, docs) : stateDiagram(doc);
  if (!drawing) {
    console.log("usage: fsmbench diagram NN | NN#id   (NN = the two digits of docs/states/NN-name.md; NN#id = one of its transitions)");
    process.exitCode = 1;
    return;
  }
  console.log("```mermaid\n" + drawing + "\n```");
}
function showImpact(base) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map((name) => ({ name, text: readFileSync5(name, "utf8") }));
  const r = impact(changedFiles(base), machineDocs, flows, docs, repoFiles());
  for (const [file, ids] of r.transitions) {
    console.log(`${file}
  machines: ${ids.length} transitions`);
    for (const id of ids.slice(0, 25)) console.log(`    ${id}  ${compactRow(machineRows(machineDocs, id)[0] || "")}`);
    if (ids.length > 25) console.log(`    (+${ids.length - 25}: ${ids.slice(25).join(", ")})`);
    const fl = [...new Set(ids.flatMap((id) => r.flowsByTransition.get(id) || []))];
    if (fl.length) console.log(`  flows: ${fl.slice(0, 12).join(", ")}${fl.length > 12 ? ` (+${fl.length - 12})` : ""}`);
  }
  if (r.staleRefs.length || r.staleTests.length) {
    console.log("\u26A0 Citations this change left stale:");
    for (const p of r.staleRefs) console.log(`  ${p.doc}:${p.line} ${p.ref} \u2192 ${p.problem}`);
    for (const t of r.staleTests) console.log(`  ${t}`);
    process.exitCode = 1;
  }
  if (r.transitions.size) console.log("Read only what matters, not the whole file: `fsmbench row 01#3 02#1` (machine rows) or `fsmbench node LOAD.DAILY` (flow node).");
  console.log("Changed the mechanics? Update the machine. Changed what the person sees or the rule? Rewrite the flow. Created or changed a machine? `fsmbench reduce` before coding.");
}
async function reduce(names) {
  if (!cfg.reduceModule) {
    console.log("Set `reduceModule` in machines.config.json (a module exporting `domains`).");
    process.exitCode = 1;
    return;
  }
  const mod = await import(pathToFileURL(resolve(cfg.reduceModule)).href);
  const domains = mod.domains;
  for (const name of names.length ? names : Object.keys(domains)) {
    const d = domains[name];
    if (!d) {
      console.log(`unknown domain: ${name}`);
      process.exitCode = 1;
      continue;
    }
    for (const [slice, s] of Object.entries(d.slices)) {
      const t0 = Date.now();
      const { a } = reduceSlice(d.model, s, d.options, d.maxStates);
      console.log(formatAnalysis(`${name} / ${slice}`, a, Date.now() - t0).join("\n"));
    }
  }
}
function init(data) {
  const tpl = join5(ROOT, "templates", "docs");
  const fresh = !existsSync5(cfg.machines) && !existsSync5(cfg.flows);
  const legacyGuide = existsSync5(cfg.flows) && readdirSync4(cfg.flows).includes("INDEX.md");
  for (const [from, to] of [["states", cfg.machines], ["flows", cfg.flows]]) {
    const had = existsSync5(to);
    mkdirSync(to, { recursive: true });
    cpSync(join5(tpl, from), to, { recursive: true, force: false, errorOnExist: false, filter: (s) => !(legacyGuide && basename(s) === "GUIDE.md") });
    console.log(had ? `completed (nothing overwritten): ${to}` : `created: ${to}`);
  }
  if (data) {
    const to = join5(cfg.machines, "data-templates");
    mkdirSync(to, { recursive: true });
    cpSync(join5(ROOT, "templates", "data"), to, { recursive: true, force: false, errorOnExist: false });
    console.log(`data templates: ${to} (copy each one you need to ${cfg.machines}/NN-name.md)`);
  }
  if (legacyGuide) console.log(`${join5(cfg.flows, "INDEX.md")} is the flows guide under its old name: rename it to GUIDE.md (index.md is now the generated listing)`);
  if (fresh || okfOptedIn(cfg.docs)) index();
  else console.log("existing docs left as they are; to adopt OKF (frontmatter + generated index.md) see the skill's references/okf.md");
}
function scaffold(ref, name) {
  const [file, type] = (ref || "").split("#");
  if (!file || !type) {
    console.log("usage: fsmbench scaffold path/file.(ts|py)#Type [element-name]");
    process.exitCode = 1;
    return;
  }
  const src = readText(file);
  const values = src == null ? null : declaredStates(src, file, type);
  if (!values) {
    console.log(`type not found: ${ref}`);
    process.exitCode = 1;
    return;
  }
  mkdirSync(cfg.machines, { recursive: true });
  const used = readdirSync4(cfg.machines).map((f) => /^(\d\d)-/.exec(f)?.[1]).filter(Boolean).map(Number);
  const nn = String((used.length ? Math.max(...used) : 0) + 1).padStart(2, "0");
  const slug = (name || type).replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const path = join5(cfg.machines, `${nn}-${slug}.md`);
  const rows = values.map((v) => `| \`${v}\` | Fixed? Transient? | (condition on the variables) | (deadline or end event, if transient) | (what the person sees) |`).join("\n");
  writeFileSync2(path, `---
type: State Machine
title: ${JSON.stringify(name || type)}
description: (one sentence \u2014 what this element is and where its state lives)
x-fsmbench-code-states: [${ref}]
---

# ${nn} \u2014 ${name || type}

**Lives in:** (table, document, memory, queue) \xB7 **Source of truth:** (who decides when they disagree)
**Interacts with:** (other elements; mark the asynchronous channels)

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
${rows}

## Transitions

| # | From \u2192 To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|

## Completeness checks

- States with no exit \xB7 transient states with no deadline \xB7 transitions with no test \xB7 impossible combinations the code accepts

## Defects found

| Kind | Description | Source | Finding |
|---|---|---|---|
`);
  console.log(`created: ${path} (${values.length} states from ${ref}). Next: transitions, channels, outputs \u2014 see the skill's references/1-machines.md.`);
  if (okfOptedIn(cfg.docs)) index();
}
function scaffoldFormal(machineDoc, py) {
  const m = machineDoc && /^(\d\d)-(.+)\.md$/.exec(basename(machineDoc));
  if (!m || !existsSync5(machineDoc)) {
    console.log("usage: fsmbench scaffold-formal docs/states/NN-name.md [--py]");
    process.exitCode = 1;
    return;
  }
  const [, nn, slug] = m;
  const out = join5("formal", slug);
  mkdirSync(out, { recursive: true });
  const skill = existsSync5(join5(ROOT, "SKILL.md")) ? ROOT : join5(ROOT, "skill", "state-machines");
  const files = generate(readFileSync5(machineDoc, "utf8"), nn, slug, { py });
  for (const [name, text] of Object.entries(files)) {
    const path = join5(out, name);
    if (existsSync5(path)) {
      console.log(`kept (exists): ${path}`);
      continue;
    }
    writeFileSync2(path, text.replaceAll("<SKILL>", relative(resolve(out), skill) || ".").replaceAll("<MACHINE>", relative(resolve(out), resolve(machineDoc))));
    console.log(`created: ${path}`);
  }
  console.log("Next: guards, A emissions, ghost regions and invariants (TODOs in model.ts); then the driver. See references/3-formal-model.md.");
}
var RULES_FILES = { claude: "CLAUDE.md", agents: "AGENTS.md", gemini: "GEMINI.md" };
async function installSkill(project, forAgents) {
  const skill = existsSync5(join5(ROOT, "SKILL.md")) ? ROOT : join5(ROOT, "skill", "state-machines");
  if (!existsSync5(join5(skill, "SKILL.md"))) {
    console.log("skill not found: run `npm run build:skill` in the kit");
    process.exitCode = 1;
    return;
  }
  const targets = [join5(homedir(), ".claude", "skills", "state-machines"), ...project ? [join5(".agents", "skills", "state-machines")] : []];
  for (const t of targets) {
    mkdirSync(dirname(t), { recursive: true });
    cpSync(skill, t, { recursive: true, filter: (s) => !s.includes("__pycache__") });
    console.log(`skill installed: ${t}`);
  }
  const rules = readFileSync5(join5(skill, "templates", "AGENT-RULES.md"), "utf8");
  const marker = rules.split("\n")[0];
  let chosen = forAgents;
  if (chosen === void 0 && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    chosen = await rl.question(`
Add the agent rules to this project (${process.cwd()})?
  ${Object.entries(RULES_FILES).map(([k, f]) => `${k} \u2192 ${f}`).join("   ")}
Which (comma-separated, Enter for none): `);
    rl.close();
  }
  for (const key of (chosen ?? "").split(",").map((k) => k.trim().toLowerCase()).filter((k) => k && k !== "none")) {
    const file = RULES_FILES[key];
    if (!file) {
      console.log(`unknown agent: ${key} (use ${Object.keys(RULES_FILES).join(", ")} or none)`);
      process.exitCode = 1;
      continue;
    }
    const current = existsSync5(file) ? readFileSync5(file, "utf8") : "";
    if (current.includes(marker)) {
      console.log(`rules already in ${file}`);
      continue;
    }
    writeFileSync2(file, current + (current && !current.endsWith("\n") ? "\n" : "") + (current ? "\n" : "") + rules);
    console.log(`rules added: ${file}`);
  }
  if (!chosen) console.log(`rules not added: run again with --for ${Object.keys(RULES_FILES).join(", ")}`);
  console.log(`
Next: open your agent in the project (new session) and paste:
  Adopt the state-machines method in this project.`);
}
if (cmd === "check") {
  if (!check()) process.exitCode = 1;
} else if (cmd === "index") index();
else if (cmd === "impact") showImpact(args[0] || "HEAD~1");
else if (cmd === "row") showRows(args);
else if (cmd === "node") showNodes(args);
else if (cmd === "neighbors") {
  const d = args.indexOf("--depth");
  showNeighbors(d < 0 ? args : args.filter((_, i) => i !== d && i !== d + 1), d < 0 ? 1 : Number(args[d + 1]) || 1);
} else if (cmd === "diagram") showDiagram(args[0]);
else if (cmd === "reduce") await reduce(args);
else if (cmd === "init") init(args.includes("--data"));
else if (cmd === "scaffold") scaffold(args[0], args[1]);
else if (cmd === "scaffold-formal") scaffoldFormal(args.find((a) => !a.startsWith("--")), args.includes("--py"));
else if (cmd === "install-skill") await installSkill(args.includes("--project"), args.includes("--for") ? args[args.indexOf("--for") + 1] ?? "" : void 0);
else if (cmd === "version" || cmd === "--version") console.log(VERSION);
else {
  const asked = cmd === "help" || cmd === "--help";
  if (!asked) console.log(`unknown command: ${cmd}`);
  console.log("usage: fsmbench check | index | impact [base] | row NN#id... | node ID... | neighbors NN#id|file#symbol... [--depth N] | diagram NN|NN#id | reduce [domain...] | init [--data] | scaffold file#Type [name] | scaffold-formal docs/states/NN-name.md [--py] | install-skill [--project] [--for claude,agents,gemini|none] | version");
  if (!asked) process.exitCode = 1;
}
