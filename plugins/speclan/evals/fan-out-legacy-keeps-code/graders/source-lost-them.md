---
type: regex
pattern: 'A reminder is sent the day before|A later cancellation is refused'
flags: m
match: not_contains
target: { source: file, path: "speclan/features/F-0400-bookings/F-0400-bookings.md" }
---
