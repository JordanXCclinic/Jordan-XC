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
image library, so they stay where they are. To use a new photo, upload it to
the **Asset Library**, right-click it, **Copy Image Address**, and put the part
after the site's id (`<id>/<name>`) into `build.py`, as the others are.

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
- The site header sits over the top section and stays on screen while you
  scroll. The page leaves room for it using the height Squarespace measures
  (header and announcement bar together), so changing the header or turning
  the announcement bar on or off needs no change here. Once the page scrolls,
  the header gets a solid navy backing so words never show through the menu.

### Editing the source

`home-src/` is the real source: `home.template.html` (the hero and the page
shell), `page.css` (the sections' styles) and `sections.html` (their words).
The results chart's numbers are in `RESULTS` in `build.py`. After changing any
of them, run `python3 website/home-src/build.py` to rebuild `home-page.html`.

## FAQ page — `faq-page.html`

The whole FAQ page as one Code block, built by `faq-src/build.py` from the
questions and answers listed in it. A dark top with the season's key facts,
then five groups of questions. Each answer slides open and closed when its
question is tapped (plain HTML and CSS, no scripts). The top leaves room for
the site menu using the height Squarespace reports for it.

To put it on the site: **Pages → FAQ → Edit**, delete the old heading and both
question lists, then **Add Block → Code**, paste all of `faq-page.html`, and
**Save**. To change a question, edit `GROUPS` in `faq-src/build.py` and run
`python3 website/faq-src/build.py`, or edit the words in the code block.

## Free training plan review page — `plan-review-page.html`

A New Year giveback page that collects leads: parents ask for a free review of
their runner's training and Will emails back three tips. It looks like the
Private Coaching page and uses the same styles (navy panels, red tag, Anton
headlines, white cards). The page is one Code block (no scripts). The form
itself is Squarespace's own **Form** block, because that is what saves the
answers and emails Will each one; it keeps the site's own form style, as on
Private Coaching.

1. **Pages → + → Blank page**, named "Free Plan Review", URL `/free-training-review`.
2. **Edit → Add Block → Code**, paste all of `plan-review-page.html`, **Save**.
3. **Add Block → Form**, anywhere in the same section: the code moves the form
   right under itself, so it doesn't matter where the editor drops it (a form
   in its own section under the code works too). Fields: parent first
   name and email (required), current grade in school, what their running
   looks like now, goal for next season, how did you hear about us, and an
   "Email me Jordan XC Clinic news too" checkbox. No health questions.
4. In the form's **Storage**, connect Google Drive and set the email to
   will@jordanxcclinic.com.

## Google search code

Two small pieces of code that tell Google, in its own format, who the clinic
is and when the summer clinic runs, so search results can show the dates,
place and price. Visitors never see them, and they aren't code blocks, so no
"Embedded scripts" card appears.

- `search-code-every-page.html`: the clinic itself (name, logo, area served,
  social accounts). **Website → Pages → Custom Code → Code Injection → Header**,
  under the Google tag.
- `search-code-homepage.html`: the 2027 summer clinic (dates, Veterans Park,
  $425, registration link). The homepage's **gear → Advanced → Page Header
  Code Injection**. Update the year, dates, price and link each season.

Check them with Google's Rich Results Test (search.google.com/test/rich-results)
on jordanxcclinic.com once they're pasted in.
