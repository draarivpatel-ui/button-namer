# Version 2, rules written before any training
Version 1's results are in `docs/results`. Its test families and test sites are open now: they may be studied and trained on, and are never called a test again.

## Sealed icon families
- Able to be drawn: the families that met version 1's rule (user interface sets, at least 150 action icons, at least 45 different actions, not one of the four families real sites use most), minus every family version 1 held out.
- Draw: sort by size, then by name, shuffle with Python's `random.Random(20261231)`, take the first 10. No swapping afterwards.
- All sets of a family (forks, styles, same author) are out together. Their icons are not trained on, not looked at and not used for any choice. Training icons, unlabelled extras and crawled pictures with nearly the same drawing (cosine 0.985 on 16 by 16) as a sealed action icon are removed from training as well.
- Version 1's network, teachers and name cleaning saw these families, so none of them is used. Everything is trained again from zero, or from public image models that were not trained by us.
- **Gate, unchanged: 85%.** Best answer over all 98 actions and "not sure", every action icon counts once, "not sure" is wrong. Scored as in version 1, so a sealed icon also leaves the test when the full pool of the other families holds nearly the same drawing, although that drawing is no longer trained on. The score with those near copies kept is printed too.
- Printed next to it: best answer among the 98 actions only, and how often it is right when the icon rule lets it speak (threshold chosen on validation families for 95%) with the share it speaks on.
- The name table `src/actions.js` keeps its icon names, so both versions are measured by the same labels.

## Sealed websites
- 1,300 sites drawn with the seed 20261231 from the same public top list, same filter, none of them in version 1's list. Two of three at desktop size, one of three at phone size. Same crawl manners. At least 400 must open. If fewer do, more sites are taken from the same draw, in order.
- The 300 reserve sites of version 1, never visited, are for timing only.
- Scored as in `docs/DEFINITIONS.md`. Labels that fit no row and at least 200 controls without a name are read before any guess is seen, by the AI tool that builds this, not by a person.
- **Goal, unchanged: 95% right.** The speaking threshold is chosen on opened sites for 96.5%, for all names together and for names that are not social links, and phone pages are looked at on their own.

## One run
Both tests run once, after every file that counts was frozen. The result is reported as it comes. There is no version 3.

## Added on 30 December, 9:38 PM, before any sealed icon or site was opened
Reason: an outside check of the code by another AI model. The goals, the labels of the goals and the sealed sets are unchanged.
- **Whole icons.** 85% of 2,087 is 1,774 icons. 1,773 is a miss, whatever the rounded percentage says. An icon that cannot be drawn or a site record that is missing makes the run fail, it does not make the test smaller.
- **Strict reading.** The first rule for real sites lets some wrong names pass, for example App Store for a link labelled Apple Podcasts, or Shopping cart for "sleeping bag". `tools/strict.mjs` is a second reading that only takes "right" away: the label must say the very thing we said, rows that share a drawing do not help, another brand's name never counts. Both are printed. The first rule decides the goal as promised before. **The number used in public is the strict one.** The speaking rule is learned on the strict reading.
- **The browser's name is the truth, also when there is none.** Names the browser ignored or did not tell are counted apart and never filled from our own reading. The count as version 1 made it is printed next to it.
- **Pages reached twice.** Sites that end on the same page are one group when the speaking rule is learned. In the sealed run a line without repeated pages, and without pages an older site led to, is printed next to the main one.
- **The "not sure" offset** is chosen once on part 1 with the exported file: 0 to 2 in steps of 0.25, icons that are none of our actions may get an action at most 5 points more often than at 0, then the most action icons right, ties to the smaller offset.
- **Part 1** (version 1's validation families) is the only icon set used for choosing. Part 3 is trained on.
- **After the one run, a note about labels.** 300 of the 2,087 sealed action icons are drawn with the seed 20261231, hits and misses mixed. A judge who sees only the picture and the label, no guess and no result, marks each label right, double or wrong. The shares are printed next to the score. They never replace it, and no label is changed.
- Causes found by looking at misses only (reviews of version 1's 448 misses) are never used to correct version 1's numbers.

## Which network ships (written on 31 December, 1:05 AM)

Written while the larger networks were still at step 13,000 of 100,000. Known at this point: the part 1 scores of `mac1`, `cloud1` and `cloud2act`, and the training loss (no score) of `tiny2` and `big2`. The limit of about 100 KB was raised to 300 KB because size was found to hold the small networks back.

- **Who takes part.** `mac1`, `cloud1`, `cloud2act` (old recipe, done), `tiny2` (about 98 KB), `big2` (about 178 KB) and `big3` (widths 40, 88, 176, 344, about 296 KB). The last three use one recipe: 100,000 steps, seed 7, rounding from step 60,000 on, batch norm averages made again from the network's own weights. Only the finished last step counts, never an earlier save. No other network is trained.
- **The score.** The exported 4 bit file, run by the product's own JavaScript, with its own "not sure" offset from the offset rule (0 to 2), counted by the 85% goal's rule on part 1 (1,740 icons): right action as best answer, "not sure" counts as wrong.
- **Size.** 300,000 bytes at most.
- **Speed.** Naming all buttons of a normal page takes under 50 ms on an Apple M1 laptop. A normal page has as many small picture buttons, named or not, as the median opened page (version 1's validation and test sites). All of them are put on a page without names, and the built script runs in headless Chrome. The number is the median of 20 fresh pages of all the work the script does. The 95th percentile page is measured and printed too, but has no limit. A network over the limit is out.
- **Added at 1:15 AM, still before any score of the larger ones.** First timings showed that every size was over the limit, also the 98 KB one, because the runner was slow. It was rewritten: the same sums, in a small WebAssembly core, with plain JavaScript as the second way. The limit counts for the way the extension runs, with the core. The pasted script always runs without it (a strict page would refuse the core and report that to its own server) and is measured and printed too. The laptop is shared, so the times that count are taken when its load is under 4.
- **The choice.** The highest score wins. If a smaller file is less than 0.5 points behind the highest score (8 icons or fewer), the smallest such file wins.
- Numbers on websites and the forced score are printed for all, but do not choose.
- After that comes the freeze and one sealed run. There is no second try, whatever it says. The page and the README name the real size and the reason for it.
