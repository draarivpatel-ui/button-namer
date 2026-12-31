# Definitions, written before any result

## The picture the model sees
One 32 by 32 map of ink (version 1; the network that ships, version 2, sees 64 by 64). Colour, size, padding, light on dark and a coloured plate behind the symbol are removed first by `src/mask.js`. Training pictures, crawled buttons and the shipped extension all go through the same code.

## Icon test (unseen icon sets)
- Label: the icon's own name, through the written table in `src/actions.js`. Names that only partly match a row ("calendar x", "file lock") are unclear and are left out of training and tests.
- Families: a set, its styles, forks and other sets by the same author are one family. Sets that share over 20% of their non trivial drawings are joined too. Whole families are held out, picked with a fixed seed. Font Awesome, Material, Lucide and Bootstrap always stay in training because real sites use them most, so they are never in the test.
- Near duplicates: a held-out icon is removed when any training icon (or an earlier held-out one) has nearly the same drawing (cosine of the 16 by 16 pictures at least 0.985).
- **Gate (target 85%)**: on action icons from held-out test families, near duplicates removed, the model's single best answer among all actions AND "not sure" equals the icon's action. "Not sure" counts as wrong. No threshold, every icon counts once.
- Also reported: the same with near duplicates kept, the average per family, and how often a "not sure" icon gets a name.

## Real site test
- A control counts when it is a visible button or link, shows a small picture and no visible text, and has a name from the site (`aria-label`, `aria-labelledby`, `title`, hidden text, `alt` or an SVG title). That name is hidden from every method.
- Same picture and same label on one site count once.
- **Right**: the site's label contains words of the guessed action, or of an action listed in that row's `also` column. "Home" is also right when the link goes to the site's own front page.
- **Wrong**: everything else, including labels that fit no row. Labels that fit no row are read by hand before any prediction is looked at, and only words with the same meaning are accepted (`docs/hand-labels.json`).
- A label that names one side of a switch ("Exit full screen") makes the other side wrong, also through a row that shares its drawing.
- The browser's own accessibility name is the truth. Where our reader saw a name and Chrome did not, the control counts as unnamed and as left alone. Where Chrome saw a name and our reader did not, it is counted and reported as a missed name.
- **Precision**: right / controls where it spoke. **Coverage**: controls where it spoke / all counted controls that could be drawn or read. Controls the code cannot see are counted and reported separately.
- Non English pages are kept but reported apart. The main numbers are pages whose `lang` is English or missing, and labels written in Latin letters (added 30 December after looking at validation sites only, because Korean labels turned up on pages marked English).
- A label without any letter or digit ("❮") is not usable truth and is left out (added the same way).
- Social links (Facebook, YouTube and so on) are named by the baseline from the link target. Logos are "not sure" for the model. Results are given with and without them.
- Sites are split by a hash of the domain before they are visited: 50% training, 20% validation, 30% test. The weights that join words and drawing, and the thresholds, are learned on validation only (aim 96% overall and 95% without social links, judged on sites left out of each learning round). So validation numbers from the shipped weights are seen data; only the test part is a fair result. The test part is opened once, after the freeze.

## Baseline
Reads class names, ids, `<use href>`, file names and link targets of the control and what is inside it. It never reads `aria-label`, `title`, `alt`, hidden text or tooltip attributes.
