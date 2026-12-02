/**
 * API pública do kit (o que modelos, reduções e testes de conformidade de um projeto importam).
 * Na skill, este módulo vira `scripts/lib/index.mjs` (com tipos em `index.d.ts`), sem dependências.
 */
export * from './formal/types';
export * from './formal/build';
export { explore, formatTrace, type Scenario, type Faults, type Limits, type ExploreOptions, type ExploreResult, type Violation, type TraceStep } from './formal/explore';
export { analyze, bisimulation, buildLTS, distinguish, type Analysis, type LTS, type ModelLTS, type Pair } from './formal/bisim';
export { reduceSlice, formatAnalysis, fifo, type ReduceSlice, type ReduceOptions } from './formal/reduce';
export { conform, formatDivergence, ProcessDriver, randomScripts, rng, type Driver, type Divergence, type ScriptOptions } from './conformance/driver';
export { declaredStates, missingStates } from './checks/states';
export { checkRefs, hasSymbol } from './checks/symbols';
export { machineTransitions, flowRefs, trace, loadMachinesAndFlows } from './checks/trace';
export { impact, changedFiles } from './checks/impact';
export { loadConfig, type KitConfig } from './config';
