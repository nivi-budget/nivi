# The example plans

What a new budget can start with (SPEC U32 to U34). The plans are data in
`app/client/src/exampleplan.ts`; this page says where the amounts come from and how to
change them. They are examples to change, not advice, and no statistic says that a
household should spend like this.

Each plan is one family of four that rents, with a car and two children at school. It is
a plan only: categories, amounts and listed items, and example accounts (below). No purchases or income. The
amounts are our own round figures, held against the sources below.

| A month | India (big city) | United States | Europe |
| --- | ---: | ---: | ---: |
| Home | ₹35,000 | $1,920 | €1,340 |
| House help | ₹6,500 | | |
| Bills | ₹6,350 | $550 | €305 |
| Food | ₹19,000 | $1,250 | €920 |
| Transport, with the car | ₹19,500 | $905 | €640 |
| Children | ₹23,000 | $787 | €405 |
| Health and care | ₹5,000 | $297 | €145 |
| Shopping | ₹3,500 | $195 | €185 |
| Fun, travel, festivals, gifts | ₹6,333 | $462 | €417 |
| Together | ₹1,24,183 | $6,365 | €4,357 |

What comes once a year (Festivals, Travel, Clothes, Gifts, school supplies) is planned for
the year and set aside as a twelfth.

## What the family owns and owes

| | India | United States | Europe |
| --- | ---: | ---: | ---: |
| Everyday and savings accounts | ₹1,00,000 | $25,000 | €18,000 |
| Funds and retirement | ₹18,00,000 | $145,000 | €50,000 |
| House | ₹50,00,000 | $400,000 | €320,000 |
| Mortgage | | -$280,000 | -€210,000 |
| Car | ₹10,00,000 | $25,000 | €18,000 |
| Gold jewelry | ₹10,00,000 | | |
| Together | ₹89,00,000 | $315,000 | €196,000 |

Round values to change, not statistics: India's come from the owner, the others are our own.
Whoever answers "rent" gets no house and no mortgage, whoever has no car gets none. An
account counts as an example only while its name and value are as the plan put them.

## Sources, read on 2026-12-28

- **India:** family budgets for Mumbai and Delhi in Square Yards' guides of 2026
  (squareyards.com/blog/cost-of-living-in-mumbai and `...-in-delhi`); school, maid and cook in
  Delhi from assureshift.in. Festivals: LocalCircles' survey of 2026, about ₹20,000 a
  household. The national survey (HCES 2023-24) covers all incomes, far below a middle-class
  family in a big city, so it only served to find missing categories. The car loan, milk and
  the smaller items are our own estimates.
- **United States:** Consumer Expenditure Survey 2025, Bureau of Labor Statistics
  (bls.gov/news.release/cesan.htm): $81,905 a year for an average household of any size,
  pensions and insurance included, which this plan leaves out.
- **Europe:** Germany, couples with children, 2025: €4,667 a month (Destatis, LWR). The
  statistic counts a rent for people who own their home, so its housing is higher. One plan
  for all of Europe, in EUR and GBP with the same figures.

## Changing one

Change `exampleplan.ts` and the totals in its test; the saving test compares the sheet with
it. A country needs a plan of its own only when its amounts or habits really differ. Amounts
are never converted from another currency: a country without a plan starts with categories only.
