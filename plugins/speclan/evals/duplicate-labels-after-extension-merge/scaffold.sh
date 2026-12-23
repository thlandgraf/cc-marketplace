#!/bin/bash
# Creates the workspace of this case: a small, made-up project.
set -euo pipefail
git init -q
git config user.email dana@example.com
git config user.name "Dana Example"
mkdir -p 'speclan/goals'
cat > 'speclan/goals/G-100-sell-online.md' <<'FIXTURE'
---
id: G-100
type: goal
title: Sell Online
status: approved
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
---

# Sell Online

## Overview

Customers buy without calling the shop.
FIXTURE
mkdir -p 'speclan/features/F-0100-order-list'
cat > 'speclan/features/F-0100-order-list/F-0100-order-list.md' <<'FIXTURE'
---
id: F-0100
type: feature
title: Order List
status: released
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
goals:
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
id: R-0110
type: requirement
title: Filter by Date
status: released
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
---

# Filter by Date

The owner limits the list to a date range.

## Acceptance Criteria

- [ ] AC1: Only orders inside the chosen range are shown
- [ ] AC2: Without a range, all orders are shown
FIXTURE
mkdir -p 'speclan/features/F-0200-csv-export'
cat > 'speclan/features/F-0200-csv-export/F-0200-csv-export.md' <<'FIXTURE'
---
id: F-0200
type: feature
title: CSV Export
status: approved
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
goals:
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
id: R-0210
type: requirement
title: Column Headers
status: approved
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
---

# Column Headers

The first line names the columns.

## Acceptance Criteria

- [ ] The first line holds number, date and total
FIXTURE
mkdir -p 'speclan/features/F-0300-gift-cards'
cat > 'speclan/features/F-0300-gift-cards/F-0300-gift-cards.md' <<'FIXTURE'
---
id: F-0300
type: feature
title: Gift Cards
status: draft
owner: dana@example.com
created: '2026-01-05'
updated: '2026-01-05'
goals:
  - G-100
---

# Gift Cards

## Overview

Customers buy and redeem gift cards.

## Acceptance Criteria

- [ ] A customer can redeem a gift card at checkout
FIXTURE
mkdir -p 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/change-requests' test
cat > 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/change-requests/CR-0140-keep-the-range.md' <<'FIXTURE'
---
id: CR-0140
type: changeRequest
title: Keep the Range
status: released
owner: dana@example.com
created: '2026-01-06'
updated: '2026-01-06'
parentId: R-0110
parentType: requirement
changeType: enhancement
---

# Keep the Range

## Change

The chosen range is kept until the owner changes it.

## Acceptance Criteria

- [ ] AC1: The chosen range is still set after the page is reloaded
FIXTURE
cat > test/filter.test.js <<'FIXTURE'
test("R-0110 AC1: only orders inside the range", () => {});
test("R-0110 AC2: no range shows all orders", () => {});
test("CR-0140 AC1: range survives a reload", () => {});
FIXTURE
git add -A
git commit -qm "Before the merge"
cat >> 'speclan/features/F-0100-order-list/requirements/R-0110-filter-by-date/R-0110-filter-by-date.md' <<'FIXTURE'
- [ ] AC1: The chosen range is still set after the page is reloaded
FIXTURE
git add -A
git commit -qm "Fixture"
