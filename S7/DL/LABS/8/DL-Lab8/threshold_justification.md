# Accept / rewrite threshold of the in-game verifier

![Threshold curve](threshold_curve.png)

**Rule.** (Model: `game_verifier_lenet5.keras`, LeNet-5 trained with batch 128, Adam, step decay, no L2/dropout — 99.04 % MNIST test accuracy.) The digit-collection game runs the Part I LeNet-5 (5×5 convolutions, 44,426 parameters) in the player's browser. A drawing for target digit *t* is **accepted if P(t) ≥ 8 %**. Otherwise the player is asked to rewrite it, and the target stays the same. The server applies the same rule to every saved sample.

**Data used to choose it.** The threshold is evaluated on the game's own data (3,742 phone drawings from 29 players), not on MNIST. Only the game data has the stroke styles and the mistakes the rule has to handle.
- *Genuine digits* (n = 3,675): the accepted samples, plus the 11 rejected drawings that, on inspection, were valid digits of the target.
- *Real wrong drawings* (n = 61): rejected attempts hand-labelled as another digit, several digits, or a scribble. Another 6 were too ambiguous and were excluded.
- *Simulated wrong digits* (n = 32,976): every genuine drawing offered as each of the 9 other targets. This is an upper bound, because the few mislabelled samples in the database count against the rule.

| τ | Genuine asked to rewrite | Real wrong accepted | Simulated wrong accepted | MNIST test rejected |
|---|---|---|---|---|
| 1 % | 1.7 % | 16.4 % | 4.7 % | 0.08 % |
| 3 % | 2.6 % | 3.3 % | 3.3 % | 0.17 % |
| 5 % | 3.4 % | 1.6 % | 2.7 % | 0.27 % |
| **8 %** | **4.1 %** | **1.6 % (1 / 61)** | **2.3 %** | **0.34 %** |
| 15 % | 5.2 % | 0 % | 1.8 % | 0.48 % |
| 25 % | 6.3 % | 0 % | 1.3 % | 0.59 % |
| 50 % | 8.7 % | 0 % | 0.8 % | 1.02 % |

**Justification.**
1. Below about 3 %, scribbles and wrong digits get through: 16 % of the real wrong drawings are accepted at τ = 1 %. Those samples would become mislabelled training data.
2. Above about 10 %, honest players are asked to rewrite more and more often (6.3 % of genuine digits at 25 %, 8.7 % at 50 %). Almost no extra wrong drawings are caught, because only one of the 61 survives τ = 8 % anyway.
3. Youden's J (1 − rewrite rate − real-wrong acceptance) is flat at 0.94–0.95 for τ between 3 % and 15 %. Within that range, 8 % is the generous choice: about 96 % of genuine handwriting passes on the first attempt.
4. 8 % is meaningful for a 10-class softmax. A drawing the model knows nothing about gives each class about 10 %, while a clean drawing of another digit gives the target almost 0 %. So P(t) ≥ 8 % means the model genuinely considers *t* a plausible reading. That lets unusual styles (a 1 with a flag, an open 4) pass while clear substitutions are rejected.
5. The choice is stable across players. Splitting the players into two disjoint halves gives rewrite rates of 5.9 % and 3.6 % and real-wrong acceptance of 2.9 % and 0 % at τ = 8 %.
6. On MNIST only 0.34 % of test digits would be rejected, against 4.1 % for game drawings. This gap is the paper-scan vs phone-drawing domain shift studied in Part II. It is also why the threshold was set on game data rather than MNIST.

**Limitations.** The accepted samples were collected under the previous verifier, which used the same 8 % bar. Genuine digits that model rejected are therefore under-represented, and the 78 rejected drawings only partly cover that gap. The real-wrong set is small (61). Low-confidence accepted samples are still sent to the admin review queue, so the rare wrong acceptance is caught by a human.
