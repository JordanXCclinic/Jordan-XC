# Website (jordanxcclinic.com)

Code for the Squarespace site. Nothing here is part of the app.

## Homepage 3D hero — `home-hero.html`

The top of the homepage: the three-runner logo in 3D under studio lights,
the headline, both buttons, and the three numbers. On a computer the logo
follows the mouse; as you scroll, the runners pull apart and the camera
moves in.

### Putting it on the site

1. In Squarespace, open **Pages → Home** and click **Edit**.
2. Hover the very top of the page and click **Add Section** → **Add a blank section**.
3. In the new section, click **Add Block** → **Code**.
4. Delete the sample code in the block, then paste in all of `home-hero.html`.
   Leave the mode on **HTML** and **Display Source** off.
5. Drag the block's corners so it fills the whole section.
6. Click the section's pencil (**Edit Section**) → **Colors** and pick the
   **Black** theme, the same one the current top section uses. The header
   takes its text colour from the top section, so this keeps the menu white.
   Then click **Save**.
7. Open jordanxcclinic.com in a normal browser tab and check the live page.
   While you're editing, Squarespace may show the flat logo instead of the 3D one.
   That's expected.
8. Once you're happy with it, delete the old top section ("Turn Your Athlete
   Into a Faster, More Confident Runner").

To change the words or numbers, edit them in the code block itself. They're
plain text between the tags. Each number counts up when the page opens, from
`data-count` and `data-suffix`, so change those too, e.g.
`<dd data-count="150" data-suffix="+">150+</dd>`.

### How it behaves

- The 3D library (three.js) loads from jsDelivr. If it can't load, or the
  device has no 3D support, the flat logo shows instead.
- If a visitor's phone or computer is set to reduce motion, the logo sits
  still and nothing slides in.
- The 3D drawing stops while the hero is scrolled off screen, so it doesn't
  run down phone batteries.
- The site header is see-through and sits over the top section. The hero
  measures it and leaves that much room at the top.

### Editing the source

`hero-src/hero.template.html` is the real source. After changing it, run
`python3 website/hero-src/build.py` to rebuild `home-hero.html`.
