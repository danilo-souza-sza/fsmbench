# Time and lateness

## The age of the day is a region

Model one partition (day D) and its **age** as a region (`0`, `1`, … up to one past the lateness bound) advanced by an
external event `clock.tick`. Guards on the age decide provisional vs final. Saturate the age: once nothing depends on
it any more, stop counting (the reduction will tell you: `age 2~3` merged).

```ts
t(['01#6'], 'age', '0', '1', 'clock.tick');
t(['01#6'], 'age', '1', '2', 'clock.tick');
t(['01#3'], 'status', ['no data', 'provisional'], 'provisional', 'scheduler.runs', is('age', '0', '1'));
t(['01#5'], 'status', ['no data', 'provisional', 'final'], 'final', 'scheduler.runs', is('age', '2'));
```

One day is usually enough. Model two days only when days interact (a run that rebuilds a window of days, a backfill
range); then keep the window small.

## The source's contract is a guard

"The source delivers at most N days late" is not something the explorer can bound by itself. Write it as a guard on
the delivery events, and in conformance draw those events only when the model accepts them:

```ts
t(['01#1'], `landed_${i}`, 'NO', 'YES', `source.delivers.${i}`, is('age', '0', '1'));   // within the contract
t(['01#2'], `landed_${i}`, 'YES', 'YES', `source.delivers.${i}`, is('age', '0', '1'));  // repeated delivery
randomScripts(model, model.externalEvents, { ..., onlyWhenEnabled: deliveries });
```

A delivery **beyond** the contract is a machine transition marked "outside the model" (`ignoredIds`) plus a finding:
what should happen then (ignore, quarantine, reopen the day) is a business decision — ask.

To test what breaks when the source breaks its contract, build a second model variant without the guard and run the
explorer on it: the invariants it breaks are exactly what the contract protects.

## Schedules, missed runs, catch-up

The scheduler is an external system. Model what your settings make it do, reading the settings from the project's
files so the model changes when they change (`examples/data-dbt-airflow/model.ts` reads `catchup` from the DAG and
`lateness_days` from `dbt_project.yml`):

- a run fires on `clock.tick` when the scheduler is up;
- `scheduler.fails` / `scheduler.recovers` are external events;
- with catch-up, the missed run runs on recovery; without it, it never does.

Invariant to always write: "a day past the lookback window, with the scheduler up, is final". It is a safety property
at a chosen point in time (the age past the window), which the explorer can check.

## Quiescent invariants and deadlines

`checkAt: 'quiescent'` means "with nothing in flight". With a deadline modeled as an event, "nothing in flight" can
still be "before the deadline fired": write the invariant as "past the deadline, …" (an age guard), not "never".
