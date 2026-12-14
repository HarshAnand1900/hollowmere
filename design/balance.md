# Balance: 10008 simulated games

Engine only (the same rules the castle and the contract run), free to rerun: `cd app && node --experimental-strip-types tools/balance.ts 10000`.

**Keepers 49.1%, Hollow 50.9%** over 10008 games; 3.5 days a game; 0.78 daytime strikes (dagger or poison) a game.

| Guests | Keepers win | Hollow win | Days | Daytime strikes | Night one kills | Ended by the task bar |
|---|---|---|---|---|---|---|
| 7 | 45.1% | 54.9% | 2.3 | 0.22 | 68.0% | 37.3% |
| 8 | 47.5% | 52.5% | 3.0 | 0.39 | 65.5% | 14.2% |
| 9 | 54.1% | 45.9% | 3.4 | 0.51 | 86.5% | 0.0% |
| 10 | 48.3% | 51.7% | 2.6 | 0.51 | 85.6% | 47.8% |
| 11 | 44.2% | 55.8% | 3.9 | 0.97 | 51.9% | 24.3% |
| 12 | 54.0% | 46.0% | 4.3 | 1.01 | 79.4% | 16.8% |
| 13 | 46.8% | 53.2% | 3.3 | 1.01 | 66.7% | 46.7% |
| 14 | 51.3% | 48.7% | 3.8 | 1.10 | 85.3% | 50.6% |
| 15 | 50.8% | 49.2% | 5.2 | 1.31 | 58.9% | 18.4% |

## No fixed strategy wins

Your seat locked to one strategy, 10008 games each across 7 to 15 guests. A strategy that kept winning would be a hole in the rules.
The scripted seat only chalks and picks a victim: it does no room tasks and builds no alibi, so it trails the reference row. Read the rows against each other, and against the reference.

| You are | Your strategy | You win |
|---|---|---|
| Keeper | *reference: plays like the bots* | 47.9% |
| Keeper | random slate | 38.7% |
| Keeper | never chalks | 32.3% |
| Keeper | follows the loudest accusation | 38.9% |
| Hollow | *reference: plays like the bots* | 51.1% |
| Hollow | random slate | 11.5% |
| Hollow | never chalks | 6.7% |
| Hollow | joins the loudest accusation | 23.9% |
| Hollow | kills whoever suspects them most | 12.8% |
