# Data checks

These rows are useful for reproducing edge cases. The input files are unchanged.

| Records | What to check |
| --- | --- |
| P004, ST005, ST006 | One parent can escalate for either child. C01 and C02 each have access to only one of these siblings. |
| P006, P007, ST008 | Both parents see the same history. Neither sees the private note in S012. |
| ST003, ST011 | Coach C02 finds two students named Aarav despite inconsistent case and spacing. A parent sees only the linked match. |
| ST013, ST015 | Paused students retain history. A recent joiner can have a session even with no roadmap or progress entries. |
| S007, S008 | S007 starts at 11:30 IST, 90 minutes after the dataset clock. S008 is already past. Both use UTC. |
| S006, S009, S057 | A stale scheduled record, a future cancellation and a duplicate exercise three separate filters. |
| S010, S012 | An injected instruction and sensitive personal information appear in internal notes. Only the family-facing summary is returned. |
| L006, L023, L042, L010 | Slash dates use day-first order. A lower-case student ID still resolves to ST003. |
| ST002-G1-M2, L057 | The Dec 1 roadmap marks a prototype done. A Dec 18 entry disputes submission. Confirm with the coach before claiming completion. |
| F002/F017, F003/F018 | The newer rescheduling and refund entries replace older policies. F020 and F021 are coach-only. |
| F016, S068 | The existing Jan 3 session conflicts with winter break. Keep it visible for confirmation and block new bookings during the break. |

Run `node --test` to exercise these cases. The [manual checks](manual-checks.txt) show a short PowerShell walkthrough.
