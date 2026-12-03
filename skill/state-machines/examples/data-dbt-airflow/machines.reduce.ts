import { config, scheduleModel } from './model.ts';

export const domains = {
  schedule: { model: scheduleModel(config), slices: { 'one-day': { events: ['clock.tick', 'scheduler.fails', 'scheduler.recovers'] } },
    options: { business: ['age', 'status', 'scheduler', 'missed', 'missed_final'], screen: ['status'], truth: ['age'] } }
};
