# Balance: 10008 simulated games

Engine only (the same rules the castle and the contract run), free to rerun: `cd app && node --experimental-strip-types tools/balance.ts 10000`.

**Keepers 49.0%, Hollow 51.0%** over 10008 games; 3.6 days a game; 0.78 daytime strikes (dagger or poison) a game.

| Guests | Keepers win | Hollow win | Days | Daytime strikes | Night one kills | Ended by the task bar |
|---|---|---|---|---|---|---|
| 7 | 46.7% | 53.3% | 2.3 | 0.21 | 67.6% | 39.1% |
| 8 | 47.3% | 52.7% | 3.0 | 0.45 | 66.3% | 14.3% |
| 9 | 52.6% | 47.4% | 3.4 | 0.53 | 85.1% | 0.0% |
| 10 | 47.3% | 52.7% | 2.6 | 0.55 | 83.8% | 46.9% |
| 11 | 44.2% | 55.8% | 3.9 | 0.95 | 51.7% | 27.0% |
| 12 | 51.4% | 48.6% | 4.3 | 1.00 | 77.2% | 20.0% |
| 13 | 46.0% | 54.0% | 3.3 | 0.95 | 70.0% | 45.9% |
| 14 | 53.1% | 46.9% | 3.9 | 1.07 | 87.3% | 52.0% |
| 15 | 52.5% | 47.5% | 5.3 | 1.29 | 58.9% | 20.2% |

## No fixed strategy wins

Your seat locked to one strategy, 10008 games each across 7 to 15 guests. A strategy that kept winning would be a hole in the rules.
The scripted seat only chalks and picks a victim: it does no room tasks and builds no alibi, so it trails the reference row. Read the rows against each other, and against the reference.

| You are | Your strategy | You win |
|---|---|---|
| Keeper | *reference: plays like the bots* | 48.8% |
| Keeper | random slate | 39.7% |
| Keeper | never chalks | 33.8% |
| Keeper | follows the loudest accusation | 39.9% |
| Hollow | *reference: plays like the bots* | 50.5% |
| Hollow | random slate | 11.8% |
| Hollow | never chalks | 5.8% |
| Hollow | joins the loudest accusation | 22.4% |
| Hollow | kills whoever suspects them most | 12.5% |
