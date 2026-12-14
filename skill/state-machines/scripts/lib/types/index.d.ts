/**
 * Public API of the kit (what a project's models, reductions and conformance tests import).
 * In the skill, this module becomes `scripts/lib/index.mjs` (types in `index.d.mts`), with no dependencies.
 */
export * from './formal/types';
export * from './formal/build';
export { explore, formatTrace, type Scenario, type Faults, type Limits, type ExploreOptions, type ExploreResult, type Violation, type TraceStep } from './formal/explore';
export { analyze, bisimulation, buildLTS, distinguish, type Analysis, type LTS, type ModelLTS, type Pair } from './formal/bisim';
export { reduceSlice, formatAnalysis, fifo, type ReduceSlice, type ReduceOptions } from './formal/reduce';
export { conform, formatDivergence, ProcessDriver, randomScripts, rng, scriptCoverage, uniqueScripts, type Driver, type Divergence, type ScriptOptions, type ConformOptions } from './conformance/driver';
export { declaredStates, missingStates } from './checks/states';
export { checkRefs, hasSymbol } from './checks/symbols';
export { machineTransitions, flowRefs, trace, loadMachinesAndFlows } from './checks/trace';
export { impact, changedFiles } from './checks/impact';
export { replay, replayHtml, type Replay, type ReplayStep } from './conformance/replay';
export { neighborDiagram, parseTransitions, stateDiagram } from './checks/diagram';
export { neighbors, type Neighbor, type NeighborReport } from './checks/neighbors';
export { loadConfig, type KitConfig } from './config';
export { parseFrontmatter, frontmatterList, buildIndexes, writeIndexes, okfOptedIn, checkOkf, type Frontmatter } from './okf';
