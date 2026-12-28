# Website (jordanxcclinic.com)

Code for the Squarespace site. Nothing here is part of the app.

## Homepage 3D hero — `home-hero.html`

The top of the homepage: the three-runner logo as a solid 3D piece under
studio lights, the headline, both buttons, and the three numbers. The runners
slide in when the page opens and pull apart as you scroll.

It has no scripts, so it pastes into a Code block like the other pages and
shows the same in the editor as on the live site. The 3D is stacks of thin
slices of the logo, turned in 3D by the browser itself.

### Putting it on the site

1. In Squarespace, open **Pages → Home** and click **Edit**.
2. Add a blank section at the very top, then **Add Block** → **Code**
   (or use the Code block already there).
3. Delete everything in the block and paste in all of `home-hero.html`.
   The block's size doesn't matter: the hero fills the whole section.
4. Click the section's pencil (**Edit Section**) → **Colors** and pick the
   **Black** theme, the same one the current top section uses. The header
   takes its text colour from the top section, so this keeps the menu white.
5. Click **Save**, then check jordanxcclinic.com in a private window. While
   you're editing, clicking a button selects the block instead of opening it.
6. Once you're happy with it, delete the old top section ("Turn Your Athlete
   Into a Faster, More Confident Runner").

To change the words or numbers, edit them in the code block itself. They're
plain text between the tags, e.g. `<dd>125+</dd>`.

### How it behaves

- The scroll effect uses a newer browser feature (Chrome, Edge and recent
  Safari). Other browsers show everything else and skip that part.
- If a visitor's phone or computer is set to reduce motion, the logo sits
  still and nothing slides in.
- The site header is see-through and sits over the top section. The hero
  leaves room for it, sized from the header settings (56px logo with 1.5vw
  padding on computers, 32px logo with 6vw on phones). If those settings
  change, change `--jx-head` in the code to match.

### Editing the source

`hero-src/hero.template.html` is the real source. After changing it, run
`python3 website/hero-src/build.py` to rebuild `home-hero.html`.
