# Button Namer
Many buttons on websites are only a picture, so a screen reader just says "button". Button Namer is a small Chrome extension that looks at the drawing and at the words in the page's code, and gives the button a name when it is sure. When it is not sure it says nothing.

[![A made up record shop. The list beside it shows what a screen reader would say. At first many entries only say button or link. After one press in the extension, 13 of the 20 without a name have one, and 7 are marked not sure.](clip/button-namer.gif)](clip/button-namer.mp4)

**An AI built this and checked it. No blind person has tried it yet.** If you use a screen reader, please [tell us what it got wrong](https://github.com/draarivpatel-ui/button-namer/issues/new?template=screen-reader.yml). The form asks for the page, the button, what it said and what it should say.

## Install it in Chrome
1. Download this repository with the green Code button, "Download ZIP", and unpack the file.
2. Open `chrome://extensions` and turn on Developer mode.
3. Press "Load unpacked" and choose the `extension` folder.
4. On any page press Alt+Shift+N, or open Button Namer from the extensions menu and press the button there.

It was tested in Chromium, the base of Chrome. Edge and other browsers with the same base should work too. Tick "Do this on every site" in the popup to have it always on. There is no account, no server and no machine learning library.

To look at it without installing, open `demo/index.html` and flip the switch. To use it without the extension, paste `dist/button-namer.js` into the browser console or add it to a page with a script tag. `buttonNamer.stop()` takes every name back.

## What it is for
It is a helper for the time until the owner of a site gives the button a real name. It does not replace that name. A proper `aria-label` or a visible word from the people who made the page is always better, and when there is one, this tool leaves the button alone.

## What it does to a page
- It is made to touch only buttons and links that have no name at all. When it sees a name, it leaves the control alone. The rare misses are listed below.
- It writes `aria-label` and leaves a mark, `data-button-namer`. Turning it off puts the page back as it was.
- If the site adds its own name later, the site wins.
- It watches for new buttons and works in short slices so the page stays quick.

## Results
Tested once, on 31 December 2026, after everything was frozen: 10 icon families and 1,300 websites that were set aside before training. There was no second try.

1. **The icon goal was missed.** On icon sets it never saw, when it must always answer, the network got **82.2%** right (1,715 of 2,087). The goal was 85%.
2. **The website goal was reached.** On English websites it never saw, **97.6%** of the names it gave were right (1,594 of 1,633). The goal was 95%. It spoke on 57.6% of the buttons and stayed silent on the others.
3. **Buttons with no name at all.** It named 103 of 210 and was right on **100**.

| Test | Goal | Version 1 | Version 2 |
|---|---|---|---|
| Unseen icon sets, must always answer | 85% | 81.3% (1,952 of 2,400) | **82.2%** (1,715 of 2,087) |
| Unseen icon sets, only when it is sure | none | not measured | 75.0% (81 of 108 names) |
| Unseen websites in English | 95% | 94.0% (2,696 of 2,868) | **97.6%** (1,594 of 1,633) |

The two versions were tested on different icon sets and different websites, so small differences between them mean little. Version 1's 94.0% was also counted with a looser rule.

**Icons alone.** The 10 families range from 76.1% to 98.0%. 85% would have been 1,774 icons. On the families used for choosing, the same network got 89.9%, so that number was too kind. An icon that is none of the 98 actions gets an action as best answer 8.9% of the time (451 of 5,061). When it may stay silent, it gave 108 names to all 7,148 icons, and 27 of them were wrong. Most of those icons are none of the actions, which is harder than a real page, but it shows that a drawing by itself is not a safe source of names.

**How good the icon labels are.** The labels come from the icons' file names. After the test another AI model looked at 300 of the 2,087 icons, drawn at random, and saw only picture and label. It called 252 labels right, 33 one of several fair names and 15 wrong, such as a padlock labelled "Shopping cart". The network agreed with 221 of the 252 right labels, 20 of the 33 and 2 of the 15 (`tools/label-check.mjs`). The score above counts all of them and stays 82.2%. The goal was set for these same labels, so it is still missed.

**Real websites.** 740 home pages opened of 1,300 tried. On the English ones, 2,837 buttons and links on 373 sites showed only a picture and had a name from the site. That name was hidden, then compared.

| Method | Speaks | Right when it speaks |
|---|---|---|
| Words in the code alone | 47.6% | 96.4% (1,303 of 1,351) |
| Drawing alone | 16.0% | 98.5% (446 of 453) |
| Both together (shipped) | 57.6% | 97.6% (1,594 of 1,633) |

The numbers use a strict reading, where the site's name has to say the very thing the tool said. With the looser rule from version 1 the shipped tool gets 98.0% (1,601 of 1,633). Parts of the same test, both together, strict:

| Part | Speaks | Right when it speaks |
|---|---|---|
| Without links to social sites | 36.8% | 98.1% (684 of 697) |
| Desktop size pages | 57.2% | 97.5% (1,086 of 1,114) |
| Phone size pages | 58.4% | 97.9% (508 of 519) |
| The code gives no words | 6.2% | 100% (51 of 51) |
| Pages in other languages, by an English answer key | 43.6% | 72.5% (496 of 684) |

The average over the 320 English sites where it spoke is 96.8%. The site's words do most of the work. The drawing adds 10 points of buttons, and 15 points without social links.

**Other languages.** The sealed number there is 72.5%. The answer key only knows English, so "Search" counts as wrong when the site says "Поиск". After the test, the AI that built this read 30 of the 188 wrong ones, drawn at random: 25 were right and 5 were wrong or doubtful. Of the 25, 24 were right in the site's own language, where only the key is English, and one was a link to X that the site itself called "link description" (`tools/other-languages.mjs`). That gives no new percentage, 72.5% stays.

**Buttons with no name at all.** For 210 of them, on 101 test sites, the answers were written down from picture and link before any guess was seen. The AI tool that built this gave those answers, not a person. The shipped tool named 103 and was right on 100. Without social links it was right 30 times of 32. It found a name for 100 of the 151 that have one it could give.

Pages were saved by a crawler and scored later, so this is not a test of the finished extension from end to end. 178 English controls could not be drawn, on busy pages only the first 120 were saved, and the crawler could take a missing answer from the browser for "no name". Full output is in `docs/v2/results`, the rules in `docs/DEFINITIONS.md` and `docs/v2/RULES.md`. Version 1's results stay in `docs/results`.

**Speed**
Measured on an Apple M1 laptop in headless Chrome on 31 December 2026.

| Page | With the extension's core | Pasted |
|---|---|---|
| Normal page, 6 picture buttons without a name | 38.4 ms | 95.2 ms |
| Crowded page, 41 of them | 111.1 ms | 387.4 ms |

These are all the work the script does, as the median of 20 fresh pages. 6 is the median and 41 the 95th percentile of 1,758 opened home pages. The goal was to stay under 50 ms on a normal page. The crowded page and the pasted script take longer. The work is cut into slices, so the page can react in between.

On 120 real home pages, each visited once, all work on a page took 15.2 ms in the middle and 113.4 ms at the 95th percentile. The longest pause was 6.1 ms and 17.3 ms. The laptop was busy with other work for part of that time, and the script was an earlier build, before the last safety checks on the model file and before the limit for pages from right to left. Buttons inside frames from other sites are not in these times.

## How it works
1. **Words.** Class names, ids, sprite names, file names and link targets often say what a button is. A link to a social site is named from its address.
2. **Drawing.** The control is drawn again on a small hidden canvas: SVG, sprites, icon fonts, pictures and shapes made with CSS. Colour, size and the plate behind the symbol are removed. A tiny network looks at the 64 by 64 result and scores 98 actions and "not sure".
3. **Decision.** A short list of learned weights joins both and gives one number, how sure it is. Below the line it stays silent.

The network has 301,283 weights, almost all of 4 bits. `src/model.bin` is 178,488 bytes. The first plan was to stay under 100 KB. Three sizes were trained the same way, and the rule for choosing was written down before their scores were known (`docs/v2/RULES.md`). On the icon sets kept for choosing, 98 KB got 1,556 of 1,740 right, 178 KB got 1,564 and 296 KB got 1,565. So the middle one ships: its lead over the small one is small, and still larger does not help.

The extension runs the network in a WebAssembly core of 2,381 bytes, made from `src/core.c`. The pasted script uses plain JavaScript, which gives the same scores but is slower. The choice and its numbers are in `docs/v2/choice.json`, the training steps in `docs/REPEAT.md`.

## What it was trained on
- **Icons.** 239 open icon sets collected by Iconify, under MIT, Apache 2.0, ISC, CC0 and CC BY licences. Every set, its author and its licence are in `docs/ICON-SETS.md`.
- **Pictures from websites, without a licence.** We made 8,439 small pictures of buttons from public home pages, one visit each, with the site's own name for the button. The network learned from 6,483 of them. The others looked nearly like icons of the final test and were left out. We had no licence for them and did not check each site's terms. None of them are in this repository, only the network that learned from them. If you own a site and have a question or an objection, [write an issue](https://github.com/draarivpatel-ui/button-namer/issues/new).
- **Larger networks.** Four networks made from DINOv2 (Apache 2.0) and OpenAI's CLIP (MIT) learned the task first, and the small one learned from their answers on 3 million changed pictures. CLIP's makers call it a research model and advise against using it in products without tests for the task. None of its weights are in this repository.
- **Labels.** Claude, the AI that built this, wrote the lists that turn an icon's file name or a site's label into one of the 98 actions (`src/actions.js`, `tools/strict.mjs`). The network and the speaking rule learned from labels made with these lists. Claude also read 48 unusual site labels one by one (one, a phone number, is left out of `docs/hand-labels.json`), and wrote the answers for the test on buttons without a name. After the test another AI model, SWE-2.1, judged 300 icon labels.
- **Which sites.** The websites were drawn at random from the public Tranco list. The answer lists here show numbers instead of their names.

## Privacy
Nothing about you or the page is sent anywhere. There is no server. To see a picture that the page itself is already showing, the browser may be asked to read that same file again from the same address, without cookies. Pictures the page has not loaded are left alone. If a page's own rules forbid such a read, the browser may report that to the site itself.

The extension asks for `activeTab`, `scripting` and `storage`. Access to every site is optional and asked for only when you tick the box.

## What it cannot do
- **It is sometimes wrong**, about 1 name in 42 on the test websites in English. A wrong name can be worse than none.
- **It is often silent.** The line for speaking is set high on purpose. On 210 real buttons and links without a name it spoke for 103. The shop on the demo page is made up. Its 20 without a name copy the mix of those 210. The code of each comes from a real one of its kind, drawn at random among those that fit the shop: a menu, a search, two arrows, two other buttons (`tools/demo-mix.mjs`). There it names 13, so the demo is kinder than the real web. Opened straight from the disk it names 12, because Chrome does not let a page read picture files there. The others are marked "not sure".
- A profile photo that links to an account elsewhere can be named after that site instead of the person.
- **It only speaks English.** On a page in another language it still says "Search" or "Close" in English.
- On pages written from right to left it never says "Next" or "Previous". Arrows point the other way there, and it got two of them wrong in the test. This was added after the test. When only a part of a page is turned by a class name later on, it does not notice.
- It knows 98 actions. Logos and photos should stay unnamed, but some get a name.
- Without any words in the code it rarely speaks.
- Its own reading of names is close to Chrome's, not the same. On the test pages it missed a name that Chrome saw 6 times, and such a control could be renamed. 254 times it saw a name that Chrome did not, and left the control alone.
- The paste script cannot see into closed shadow roots or frames from other sites. The extension opens closed roots, and reaches frames from other sites only with "every site" on.
- Pictures from another address that the browser does not let it read are judged by words alone.
- A control with more than 400 elements inside is left alone.

## Run the checks
```
npm install
npm run build                       # builds the extension and the paste script
npm test                            # words, drawing and model
npx playwright install chromium
node test/browser.mjs               # names and drawings against Chrome's own accessibility tree
node test/product.mjs               # the paste script and the extension in a real browser
node test/edge.mjs                  # cases a reviewer broke once
```
Two of the tests need the Python setup from `docs/REPEAT.md` and one needs a git copy. They are skipped without it. The tests on websites and icon sets need the pages and icons, which are not here. The training steps are in `docs/REPEAT.md`. What counts as right was written down first, in `docs/DEFINITIONS.md`.

## Credits
The three logos of social sites on the demo page are from Simple Icons (CC0). No icon file from the training sets is included. AI coding tools wrote most of this code and this text. The code is under the MIT licence, see `LICENSE`.
