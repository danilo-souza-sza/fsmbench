# Metric is the screen

In an application the screen is a label ("paid", "cancelled"). In analytics the reader sees **a number and a status**
("1,234.56 — provisional"). If you put the number in `truth`, the reduction reports "same screen, different truth" for
every value the number can take: noise.

## The pattern

```ts
observe: c => ({
  revenue: c.status === 'no data' ? '—' : show(published(c)),   // screen: the number shown
  status: c.status,                                              // screen: its label
  truth: c.status === 'final' ? show(rightAnswer(c)) : 'not final' // truth: only where the screen claims it
})
// reduce options: { screen: ['revenue', 'status'], truth: ['truth'] }
// invariant: status final ⇒ published == right answer
```

- **The right answer** comes from the model, never from the code under test: ghost regions for what landed, and the
  expected bucket of each row from the boundary-data generator.
- **Truth only where the screen claims it:** a provisional number may differ from the final one — that is what
  "provisional" means. Comparing it would flag every provisional state.
- "Same screen, different truth" now means a real defect: the screen says final (or fresh) and the number is not the
  right one.

## Boundary data (`machines_driver.data`)

Random data rarely hits the edges where data bugs live. Generate the edges and let the model take the expected answer
from the generator:

```python
from machines_driver.data import edge_events, edge_amounts
edge_events(date(2026, 12, 3), "America/Sao_Paulo")  # first/last second, UTC midnight, DST change: (utc, local_day, label)
edge_amounts()                                       # (cents, "units") pairs: 0, 1, 99, 100, 10000, 12345
```

Write them to a fixture (`edges.json`) the TypeScript model reads, and make the driver assert the fixture is current.
Each edge event becomes a delivery event in the model (`source.delivers.i`). See `examples/data-sql/`.

Use a business timezone with daylight saving when your product has one; `zone()` fails loudly if the machine has no
timezone database (a silent UTC fallback hides exactly this class of bug).
