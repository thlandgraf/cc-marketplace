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

Customers buy without calling the shop. Vouchers and credits are valid for three years, as the law requires.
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

- [ ] Only orders inside the chosen range are shown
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
status: approved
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

- [ ] A gift card covers the cart total up to its balance
- [ ] A gift card with no balance is refused at checkout
FIXTURE
mkdir -p speclan/.local/plans src
echo 'export const cart = [];' > src/shop.js
cat > speclan/.local/plans/gift-cards.2026-01-06T10-00.plan.md <<'FIXTURE'
# Manual Implementation Plan

- [ ] [F-0300] Gift Cards
  - [F-0300](speclan/features/F-0300-gift-cards/F-0300-gift-cards.md)
FIXTURE
git add -A
git commit -qm "Fixture"
