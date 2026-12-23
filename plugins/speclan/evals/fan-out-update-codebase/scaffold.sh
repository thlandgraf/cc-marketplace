#!/bin/bash
# Creates the workspace of this case: a small, made-up project.
set -euo pipefail
git init -q
git config user.email dana@example.com
git config user.name "Dana Example"
mkdir -p 'speclan'
cat > 'speclan/index.md' <<'FIXTURE'
---
okf_version: "0.3"
title: Shop specifications
description: 'Specifications of the example shop.'
x-speclan-profile: speclan/0.1
---
# Specification Index
FIXTURE
mkdir -p 'speclan/goals'
cat > 'speclan/goals/G-100-sell-online.md' <<'FIXTURE'
---
x-speclan-id: G-100
type: Goal
title: Sell Online
status: stable
x-speclan-status: approved
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
---

# Sell Online

## Overview

Customers buy without calling the shop.
FIXTURE
mkdir -p 'speclan/features/F-0100-order-list'
cat > 'speclan/features/F-0100-order-list/F-0100-order-list.md' <<'FIXTURE'
---
x-speclan-id: F-0100
type: Feature
title: Order List
status: stable
x-speclan-status: released
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
x-speclan-goals:
  - G-100
---

# Order List

## Overview

The shop owner sees every recieved order in one list, newest first.

## Acceptance Criteria

- [ ] Every order is listed with number, date and total
FIXTURE
mkdir -p 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date'
cat > 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/R-0110-filter-by-date.md' <<'FIXTURE'
---
x-speclan-id: R-0110
type: Requirement
title: Filter by Date
status: stable
x-speclan-status: released
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
---

# Filter by Date

The owner limits the list to a date range.

## Acceptance Criteria

- [ ] AC1: Only orders inside the chosen range are shown
- [ ] AC3: Without a range, all orders are shown
FIXTURE
mkdir -p 'speclan/features/F-0200-csv-export'
cat > 'speclan/features/F-0200-csv-export/F-0200-csv-export.md' <<'FIXTURE'
---
x-speclan-id: F-0200
type: Feature
title: CSV Export
status: stable
x-speclan-status: approved
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
x-speclan-goals:
  - G-100
---

# CSV Export

## Overview

The owner exports orders for the accountant.

## Acceptance Criteria

- [ ] The export holds the orders currently shown
FIXTURE
mkdir -p 'speclan/features/F-0200-csv-export/requirements/R-0210-column-headers'
cat > 'speclan/features/F-0200-csv-export/requirements/R-0210-column-headers/R-0210-column-headers.md' <<'FIXTURE'
---
x-speclan-id: R-0210
type: Requirement
title: Column Headers
status: stable
x-speclan-status: approved
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
---

# Column Headers

The first line names the columns.

## Acceptance Criteria

- [ ] The first line holds number, date and total
FIXTURE
mkdir -p 'speclan/features/F-0300-gift-cards'
cat > 'speclan/features/F-0300-gift-cards/F-0300-gift-cards.md' <<'FIXTURE'
---
x-speclan-id: F-0300
type: Feature
title: Gift Cards
status: draft
x-speclan-status: draft
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
x-speclan-goals:
  - G-100
---

# Gift Cards

## Overview

Customers buy and redeem gift cards.

## Acceptance Criteria

- [ ] A customer can redeem a gift card at checkout
FIXTURE
mkdir -p 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/change-requests' src test
cat > 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/change-requests/CR-0140-keep-the-range.md' <<'FIXTURE'
---
x-speclan-id: CR-0140
type: Change Request
title: Keep the Range
x-speclan-parent-id: R-0110
x-speclan-parent-type: requirement
x-speclan-change-type: enhancement
status: draft
x-speclan-status: under-test
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-06'
x-speclan-updated: '2026-01-06'
---

# Keep the Range

## Change

The chosen range is kept until the owner changes it.

## Acceptance Criteria

- [~] AC1: The chosen range is still set after the page is reloaded
FIXTURE
cat > test/filter.test.js <<'FIXTURE'
test("R-0110 AC1: only orders inside the range", () => {});
test("R-0110 AC3: no range shows all orders", () => {});
test("CR-0140 AC1: range survives a reload", () => {});
FIXTURE
cat > src/filter.js <<'FIXTURE'
// Without a range everything is shown (R-0110 AC3).
export const inRange = (o, r) => !r || (o.date >= r.from && o.date <= r.to);
FIXTURE
mkdir -p speclan/features/F-0400-bookings
cat > speclan/features/F-0400-bookings/F-0400-bookings.md <<'FIXTURE'
---
x-speclan-id: F-0400
type: Feature
title: Bookings
status: stable
x-speclan-status: released
x-speclan-owner: dana@example.com
x-speclan-created: '2026-01-05'
x-speclan-updated: '2026-01-05'
x-speclan-goals:
  - G-100
---

# Bookings

## Overview

Customers book an appointment in the shop without calling.

A booking can be cancelled until 24 hours before it starts. After that the customer has to call, because the slot can hardly be filled again.

Customers are reminded of their booking by e-mail.

## Acceptance Criteria

- [x] AC1: A customer picks a free time slot
- [x] AC2: A taken slot cannot be booked
- [x] AC3: A customer picks one of the offered services
- [x] AC4: The confirmation names date, time and service
- [~] AC5: A customer cancels a booking up to 24 hours before
- [~] AC6: A later cancellation is refused with a hint to call the shop
- [~] AC7: A cancelled slot is free again
- [~] AC8: A reminder is sent the day before the booking
- [~] AC9: No reminder is sent for a cancelled booking
- [~] AC10: A customer can turn reminders off
FIXTURE
cat > test/booking.test.js <<'FIXTURE'
test("F-0400 AC1: a free slot can be picked", () => {});
test("F-0400 AC4: the confirmation names date, time and service", () => {});
test("F-0400 AC6: a late cancellation is refused", () => {});
test("F-0400 AC8: a reminder is sent the day before", () => {});
FIXTURE
cat > src/reminder.js <<'FIXTURE'
// No reminder for a cancelled booking (F-0400 AC9).
export const due = (b) => !b.cancelled;
FIXTURE
git add -A
git commit -qm "Fixture"
