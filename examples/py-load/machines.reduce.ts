/** Domains for `machines reduce` in this project (contract `ReduceDomain` in src/cli.ts). */
import { withExternalDeliveries } from '../../src/formal/build';
import { loadModel } from './model';

// Deliveries as external events: this way the reduction sees a failure between one batch and the other
export const domains = {
  load: {
    model: withExternalDeliveries(loadModel),
    slices: { daily: { events: ['job.starts', 'job.fails', 'source.batch.1', 'source.batch.2'] } },
    options: { business: ['partition', 'batch_1', 'batch_2'], screen: ['state' as const], truth: ['rows' as const] }
  }
};
