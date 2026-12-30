# Game design and numbers

[简体中文](game-design.md) | English

This document lists every formula, parameter and balance decision of Mall Tycoon. All numbers come from the `BALANCE` object in `js/core/balance.js` (change numbers there, not in code). Tables marked "generated" are produced by `node tools/docs.js --write` from the same data, and the in-game Help page reads the same data too. Formulas are implemented in `js/core/engine.js` (settlement and actions) and `js/core/events.js` (event conditions and chances).

Money is in CNY, area in m², rent and sales per m² in CNY/m²·mo, index-type metrics on a 0–100 scale.

## 1. Game loop

The player is the operator who leases the whole of Sample Plaza (4 floors, 24 units, 11,140 m² in total), pays the owner a monthly lease fee and earns base rent, turnover rent, service charges and parking. A game lasts 36 months (`game.months`); month 1 is January.

Each month has two parts:

1. **Decisions**: first handle the events drawn at the last settlement (they must be handled before the month can end), then: negotiate with prospects, set renewal terms for leases that end soon, terminate leases, refurbish units or add kitchen exhausts, change headcount in four departments, train staff, set maintenance modes or schedule overhauls, do the energy retrofit, run a fire self-check, set the three marketing budgets, borrow or repay, choose next month's insurance tier. Every action is paid on the spot and booked into this month's ledger.
2. **Settlement** (`endMonth`, fixed order):
   1. staff needs from last month's footfall → coverage → safety, cleanliness and service indices move toward their targets;
   2. equipment wears, routine maintenance is paid, scheduled overhauls restore condition;
   3. marketing spend is booked and this month's boost computed;
   4. footfall (with noise); overhaul works affect this month only;
   5. each tenant's sales, base rent, turnover rent, service charge, rent-to-sales ratio and satisfaction;
   6. parking income;
   7. owner lease fee, salaries, utilities, insurance, overhead, interest;
   8. reputation;
   9. lease ends: renewal or move-out; tenants with low satisfaction for too long leave early;
   10. renovation works finish;
   11. quarter-end fire inspection and rectification deadlines;
   12. major accident check;
   13. marketing fatigue and carry-over update;
   14. draw the events that appear **at the start of next month** (not in the last month);
   15. negative cash draws the loan facility automatically; if cash is still negative the game ends in bankruptcy;
   16. monthly report and score;
   17. expired temporary effects are removed; next month starts (leasing pool refresh, renewal reminders) or the game ends.

The UI autosaves after each settlement, shows the settlement report and then next month's events.

## 2. Calendar

| Month | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Footfall season factor | 1.05 | 1.2 | 0.86 | 0.9 | 1.04 | 0.94 | 1.03 | 1.06 | 0.93 | 1.1 | 0.96 | 1.08 |
| Energy season factor | 1.15 | 1.1 | 0.92 | 0.85 | 0.95 | 1.15 | 1.32 | 1.32 | 1.05 | 0.9 | 0.95 | 1.1 |

- Holidays: months 2, 5, 10, 12 (Spring Festival, May Day, National Day, New Year and Christmas). Themed events are ×1.4 on holidays; "Holiday rush" only appears in these months.
- Rainy season: months 4–9 (plumbing wear ×1.5; "Rainstorm leaks" only in the rainy season; "Power outage" chance ×1.2).
- Hot months 6–8, cold months 12–2 (HVAC wear ×1.4, the footfall effect of poor HVAC ×1.5, "HVAC failure" chance ×1.6 and ×0.6 in other months; "Burst pipe" chance ×1.5 in winter).

## 3. Units and leasing

### 3.1 Units (generated)

Floor factors: rent B1 ×0.9, 1F ×1.25, 2F ×1, 3F ×0.85; sales B1 ×0.95, 1F ×1.2, 2F ×1, 3F ×0.9. The location factor reflects closeness to the main entrance, escalators and so on.

<!-- gen:units -->

| Unit | Floor | Area (m²) | Location factor | Type | Kitchen exhaust |
|---|---|---|---|---|---|
| B1-01 | B1 | 3000 | 1 | Large unit (anchor / entertainment) | — |
| B1-02 | B1 | 200 | 1.05 | Standard shop | yes |
| B1-03 | B1 | 150 | 0.95 | Standard shop | yes |
| B1-04 | B1 | 120 | 0.9 | Standard shop | — |
| B1-05 | B1 | 100 | 0.85 | Standard shop | — |
| B1-06 | B1 | 40 | 1 | Pop-up kiosk | — |
| 1F-01 | 1F | 300 | 1.3 | Standard shop | — |
| 1F-02 | 1F | 220 | 1.1 | Standard shop | — |
| 1F-03 | 1F | 180 | 1 | Standard shop | — |
| 1F-04 | 1F | 250 | 1.1 | Standard shop | yes |
| 1F-05 | 1F | 150 | 0.9 | Standard shop | — |
| 1F-06 | 1F | 30 | 1.3 | Pop-up kiosk | — |
| 2F-01 | 2F | 1500 | 1 | Large unit (anchor / entertainment) | — |
| 2F-02 | 2F | 260 | 1.05 | Standard shop | — |
| 2F-03 | 2F | 200 | 1 | Standard shop | — |
| 2F-04 | 2F | 180 | 0.95 | Standard shop | — |
| 2F-05 | 2F | 160 | 0.9 | Standard shop | — |
| 2F-06 | 2F | 30 | 1.1 | Pop-up kiosk | — |
| 3F-01 | 3F | 2500 | 1 | Large unit (anchor / entertainment) | — |
| 3F-02 | 3F | 350 | 1.05 | Standard shop | yes |
| 3F-03 | 3F | 300 | 1 | Standard shop | yes |
| 3F-04 | 3F | 280 | 0.95 | Standard shop | yes |
| 3F-05 | 3F | 600 | 0.95 | Standard shop | — |
| 3F-06 | 3F | 40 | 1 | Pop-up kiosk | — |

<!-- /gen:units -->

### 3.2 Formats (generated)

<!-- gen:formats -->

| Format | Ref. rent (CNY/m²·mo) | Ref. sales (CNY/m²·mo) | Healthy rent-to-sales | Fit-out (mo) | Preferred term (mo) | Pool weight | Quality range | Resilience range |
|---|---|---|---|---|---|---|---|---|
| Anchor | 58 | 690 | 11% | 2 | 36 | 0.08 | 0.45 ~ 0.95 | 70 ~ 95 |
| Dining | 180 | 1210 | 20% | 1 | 24 | 0.24 | 0.2 ~ 0.9 | 25 ~ 80 |
| Retail | 220 | 1440 | 20% | 1 | 24 | 0.3 | 0.2 ~ 0.9 | 20 ~ 80 |
| Entertainment | 110 | 715 | 21% | 2 | 36 | 0.12 | 0.3 ~ 0.9 | 35 ~ 85 |
| Services | 140 | 875 | 21% | 1 | 24 | 0.14 | 0.3 ~ 0.9 | 45 ~ 90 |
| Pop-up | 380 | 2185 | 22% | 0 | 2 | 0.12 | 0.3 ~ 0.95 | 20 ~ 60 |

<!-- /gen:formats -->

Format and unit matching (`fits`): kiosks take pop-ups only; large units take anchors or entertainment only; anchors only go into large units; dining needs a kitchen exhaust; entertainment needs at least 250 m²; the other formats fit any standard shop.

### 3.3 Leasing pool

- New prospects per month = `floor(0.3 + 1.8 × appeal score + U)`, U uniform in [0,1); the pool holds at most 8; at the start it holds at least 4 (`leasing.initialProspects`).
- Appeal score = `clamp(0.6 × (footfall trend − 0.6) / 0.8 + 0.4 × (reputation − 30) / 60, 0, 1.2)`.
- A new prospect's format is drawn by "pool weight" among the formats that fit some vacant unit; at most one anchor prospect is in the pool at a time.
- Quality = `low + (high − low) × U^(1.3 − 0.6 × reputation/100)`: the better the reputation, the better the prospects. Resilience is uniform in its range.
- Preferred term: pop-ups 1–3 months; other formats draw from 12 / 24 / 36 months with weight 3 for the format's own preferred term and 1 for the others.
- Each prospect stays 2–4 months and accepts at most 3 offers (patience).

### 3.4 Appeal, market rent and willingness to pay

```
footfall trend = exponential moving average of the footfall index (moves 25% toward this month's index)
appeal         = max(0.2, footfall trend)^0.8 × (0.85 + 0.3 × reputation / 100)
market rent    = format reference rent × floor rent factor × location factor × (1 + 0.08 × refurbishment level)
                 × appeal × difficulty willingness multiplier
willingness    = market rent × (1 + 0.2 × (0.5 − quality)) × individual noise
individual noise = exp(N(0, 0.08)), limited to 0.85–1.18
```

### 3.5 Offers and chance of a deal

The player offers rent (CNY/m²·mo), a term (6 / 12 / 24 / 36 months, pop-ups 1 / 2 / 3), rent-free months (0 to min(3, term − 1), none for pop-ups) and a turnover rate (0–15%).

```
expected sales/m² = sales per m² at last month's footfall index (see 5.1)
rent due          = max(offered rent, turnover rate × expected sales/m²)      (base rent vs turnover rent, whichever is higher)
effective rent    = rent due × (term − rent-free months) / term
term fit          = 1 − 0.03 × |term − preferred term| / 6
rent-free fit     = 1 − 0.06 × max(0, fit-out months − rent-free months)
chance            = clamp(sigmoid((willingness × term fit × rent-free fit − effective rent) / (0.1 × willingness)), 2%, 97%)
```

`quote` neither changes state nor uses random numbers; the UI shows the chance, monthly rent, deposit, expected sales and rent-to-sales ratio live. A submitted offer rolls on the sub-stream `(seed, 'nego', month, unit, prospect, attempt)`: success signs the lease; failure uses one point of patience, and the prospect leaves when patience runs out.

### 3.6 Leases

- Deposit = 2 months of base rent, received as cash at signing and booked as a liability; refunded at a normal end or an owner termination, forfeited on default (the liability becomes "other income"; cash does not change).
- A lease starts in the signing month; during the fit-out months (the format's `fitout`) the store is closed and has no sales; no base rent is due in rent-free months. The service charge of 22 CNY/m²·mo is due from the signing month, including fit-out and rent-free months.
- **Renewal**: the renewal window opens 2 months before the lease ends (only for leases ending before month 36). The player picks a rent change of −5% / 0 / +5% / +10% (default 0). In the end month a roll decides:
  ```
  renewal chance = clamp(sigmoid((satisfaction − 50) / 9 − 0.15 × rent change in points), 3%, 97%), × 0.5 for pop-ups
  ```
  On renewal the rent changes by the chosen amount, the deposit is topped up to 2 months of the new rent, the new term is max(12, preferred term) (pop-ups: preferred term), with no rent-free months. Otherwise the deposit is refunded and the unit becomes vacant.
- **Early move-out**: a tenant below 30 satisfaction for 2 months in a row has a 30% chance each month to leave; the deposit is forfeited.
- **Owner termination**: pay 2 months of base rent as compensation, refund the deposit; the unit is free at once.
- **Renovation** (vacant units only; works this month, done at month end; no leasing during works): refurbishment costs max(30,000, 350 × area), each level gives +8% willingness to pay and +4% sales per m², at most 2 levels; a kitchen exhaust costs 150,000 CNY, only for standard shops of at least 120 m², and allows dining tenants.

## 4. Footfall

```
footfall index = season × catchment × open stores × tenant mix × anchors × quality × reputation × marketing
                 × cleanliness × sense of safety × equipment × (1 − competition) × events × noise      (minimum 0.05)
footfall (visits/mo) = round(300,000 × footfall index)
```

| Factor | Formula |
|---|---|
| Season | see section 2 |
| Catchment | chosen at start: quiet 0.88 / average 1 / busy 1.12 |
| Open stores | `0.5 + 0.4 × open weight share`, unit weight = √area × location factor, counting only tenants past fit-out |
| Tenant mix | `0.85 + 0.2 × mix score`, mix score = `1 − Σ|format share − target share| / 2` (targets: anchor 12%, dining 28%, retail 32%, entertainment 12%, services 16%, by tenant count, pop-ups excluded) |
| Anchors | `1 + 0.05 × min(3, open anchors)` |
| Quality | `0.9 + 0.2 × weighted average quality of open tenants` |
| Reputation | `0.75 + 0.5 × reputation / 100` |
| Marketing | `1 + this month's marketing boost` (section 8) |
| Cleanliness | `0.82 + 0.2 × cleanliness / 100` |
| Sense of safety | `0.88 + 0.15 × safety index / 100` |
| Equipment | for each item below 40: `× (1 − penalty × (40 − condition) / 40)`, penalties: elevators 10%, HVAC 12% (×1.5 in hot/cold months), plumbing 4%, power 8%, fire 0; items under overhaul this month also × (1 + works effect): elevators and HVAC −3%, power −1% |
| Competition | set by difficulty at start (standard 0), raised by "Competitor opens nearby", at most 0.4 |
| Events | product of active footfall effects `Π(1 + effect)`; × 0.75 during a partial closure |
| Noise | `exp(N(0, 0.03))` |

**Crowding**: crowding = `max(0, footfall index − 1.25)`. When crowded: the safety index target × `(1 − 0.6 × crowding)`; major accident chance × `(1 + 2 × crowding)`; burglary and customer dispute chances × `(1 + 3 × crowding)`; "Campaign crowd surge" +8% per 0.1 of crowding. The harder marketing pushes footfall, the more pressure on order and safety.

## 5. Tenant business

### 5.1 Sales and rent

```
sales/m²   = reference sales/m² × floor sales factor × location factor × (1 + 0.04 × refurbishment level)
             × (0.8 + 0.4 × quality) × footfall index^0.9 × difficulty sales multiplier
sales      = sales/m² × area × (1 + member promotion boost + sales effects) × exp(N(0, 0.06))      (0 during fit-out)
base rent  = rent × area × max(0, 1 + rent effects)                                                (0 in rent-free months)
turnover rent = max(0, turnover rate × sales − base rent)
service charge = 22 × area
rent-to-sales  = (base rent + turnover rent + service charge) / sales
stress         = max(0, rent-to-sales / healthy rent-to-sales − 1)
```

Stress drives the "Rent arrears" and "Tenant vanished" events.

### 5.2 Tenant satisfaction

```
burden headroom = clamp((healthy − rent-to-sales) / healthy, −1, 0.6)
target = clamp(55 + 45 × burden headroom + 0.15 × (cleanliness − 75) + 0.15 × (safety − 75)
               + 0.15 × (service − 70) + 0.08 × (reputation − 50) − equipment penalty + themed-event bonus, 0, 100)
satisfaction ← satisfaction + 0.4 × (target − satisfaction)        (open tenants only)
```

Equipment penalty: −8 when elevators, HVAC or power are below 30. Themed events give +1 in months with spend. New tenants start at 65.

### 5.3 Reputation

```
reputation target = 0.3 × cleanliness + 0.25 × safety + 0.15 × service + 0.15 × average quality × 100 + 0.15 × mix score × 100 − 20
reputation ← reputation + 0.15 × (target − reputation) + 0.15 × open pop-ups + themed-event reputation bonus
```

## 6. Staff (generated)

<!-- gen:staff -->

| Department | Salary | Start headcount | Base need | Footfall per person | Other needs | Curve k |
|---|---|---|---|---|---|---|
| Security | ¥5,500 | 10 | 5 | 45,000 | +0.3 per anchor | 1.7 |
| Cleaning | ¥4,200 | 11 | 4 | 60,000 | +0.6 per dining tenant | 1.7 |
| Engineering | ¥7,800 | 4 | 3 | — | +0.2 per 1,000 m² | 1.6 |
| Customer service | ¥5,000 | 5 | 2 | 120,000 | +0.125 per open tenant | 1.5 |

<!-- /gen:staff -->

```
needs: security    = 5 + footfall / 45,000 + 0.3 × open anchors
       cleaning    = 4 + footfall / 60,000 + 0.6 × open dining tenants
       engineering = 3 + 0.2 × total area / 1,000            (about 5.2 people)
       service     = 2 + footfall / 120,000 + 0.125 × open tenants
coverage = staff × (1 + 0.1 × training level) / need          (needs use last month's footfall)
targets: safety      = 100 × (1 − e^(−1.7 × coverage)) × (0.8 + 0.2 × fire systems / 100) × crowding factor
         cleanliness = 100 × (1 − e^(−1.7 × coverage))
         service     = 100 × (1 − e^(−1.5 × coverage))
index ← index + 0.5 × (target − index)
```

- Headcount changes: hiring costs half a month of salary per person, severance one month; at most 40 per department. New hires have training level 0 and dilute the department level by headcount.
- Training: 1,200 CNY per person, department level +1 (max 3), at most once per department per month.
- The raise option of "Staff turnover" multiplies that department's salaries by 1.08.

## 7. Equipment and energy (generated)

<!-- gen:equipment -->

| Equipment | Wear / mo | Routine / mo | Overhaul cost | Overhaul gain | Footfall in overhaul month | Footfall penalty below 40 |
|---|---|---|---|---|---|---|
| Elevators & escalators | 2.2 | ¥14,000 | ¥160,000 | +55 | −3% | 10% |
| Central HVAC | 2 | ¥16,000 | ¥200,000 | +55 | −3% | 12% |
| Fire systems | 1.2 | ¥8,000 | ¥120,000 | +60 | — | — |
| Plumbing | 1.5 | ¥6,000 | ¥90,000 | +55 | — | 4% |
| Power supply | 1.3 | ¥6,000 | ¥100,000 | +55 | −1% | 8% |

<!-- /gen:equipment -->

```
monthly wear = base wear × season factor × maintenance factor × (1.5 − 0.5 × min(engineering coverage, 1.4)) × (1 ± 0.3 × U)
  season factor: HVAC ×1.4 in hot/cold months, plumbing ×1.5 in the rainy season
  maintenance factor: 0.35 with routine maintenance or an overhaul this month, 1 when deferred
overhaul: paid at once (× difficulty cost multiplier); at month end restores overhaul gain × (0.7 + 0.3 × min(engineering coverage, 1))
breakdown chance = 0.5 × (1 − condition / 100)²      (used by the elevator, HVAC, power and burst-pipe events)
energy = (11,140 m² × 14 CNY × energy season factor × (1 + 0.35 × (1 − HVAC / 100)) + footfall × 0.05 CNY)
         × energy price × (0.88 after the retrofit) × (1 + energy effects)
```

The energy retrofit costs 180,000 CNY, saves 12% and can be done once. "Energy price rise" multiplies the energy price by 1.08 (at most once per game).

## 8. Marketing (generated)

<!-- gen:marketing -->

| Channel | Scale | Max | Max spend / mo | Extras |
|---|---|---|---|---|
| Online ads | ¥50,000 | 8% | ¥300,000 | — |
| Themed events | ¥60,000 | 10% | ¥300,000 | ×1.4 on holidays; reputation +0.6 per 50k CNY (max +2); tenant satisfaction +1 |
| Member promotions | ¥50,000 | 5% | ¥300,000 | sales up to +5% |

<!-- /gen:marketing -->

```
channel boost  = max × (1 − e^(−spend / scale))       (themed events × 1.4 on holidays)
combined boost = 1 − Π(1 − channel boost)
this month     = combined × (1 − fatigue) + 0.3 × last month's (after-fatigue) boost
fatigue        ← clamp(0.6 × fatigue + 0.45 × combined, 0, 0.8)
```

Spend comes in steps of 10,000 CNY. Each channel has diminishing returns; channels combine multiplicatively; sustained heavy spend builds fatigue that discounts the effect. Themed events also add reputation (+0.6 per 50,000 CNY, at most +2) and tenant satisfaction (+1); member promotions raise sales directly (up to +5%). Themed spend of at least 30,000 CNY can trigger "Campaign crowd surge".

## 9. Safety and compliance

### 9.1 Quarterly fire inspection

- In quarter-end months (3, 6, 9, 12) there is a 60% chance of an inspection at settlement.
- Score = `0.6 × fire systems + 0.25 × safety index + 0.15 × cleanliness (+ 8 after a self-check) + inspection effects`; pass chance = `clamp(sigmoid((score − 58) / 6), 1%, 99%)`.
- A fire self-check costs 15,000 CNY (× difficulty cost multiplier) and lasts until the next inspection.
- Failing: 50,000 CNY fine and 2 months to rectify (rectified when fire systems are ≥ 70 at a settlement within the deadline). Overdue: another 150,000 CNY fine, reputation −10 and a partial closure (footfall × 0.75) until fire systems are ≥ 70; the overdue also counts as a failed inspection.

### 9.2 Major accidents

```
monthly chance = 0.0004 × difficulty accident multiplier × e^(2 × (1 − fire systems/100)) × e^(1.6 × (1 − safety index/100))
                 × (1 + 0.05 × open dining tenants) × (1 + 2 × crowding) × Π(1 + accident-risk effects)        (max 50%)
```

Example on standard difficulty with fire systems 70, safety 80, 5 dining tenants and no crowding: about 0.0004 × 1.82 × 1.38 × 1.25 ≈ 0.13% per month, about 4.5% over 36 months.

On an accident: compensation and repairs of 600,000 CNY × (1 − insurance cover), a 200,000 CNY fine (not insured), reputation −30, all tenants' satisfaction −15, footfall −30% next month and −15% the month after, and one major accident on the record. If fire systems are below 40 or the safety index below 50 at that moment, it counts as **negligence**: the mall is closed and the game ends at once (grade F). Otherwise a "Major accident" event appears next month to choose how to handle the aftermath.

## 10. Finance

### 10.1 Accounts

- Income: base rent, turnover rent, service charges, parking (footfall × 6% × 5 CNY × (1 + parking effects)), other income (event income, forfeited deposits).
- Expenses: owner lease fee (fixed part by difficulty, 400,000 CNY/mo on standard, + 25% of this month's rent income incl. turnover rent), salaries, hiring / severance / training, utilities, routine maintenance, overhauls and self-checks, marketing, insurance, overhead (120,000 CNY × difficulty cost multiplier), interest and fees (loan principal × annual rate / 12), fines, event handling, accident compensation, renovation works (refurbishment, kitchen, retrofit), termination compensation, bad debt.
- Insurance (generated); a change takes effect next month:

<!-- gen:insurance -->

| Tier | Premium / mo | Cover |
|---|---|---|
| No insurance | ¥0 | 0% |
| Basic cover | ¥12,000 | 50% |
| Full cover | ¥26,000 | 80% |

<!-- /gen:insurance -->

### 10.2 Cash and balance sheet

Every cash movement goes through one of four booking functions (income, expense, loan flow, deposit flow), so every month:

```
cash at month end − cash at month start = total income − total expenses + net loan flow + net deposit flow
```

When a deposit is forfeited the liability becomes "other income" and the deposit flow is booked negative, so cash does not change and the identity still holds. Unit tests check it month by month.

Simple balance sheet: assets = cash; liabilities = loan principal + tenant deposits; net assets = cash − loan − deposits.

### 10.3 Loans

- Borrow in steps of 100,000 CNY and repay at any time (the last repayment may be smaller); the limit and annual rate depend on difficulty (standard: 2,000,000 CNY at 6%).
- If cash is negative after settlement, the remaining facility is drawn automatically: `ceil(−cash / (1 − 2%) / 100,000) × 100,000` CNY with a 2% fee. If the facility is not enough and cash stays negative, the game ends in bankruptcy (grade F).

## 11. Random events

Drawing (settlement step 14; the events appear at the start of the next month):

1. Each non-special event is checked: skipped while in cooldown, after reaching its per-game maximum, or when its condition is not met; some events need an affected party (tenant, equipment, department) and are skipped if none qualifies.
2. Monthly chance = the event's own formula × difficulty multiplier (separate for bad and good events) × max(0, 1 + that event's chance effects), limited to 0–95%. Each event rolls on its own random sub-stream.
3. A "follow-up" booked by last month's choice always appears (priority 8).
4. Candidates are sorted by priority (ties random) and at most 3 are taken (minus events already waiting; a major accident also takes a slot).
5. After appearing an event cools down: it can appear again at the earliest in month "appeared + 1 + cooldown".

Handling: an option's cost (× difficulty cost multiplier, and × (1 − cover) when marked "partly insured") is paid at once; options the player cannot afford are disabled, and so are options whose requirements are not met. When every option is unaffordable (for example the major accident), they become forced: the cost is paid anyway, cash may go negative, and the month end draws the emergency loan or ends in bankruptcy, so the player never gets stuck. Chance branches roll on `(seed, 'event', event number, option)` and are reproducible.

Event table (generated):

<!-- gen:events -->

| Event | Kind | Trigger and monthly chance | Cooldown / max | Options and effects |
|---|---|---|---|---|
| **Rainstorm leaks** | Risk | Rainy season only (months 4–9); monthly chance = 8% × (1 + 2.5 × (1 − plumbing / 100)) | cooldown 2 mo | **Hire specialists for a full repair**: Costs ¥35,000 (partly insured), Cleanliness −2, Plumbing condition +12<br>**Buckets and anti-slip mats for now**: Costs ¥8,000, Affected tenant satisfaction −8, Plumbing condition −3, Footfall −5% (1 mo)<br>**Do the bare minimum**: Reputation −3, Affected tenant satisfaction −12, 40% chance: Triggers "Rainstorm leaks" next month |
| **Elevator breakdown** | Risk | Monthly chance = 0.5 × (1 − elevator / 100)² × 1 | cooldown 2 mo | **Call the manufacturer for an emergency repair**: Costs ¥45,000, Elevators & escalators condition +20<br>**Use a regular maintenance contractor**: Costs ¥15,000, Elevators & escalators condition +8, 30% chance: Reputation −5, Security incidents +1 (lowers the safety score)<br>**Shut it down until the regular service**: All tenants satisfaction −6, Elevators & escalators condition −2, Footfall −6% (1 mo) |
| **HVAC failure** | Risk | Monthly chance = 0.5 × (1 − HVAC / 100)² × season factor (1.6 in hot/cold months, 0.6 otherwise) | cooldown 2 mo | **Rush repair**: Costs ¥60,000, Central HVAC condition +20<br>**Bring in portable units for now**: Costs ¥18,000, All tenants satisfaction −5, Footfall −5% (1 mo)<br>**Wait for spare parts**: Reputation −6, All tenants satisfaction −10, Central HVAC condition +5, Footfall −12% (1 mo) |
| **Power outage** | Risk | Monthly chance = 0.5 × (1 − power / 100)² × 0.8, × 1.2 in the rainy season | cooldown 2 mo | **Start the backup generator**: Costs ¥15,000, Footfall −2% (1 mo)<br>**Rent emergency power and service the switchgear**: Costs ¥40,000, Power supply condition +15<br>**Wait for power to return**: Reputation −2, All tenants satisfaction −6, Footfall −8% (1 mo) |
| **Burst pipe** | Risk | Monthly chance = 0.5 × (1 − plumbing / 100)² × 0.6, × 1.5 in winter (months 12–2) | cooldown 2 mo | **Replace the section and compensate tenants**: Costs ¥30,000 (partly insured), Affected tenant satisfaction +2, Plumbing condition +10<br>**Clamp it for now**: Affected tenant satisfaction −6, Plumbing condition −2, 35% chance: Triggers "Burst pipe" next month |
| **Influencer buzz** | Opportunity | Only when reputation ≥ 45; monthly chance = 4% + 4% per open pop-up + 5% per 10% of last month’s marketing boost | cooldown 4 mo | **Set up a photo spot and add staff**: Costs ¥25,000, Reputation +5, Footfall +15% (1 mo)<br>**Let it run its course**: Footfall +8% (1 mo), 30% chance: Reputation −2, Safety index −6<br>**Decline filming and keep a low profile**: Reputation −1 |
| **Holiday rush** | Opportunity | Holiday months (2 / 5 / 10 / 12); chance 55% | cooldown 1 mo | **Add temporary security and cleaners**: Costs ¥30,000, Safety index +3, Footfall +10% (1 mo)<br>**Normal rota**: Footfall +6% (1 mo), 30% chance: Reputation −3, Security incidents +1 (lowers the safety score)<br>**Prepare a crowd-control plan**: Costs ¥5,000, Safety index +5, Footfall +2% (1 mo) |
| **Rent arrears** | Risk | Only when a tenant’s rent-to-sales ratio is more than 15% over the healthy line; monthly chance = 25% × min(1, excess / 50%) × (1.2 − resilience / 100) | cooldown 2 mo | **Cut rent 40% for 3 months to help**: Affected tenant satisfaction +15, Affected tenant rent −40% (3 mo)<br>**Terminate and take the unit back**: Reputation −1, Tenant leaves: this month’s rent becomes bad debt, deposit forfeited<br>**Wait and see**: 40% chance: Reputation −2, Tenant leaves: this month’s rent becomes bad debt, deposit forfeited; otherwise: Affected tenant satisfaction −5 |
| **Tenant vanished** | Risk | Only when a non-anchor tenant has satisfaction < 35 and a rent-to-sales ratio more than 30% over the healthy line; monthly chance = 12% × (1 − resilience / 100) × (1 + excess). When it appears the tenant is already gone: this month’s rent becomes bad debt and the deposit is forfeited | cooldown 3 mo | **Sue for the arrears**: Costs ¥20,000, 50% chance: Income ¥60,000<br>**Re-let the unit quickly**: Leasing pool +1 prospect<br>**Inventory and dispose of what was left**: Income ¥8,000, Reputation +1 |
| **Parking dispute** | Risk | Monthly chance = 5% × footfall index × (1.5 − safety index / 100) | cooldown 2 mo | **Apologise and waive the fee**: Costs ¥3,000, Reputation +1<br>**Stick to the rules**: 40% chance: Reputation −6, Triggers "Media exposure" next month<br>**Add parking guides and upgrade the payment system**: Costs ¥24,000, Parking income +5% (6 mo), Chance of "Parking dispute" −60% (6 mo) |
| **Media exposure** | Risk | Monthly chance = 2% + 5% if cleanliness < 55 + 4% if safety index < 55 + 3% per security incident in the last 3 months | cooldown 3 mo | **Respond publicly and set a fix deadline**: Costs ¥40,000, Reputation −3, Cleanliness +8, Safety index +3<br>**Invite the media for a site visit**: Costs ¥10,000, Reputation +2 (Cleanliness ≥ 70, Safety index ≥ 70)<br>**Ignore it**: Reputation −10 |
| **Competitor opens nearby** | Risk | From month 7; monthly chance 3.5%; at most 2 times per game | cooldown 6 mo; max 2 per game | **Invest in differentiation**: Costs ¥80,000, Competition +6% (footfall × (1 − competition))<br>**Cut tenant rents 5% for 6 months to hold the line**: All tenants satisfaction +10, All tenant rents −5% (6 mo), Competition +10% (footfall × (1 − competition))<br>**Do nothing**: Competition +12% (footfall × (1 − competition)) |
| **Government subsidy** | Opportunity | Monthly chance 4% | cooldown 6 mo | **Join the shopping voucher scheme**: Costs ¥10,000, Footfall +6% (2 mo), All tenant sales +5% (2 mo)<br>**Apply for the energy-saving grant**: Income ¥80,000 (Central HVAC condition ≥ 60)<br>**Do not apply**: No direct effect |
| **Burglary** | Risk | Monthly chance = (2% + 25% × (1 − safety index / 100)²) × (1 + 3 × crowding); counts as 1 security incident | cooldown 1 mo | **Work with the police and step up patrols**: Costs ¥10,000, Safety index +5<br>**Advance the tenant’s loss**: Costs ¥25,000, Affected tenant satisfaction +8<br>**Just file a report**: Reputation −4, Safety index −2, Affected tenant satisfaction −8 |
| **Customer dispute** | Risk | Monthly chance = (4% + 20% × (1 − service index / 100)²) × (1 + 3 × crowding) | cooldown 1 mo | **Customer service mediates**: Costs ¥2,000, Service index +2<br>**The mall pays first**: Costs ¥8,000, Reputation +2<br>**Let the tenant handle it**: Reputation −5, 30% chance: Triggers "Media exposure" next month |
| **Fire hazard** | Risk | Monthly chance = 3% + 25% × (1 − fire systems / 100)² + 0.8% per open dining tenant | cooldown 2 mo | **Fix it now**: Costs ¥30,000, Fire systems condition +12<br>**Ask tenants to fix it themselves**: Costs ¥5,000, 60% chance: Fire systems condition +5; otherwise: Major accident risk +50% (3 mo)<br>**Leave it for now**: Major accident risk +100% (3 mo), Fire inspection score −12 (3 mo) |
| **Food safety complaint** | Risk | Only with open dining tenants; monthly chance = (2% + 8% × (1 − cleanliness / 100)) × min(1, open dining / 3) | cooldown 3 mo | **Inspect together with the regulator**: Costs ¥8,000, Reputation +2<br>**Have the tenant close for a 1-month self-check**: Reputation +1, Affected tenant satisfaction −10, Affected tenant sales −25% (1 mo)<br>**Let the tenant handle it**: Reputation −6, 30% chance: Triggers "Media exposure" next month |
| **Anchor asks for a rent cut** | Risk | Only when an anchor’s satisfaction < 60; monthly chance 8% | cooldown 6 mo | **Agree to −15% for 12 months**: Affected tenant satisfaction +20, Affected tenant rent −15% (12 mo)<br>**Meet halfway at −7% for 12 months**: Affected tenant satisfaction +8, Affected tenant rent −7% (12 mo)<br>**Refuse**: Affected tenant satisfaction −10, 30% chance: Tenant leaves, deposit forfeited |
| **Pop-up proposal** | Opportunity | Only when a kiosk is vacant; monthly chance 12% | cooldown 2 mo | **Accept: 2 months at market rent**: A pop-up moves in for 2 months (market rent) (Kiosk is vacant)<br>**Rent the atrium for a short event instead**: Income ¥30,000, Cleanliness −4, Footfall +3% (1 mo)<br>**Decline**: No direct effect |
| **Joint promotion** | Opportunity | Only with ≥ 8 open tenants; monthly chance 6% | cooldown 3 mo | **Co-fund the campaign**: Costs ¥30,000, All tenants satisfaction +6, Footfall +7% (1 mo)<br>**Offer space and ad slots only**: All tenants satisfaction +2, Footfall +3% (1 mo)<br>**Stay out**: All tenants satisfaction −3 |
| **Energy price rise** | Risk | From month 4; monthly chance 2.5%; at most once per game | cooldown 12 mo; max 1 per game | **Do an energy retrofit**: Costs ¥150,000, Energy price +8%, Energy retrofit done (energy −12%) (No energy retrofit yet)<br>**Adjust HVAC and lighting hours**: All tenants satisfaction −3, Energy use −5% (12 mo), Energy price +8%<br>**Accept the rise**: Energy price +8% |
| **Staff turnover** | Risk | Only when a department’s coverage < 85% and it has more than 2 people; monthly chance 15% | cooldown 3 mo | **Give this department an 8% raise**: Affected department salaries +8%<br>**Hire replacements now**: Costs ¥12,000<br>**Do not replace them**: Affected department headcount −2 |
| **Extreme weather** | Risk | Months 1 / 2 / 7 / 8 / 12 only; monthly chance 10% | cooldown 2 mo | **Open a warm / cool rest area**: Costs ¥10,000, Reputation +4, Footfall +2% (1 mo)<br>**Business as usual**: Footfall −6% (1 mo), Energy use +6% (1 mo) |
| **Community event** | Opportunity | Monthly chance 5% | cooldown 3 mo | **Host it and provide materials**: Costs ¥12,000, Reputation +5, Footfall +3% (1 mo)<br>**Provide the space only**: Reputation +2, Cleanliness −2<br>**Decline**: Reputation −1 |
| **Unlicensed vendors** | Risk | Monthly chance = 3% + 15% × (1 − safety index / 100)² | cooldown 2 mo | **Clear them with city officers**: Costs ¥6,000, Safety index +3<br>**Turn it into a regulated weekend market**: Costs ¥20,000, Reputation +2, Footfall +2% (2 mo)<br>**Ignore it**: Reputation −3, All tenants satisfaction −4 |
| **Campaign crowd surge** | Risk | Only when themed-event spend ≥ 30000 CNY or last month was crowded; monthly chance = 3.5% × themed spend / 50000 + 8% per 0.1 of crowding | cooldown 1 mo | **Limit entry in batches**: Costs ¥20,000, Safety index +4, Footfall −5% (1 mo)<br>**Ask the police for help and add guards**: Costs ¥45,000, Reputation +1, Safety index +8<br>**Carry on as planned**: Footfall +3% (1 mo), 35% chance: Costs ¥180,000 (partly insured), Reputation −12, All tenants satisfaction −4, Security incidents +1 (lowers the safety score) |
| **Major accident** | Risk | Not part of the normal draw; checked separately every month: chance = 0.04% × e^(2 × (1 − fire systems / 100)) × e^(1.6 × (1 − safety index / 100)) × dining and crowding factors. If fire systems < 40 or safety index < 50 at the time, it counts as negligence and the game ends at once | checked separately each month | **Handle it openly and take full care of the victims**: Costs ¥100,000, Reputation +10<br>**Follow legal procedure and keep a low profile**: Costs ¥30,000, Reputation −5 |

<!-- /gen:events -->

## 12. Score and endings

```
overall score = 0.3 × profit + 0.2 × occupancy + 0.15 × footfall + 0.15 × tenant satisfaction + 0.1 × safety record + 0.1 × reputation
```

Each part is 0–100, mapped linearly from game-long averages so far (clipped at both ends):

| Part | 0 points | 100 points |
|---|---|---|
| Profit (cumulative net profit) | −2,000,000 × months played / 36 | difficulty profit target × months played / 36 (standard 5,000,000) |
| Occupancy (by area, monthly average) | 50% | 95% |
| Footfall index (monthly average) | 0.7 | 1.3 |
| Tenant satisfaction (monthly average) | 35 | 85 |
| Reputation (monthly average) | 25 | 85 |
| Safety record | `0.5 × average safety index + 0.5 × max(0, 100 − 5 × security incidents − 12 × failed inspections − 35 × major accidents)` | |

- Grades: S ≥ 88, A ≥ 76, B ≥ 60, C ≥ 45, otherwise D.
- Passing: complete the 36 months with a score ≥ 60 and a cumulative net profit ≥ 0. With a cumulative loss the game does not pass and the grade is capped at C.
- Ending early (bankruptcy, a major accident ruled as negligence) is always grade F.

## 13. Difficulty and start options (generated)

At the start the player also picks a cash multiplier (tight ×0.7 / normal ×1 / generous ×1.4), the catchment footfall (quiet ×0.88 / average ×1 / busy ×1.12) and an optional seed.

<!-- gen:difficulty -->

| Parameter | Easy | Standard | Hard |
|---|---|---|---|
| Starting cash | ¥3,600,000 | ¥3,000,000 | ¥2,600,000 |
| Owner fixed fee / month | ¥385,000 | ¥400,000 | ¥415,000 |
| Willingness-to-pay multiplier | 1.06 | 1 | 0.97 |
| Sales multiplier | 1.04 | 1 | 0.96 |
| Bad event multiplier | 0.75 | 1 | 1.3 |
| Good event multiplier | 1.2 | 1 | 0.85 |
| Major accident multiplier | 0.7 | 1 | 1.35 |
| Starting equipment condition | 70 ~ 90 | 58 ~ 82 | 45 ~ 72 |
| Starting occupancy (units) | 72% | 62% | 56% |
| Anchors at start | 2 | 1 | 1 |
| Starting reputation | 58 | 50 | 42 |
| Starting competition | 0% | 0% | 4% |
| Loan limit | ¥3,000,000 | ¥2,000,000 | ¥1,500,000 |
| Annual loan rate | 4.8% | 6% | 7.2% |
| Cost multiplier (overhauls, overhead, event costs) | 0.95 | 1 | 1.06 |
| Profit for full marks (36-month total) | ¥7,000,000 | ¥5,000,000 | ¥3,500,000 |

<!-- /gen:difficulty -->

Starting tenants: anchors first by difficulty (in the order B1-01, 3F-01, 2F-01), then random standard shops until the starting occupancy (by unit count) is reached; their rents are 88%–102% of the reference, 3–26 months remain on the lease (anchors 12–30), satisfaction 48–72.

## 14. General parameter table (generated)

The suggested range is the "sane interval" that a unit test checks: if a change takes a parameter outside it, `npm test` reports it.

<!-- gen:params -->

**Game**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Months per game | `game.months` | 36 | 12 ~ 60 | months |
| Max events per month | `game.maxEventsPerMonth` | 3 | 1 ~ 5 | count |
| Passing score | `game.passScore` | 60 | 40 ~ 80 | points |

**Leasing and leases**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Deposit (months of rent) | `leasing.depositMonths` | 2 | 0 ~ 6 | months |
| Width of the deal-chance curve | `leasing.spread` | 0.1 | 0.03 ~ 0.3 | factor |
| Spread of willingness to pay σ | `leasing.wtpNoise` | 0.08 | 0 ~ 0.2 | factor |
| Effect of quality on bargaining | `leasing.qualityRentK` | 0.2 | 0 ~ 0.5 | factor |
| Discount per 6 months off the preferred term | `leasing.leaseMismatch` | 0.03 | 0 ~ 0.1 | factor |
| Discount per rent-free month short of fit-out | `leasing.freeShortfall` | 0.06 | 0 ~ 0.2 | factor |
| Tries per prospect | `leasing.patience` | 3 | 1 ~ 6 | count |
| Leasing pool size | `leasing.poolMax` | 8 | 3 ~ 12 | count |
| Prospects in the pool at the start | `leasing.initialProspects` | 4 | 0 ~ 8 | count |
| Satisfaction at 50% renewal chance | `leasing.renewalSatMid` | 50 | 30 ~ 70 | points |
| Width of the renewal curve | `leasing.renewalSatSpread` | 9 | 3 ~ 20 | points |
| Renewal penalty per point of rent increase | `leasing.renewalChangeK` | 0.15 | 0 ~ 0.5 | per percentage point |
| Early move-out satisfaction line | `leasing.earlyExitSat` | 30 | 10 ~ 50 | points |
| Early move-out chance per month | `leasing.earlyExitChance` | 30% | 0% ~ 100% | probability |
| Termination compensation (months of rent) | `leasing.terminationMonths` | 2 | 0 ~ 6 | months |
| Refurbishment price | `leasing.refurbCostPerM2` | ¥350 | ¥100 ~ ¥1,000 | CNY/m²·mo |
| Willingness-to-pay gain per refurbishment level | `leasing.refurbWtp` | 0.08 | 0 ~ 0.2 | factor |
| Kitchen exhaust fit-out cost | `leasing.kitchenCost` | ¥150,000 | ¥50,000 ~ ¥400,000 | CNY |

**Footfall**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Base footfall | `traffic.ref` | 300,000 | 100,000 ~ 800,000 | visits/mo |
| Footfall bonus per anchor | `traffic.anchorBoost` | 0.05 | 0 ~ 0.2 | factor |
| Footfall noise σ | `traffic.noise` | 0.03 | 0 ~ 0.1 | factor |
| Sales elasticity to footfall | `traffic.salesElasticity` | 0.9 | 0.3 ~ 1.5 | factor |
| Share of shoppers who drive | `traffic.parkingShare` | 0.06 | 0 ~ 0.3 | factor |
| Parking fee per car | `traffic.parkingFee` | ¥5 | ¥0 ~ ¥20 | CNY |
| Crowding threshold (footfall index) | `traffic.crowdThreshold` | 1.25 | 1 ~ 2 | factor |
| Effect of crowding on the safety target | `traffic.crowdSecurityK` | 0.6 | 0 ~ 2 | factor |

**Tenant satisfaction and reputation**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Satisfaction baseline | `tenants.satBase` | 55 | 30 ~ 70 | points |
| Effect of rent burden on satisfaction | `tenants.burdenK` | 45 | 10 ~ 80 | points |
| Monthly move of satisfaction toward target | `tenants.smoothing` | 0.4 | 0.1 ~ 1 | factor |
| Monthly move of reputation toward target | `reputation.smoothing` | 0.15 | 0.05 ~ 0.5 | factor |
| Reputation target offset | `reputation.offset` | −20 | −40 ~ 10 | points |

**Staff**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Productivity gain per training level | `staff.skillBonus` | 0.1 | 0 ~ 0.3 | factor |
| Training cost per person | `staff.trainCostPerHead` | ¥1,200 | ¥0 ~ ¥5,000 | CNY |
| Hiring cost (months of salary) | `staff.hireFeeMonths` | 0.5 | 0 ~ 2 | months |
| Severance (months of salary) | `staff.severanceMonths` | 1 | 0 ~ 3 | months |
| Monthly move of service indices toward target | `staff.indexSmoothing` | 0.5 | 0.1 ~ 1 | factor |

**Equipment and energy**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Wear multiplier with routine maintenance | `equipment.routineWearMul` | 0.35 | 0.1 ~ 1 | factor |
| Breakdown chance factor | `equipment.breakK` | 0.5 | 0.1 ~ 1 | factor |
| Common-area energy price | `energy.perM2` | ¥14 | ¥3 ~ ¥20 | CNY/m²·mo |
| Energy retrofit cost | `energy.retrofitCost` | ¥180,000 | ¥50,000 ~ ¥500,000 | CNY |
| Energy saved by the retrofit | `energy.retrofitSaving` | 0.12 | 0 ~ 0.3 | factor |

**Marketing**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Marketing fatigue decay | `marketing.fatigueDecay` | 0.6 | 0 ~ 0.9 | factor |
| Marketing fatigue build-up | `marketing.fatigueGain` | 0.45 | 0 ~ 1 | factor |
| Carry-over of last month’s marketing | `marketing.carryover` | 0.3 | 0 ~ 0.6 | factor |

**Finance**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Service charge rate | `finance.mgmtFeePerM2` | ¥22 | ¥0 ~ ¥60 | CNY/m²·mo |
| Monthly overhead | `finance.overhead` | ¥120,000 | ¥0 ~ ¥200,000 | CNY |
| Emergency loan fee | `finance.emergencyFee` | 0.02 | 0 ~ 0.1 | factor |
| Owner share of rent income | `finance.ownerShare` | 0.25 | 0 ~ 0.5 | factor |

**Safety and compliance**

| Parameter | Path | Value | Suggested range | Unit |
|---|---|---|---|---|
| Chance of a quarter-end inspection | `safety.inspection.chance` | 60% | 0% ~ 100% | probability |
| Score at 50% pass chance | `safety.inspection.mid` | 58 | 40 ~ 80 | points |
| Fine for a failed inspection | `safety.inspection.fine` | ¥50,000 | ¥0 ~ ¥300,000 | CNY |
| Rectification deadline | `safety.inspection.deadline` | 2 | 1 ~ 6 | months |
| Rectification line (fire systems) | `safety.inspection.fixThreshold` | 70 | 50 ~ 90 | points |
| Fine for overdue rectification | `safety.inspection.lateFine` | ¥150,000 | ¥0 ~ ¥500,000 | CNY |
| Base monthly major accident chance | `safety.accident.base` | 0.04% | 0% ~ 0.5% | probability |
| Negligence line: fire systems | `safety.accident.negligenceFire` | 40 | 0 ~ 70 | points |
| Negligence line: safety index | `safety.accident.negligenceSecurity` | 50 | 0 ~ 70 | points |
| Accident compensation and repairs | `safety.accident.cost` | ¥600,000 | ¥100,000 ~ ¥3,000,000 | CNY |
| Accident fine (not insured) | `safety.accident.fine` | ¥200,000 | ¥0 ~ ¥1,000,000 | CNY |
| Effect of crowding on accident chance | `safety.accident.crowdK` | 2 | 0 ~ 5 | factor |

<!-- /gen:params -->

## 15. Balance approach and results

Design intent:

- **Balanced management passes**: slightly more staff than needed, maintenance on time, extra marketing only on holidays, rents offered at about a 75% chance of a deal. Safety and service stay above 80, satisfaction and renewals stay high, vacancies fill within a year, and from the second year the mall makes money every month.
- **Cost-cutting only suffers**: with staff at 60% of the need, safety, cleanliness and service drift toward targets in the 60s; with all maintenance deferred, breakdowns and equipment penalties pile up and fire inspections fail, leading to partial closures. Footfall and reputation fall together, tenant sales drop, satisfaction is low, move-outs and vanishing tenants increase, and most games end with a loss or bankruptcy.
- **Aggressive marketing is risky**: marketing has diminishing returns and sustained heavy spend builds fatigue, so most of the money does not come back; once footfall passes the 1.25 crowding line the safety target drops and burglaries, disputes, campaign crowd surges and accidents become likelier; without insurance one accident costs 800,000 CNY. The result: high footfall and reputation scores but volatile profit and more losing (non-passing) games than balanced play.
- **Conservative management is safe but thin**: full insurance, plenty of staff, frequent self-checks and training, low rents: the best safety record, but high costs and low rent income hold the profit score back.

The four test strategies (`tools/strategies.js`, using only actions a player can take):

| Strategy | Leasing | Staff and equipment | Marketing and insurance | Money |
|---|---|---|---|---|
| Conservative | offers at about an 85% chance, anchors preferred while fewer than 3 | staff = need × 1.15; routine maintenance everywhere, overhaul below 55 (fire below 60); self-check every quarter-end month; training to level 3 when cash > 1M | online 10k/mo; full cover | borrow when forecast month-end cash < 200k, repay above 1.2M |
| Aggressive marketing | offers at about a 55% chance with 8% turnover rent; renewals always +10% | staff = need × 0.95; routine maintenance, overhaul only below 35 or when ordered to rectify | online 80k + themed 120k + member 40k every month; no insurance | draws the full loan limit at once |
| Cost-cutting only | offers at about a 75% chance; renewals unchanged | staff = need × 0.6; all maintenance deferred, fire systems fixed only when ordered to rectify or closed | no marketing, no insurance; cheapest event option | no loans |
| Balanced | offers at about a 75% chance, anchors preferred while fewer than 2; renewals +5% / 0 / −5% by satisfaction | staff = need × 1.05; routine maintenance, overhaul below 45 (fire below 55 or under rectification); self-check in quarter-end months when the pass chance < 90%; training to level 2 when cash > 1.2M; refurbish a vacant shop when cash > 2M | online 20–40k; themed 40k on holidays; basic cover | borrow when forecast month-end cash < 400k, repay above 1.6M |

Event options are chosen by expected utility with per-strategy weights (cash, reputation, footfall, safety, ...).

To reproduce: `node tools/balance.js --games 200` (standard difficulty, seeds balance-0 … balance-199, the same seeds for all strategies). Also `--difficulty easy|hard`, `--seed`, `--markdown zh|en`, `--json`.

Results (standard difficulty, 200 games per strategy, generated):

<!-- gen:balance -->

| Strategy | Pass rate | Avg score | Score SD | Bankrupt | Safety disaster |
|---|---|---|---|---|---|
| Conservative | 88% | 76.7 | 7.1 | 0% | 0% |
| Aggressive marketing | 82% | 76.9 | 7.7 | 0% | 0% |
| Cost-cutting only | 1% | 20.1 | 10.7 | 47% | 1% |
| Balanced | 99% | 82.0 | 6.2 | 0% | 0% |

| Strategy | Score P10/P50/P90 | Cumulative profit (10k CNY) | Avg occupancy | Avg footfall index | Avg safety index | Final reputation | Incidents / game | Failed inspections / game |
|---|---|---|---|---|---|---|---|---|
| Conservative | 67.0 / 77.6 / 86.0 | -18 / 241 / 485 | 96% / 98% / 99% | 1.01 / 1.10 / 1.18 | 86.9 / 88.9 / 91.2 | 68.9 / 72.5 / 77.5 | 0.8 | 0.09 |
| Aggressive marketing | 65.9 / 77.8 / 87.2 | -72 / 185 / 393 | 93% / 97% / 99% | 1.17 / 1.27 / 1.36 | 73.8 / 76.2 / 78.4 | 72.3 / 76.2 / 80.7 | 1.5 | 0.40 |
| Cost-cutting only | 11.4 / 16.1 / 35.6 | -426 / -346 / 96 | 57% / 65% / 77% | 0.54 / 0.60 / 0.66 | 63.4 / 64.6 / 65.6 | 12.1 / 24.6 / 32.9 | 3.1 | 1.59 |
| Balanced | 72.8 / 83.8 / 88.7 | 123 / 393 / 655 | 96% / 98% / 99% | 1.05 / 1.14 / 1.22 | 82.7 / 84.6 / 86.5 | 68.2 / 72.1 / 76.6 | 0.9 | 0.20 |

<!-- /gen:balance -->

Reading: balanced play has the highest pass rate (99%) and average score (82.0), and even its P10 cumulative profit is positive; cost-cutting has by far the lowest footfall index (about 0.60) and safety index (about 65), the most failed inspections and incidents, nearly half (47%) of its games end in bankruptcy and it almost never passes; aggressive marketing has the highest footfall and reputation, but its P10 cumulative profit is −720k CNY (the lowest apart from cost-cutting), its score standard deviation of 7.7 is the largest of the three non-cost-cutting strategies, and its 82% pass rate is clearly below balanced; conservative play has the best safety index but thin profits and passes 88%. `test/balance.test.js` checks these qualitative claims on a small fixed-seed sample (16 games per strategy), so a balance change that breaks them fails the tests.

Reference results for easy and hard (100 games each, `--games 100 --difficulty easy|hard`): on easy, balanced, conservative and aggressive all pass 100% and cost-cutting 7%; on hard, balanced passes 41%, conservative 19%, aggressive marketing 9% (10% bankrupt) and cost-cutting 0% (99% bankrupt).

## 16. Reproducibility and saves

- Random numbers: cyrb128 hashes a string into a 128-bit seed and sfc32 generates the sequence (`js/core/rng.js`). Saves do not store a random cursor; instead independent sub-streams are derived from (seed, purpose, month, …): settlement `(seed, 'month', month)`, each event's draw `(seed, 'm', month, 'ev', event id)`, the leasing pool `(seed, 'prospects', month)`, each negotiation `(seed, 'nego', month, unit, prospect, attempt)`, event branches `(seed, 'event', event number, option)`. Same seed + same decisions → same result, and the order in which buttons are pressed within a month does not change the other random outcomes.
- Save format (`js/core/save.js`): `{ app, kind, version, savedAt, balanceVersion, summary, checksum, state }`. `checksum` is the first 64 bits of the cyrb128 hash of the state JSON. Import checks, in order: JSON → envelope → version (newer than supported is rejected) → migration (`MIGRATIONS[v]` upgrades version v to v+1) → field-by-field validation (missing fields, types, ranges, consistency) → checksum. Any failure gives a reason and the field path and leaves the current game untouched. Version 0 is the draft format from development; its migration fills `cumNet` / `loss` in the ending and fixes pending event months.
