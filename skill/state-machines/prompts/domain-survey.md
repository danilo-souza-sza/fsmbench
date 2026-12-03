# Brief: survey of a domain (phase 0, one agent per domain)

Repository: <path>. READ-ONLY: do not edit files or commit. Follow the **code**, not the documentation.

Goal: inventory the **elements with state** of the domain <name> (<starting points: folders, files, routes>).

For each element, deliver one row: | element | where it lives (table/collection/memory/queue) | state variables with `file#symbol` | state type in the code (`file#Type`, `Enum`, `Literal`) | states found | who it talks to and the channel (S synchronous / A asynchronous: webhook, queue, job, another process, late data) |.
Then: list of the A channels with one risk sentence each (what happens if it arrives out of order, twice or never), and your recommendation to formalize or not (criterion: asynchronous external system = yes).

Cite `file#symbol` in every claim; what you did not check, mark "not verified". Be skeptical.
