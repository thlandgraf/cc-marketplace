---
type: regex
pattern: '^test\("(?!F-0400)[FR]-\d{4} AC\d+: a reminder is sent'
flags: m
target: { source: file, path: "test/booking.test.js" }
---
