# Balance: 10008 simulated games

Engine only (the same rules the castle and the contract run), free to rerun: `cd app && node --experimental-strip-types tools/balance.ts 10000`.

**Keepers 47.9%, Hollow 52.1%** over 10008 games; 4.3 days a game; 0.69 daytime strikes (dagger or poison) a game.

| Guests | Keepers win | Hollow win | Days | Daytime strikes |
|---|---|---|---|---|
| 7 | 49.2% | 50.8% | 3.6 | 0.21 |
| 8 | 50.6% | 49.4% | 3.5 | 0.18 |
| 9 | 52.4% | 47.6% | 3.4 | 0.17 |
| 10 | 51.1% | 48.9% | 4.1 | 0.61 |
| 11 | 46.9% | 53.1% | 4.5 | 0.75 |
| 12 | 42.7% | 57.3% | 4.2 | 0.71 |
| 13 | 48.3% | 51.7% | 4.6 | 1.12 |
| 14 | 45.6% | 54.4% | 5.5 | 1.24 |
| 15 | 44.4% | 55.6% | 5.2 | 1.22 |

## No fixed strategy wins

Your seat locked to one strategy, 10008 games each across 7 to 15 guests. A strategy that kept winning would be a hole in the rules.
The scripted seat only chalks and picks a victim: it does no room tasks and builds no alibi, so it trails the reference row. Read the rows against each other, and against the reference.

| You are | Your strategy | You win |
|---|---|---|
| Keeper | *reference: plays like the bots* | 49.6% |
| Keeper | random slate | 37.6% |
| Keeper | never chalks | 30.4% |
| Keeper | follows the loudest accusation | 40.2% |
| Hollow | *reference: plays like the bots* | 51.0% |
| Hollow | random slate | 18.3% |
| Hollow | never chalks | 7.5% |
| Hollow | joins the loudest accusation | 36.5% |
| Hollow | kills whoever suspects them most | 18.9% |
