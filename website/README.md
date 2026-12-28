# Website (jordanxcclinic.com)

Code for the Squarespace site. Nothing here is part of the app.

## Homepage — `home-page.html`

The whole homepage as one Code block: the 3D three-runner logo under studio
lights at the top, then What's Included, results by summer with the Bham Family
feature, the coaches, parent reviews, the mission quote over the practice photo,
and a last call to register. Sections slide in and the chart bars and numbers
count up as you scroll. The site footer is Squarespace's own and stays as it is.

It has no scripts, so it pastes in like the other pages and shows the same in
the editor as on the live site. Photos load from the site's own Squarespace
image library, so they stay where they are. The one exception is the practice
photo behind the results section: it loads from `/s/jx-results-bg.jpg`, a file
uploaded once through the link editor (any text, link icon, **File**, upload,
then close without saving the link). Without it the section shows its plain
light background.

### Putting it on the site

Try it on the test-home page first:

1. Open **Pages → test-home → Edit**, click the code block, then the pencil.
   Delete everything in it and paste in all of `home-page.html`. The block's
   size doesn't matter: the page fills the whole section.
2. Click the section's pencil (**Edit Section**) → **Colors** → **Black**, so
   the menu at the top is white.
3. **Save**, then open jordanxcclinic.com/test-home in a private window. While
   you're editing, clicking a link selects the block instead of opening it.

Then make it the homepage:

1. Back it up: in **Pages**, hover **Home**, click the gear, then **Duplicate**.
2. Open **Home → Edit**. Delete every section below the top one.
3. In the top section, delete the old logo, words and Register button. Keep the
   code block that shows "Embedded scripts": that's the private-coaching pop-up.
4. **Add Block → Code**, paste the code, and **Save**.

To change words, edit them in the code block: they're plain text between the
tags. Numbers that count up have the number twice, e.g.
`<span class="jx-num" style="--to:125">125</span>`: change both.

### How it behaves

- The scroll effects use a newer browser feature (Chrome, Edge and recent
  Safari). Other browsers show everything else and skip those parts.
- If a visitor's phone or computer is set to reduce motion, nothing moves.
- The site header is see-through and sits over the top section. The page
  leaves room for it, sized from the header settings (56px logo with 1.5vw
  padding on computers, 32px logo with 6vw on phones). If those settings
  change, change `--jx-head` in the code to match.

### Editing the source

`home-src/` is the real source: `home.template.html` (the hero and the page
shell), `page.css` (the sections' styles) and `sections.html` (their words).
The results chart's numbers are in `RESULTS` in `build.py`. After changing any
of them, run `python3 website/home-src/build.py` to rebuild `home-page.html`.
