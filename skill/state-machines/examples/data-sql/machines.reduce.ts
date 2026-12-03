import { model } from './model.ts';

export const domains = {
  day: { model, slices: { 'two-orders': { events: ['clock.tick', 'scheduler.runs', 'source.delivers.0', 'source.delivers.4'] } },
    options: { business: ['age', 'status', 'landed_0', 'landed_4', 'pub_0', 'pub_4'], screen: ['revenue', 'status'], truth: ['truth'] } }
};
