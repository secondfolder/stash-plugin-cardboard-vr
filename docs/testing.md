# Testing

How to run the tests is in the [README](../README.md#working-on-it). This is about writing them.

## Where a test goes

- **`tests/unit`**: sums, decisions and parsing. Use this unless the test needs a real browser or library.
- **`tests/render`**: what depends on the VR libraries, drawing or head movement. There's a file for each part of the plugin. Add to one before starting another.
- **`tests/stash`**: only what needs Stash itself, such as its pages, queue, settings and saved data. These are the slowest.
- **`tests/render/still-needed.test.ts`**: the library bugs we work around, without our fixes. When one of these fails, the fix may no longer be needed.
- **`scripts/home-screen`**: what only iOS does, such as adding the page to the Home Screen and the status bar's colour. Run `yarn test:home-screen` by hand after changing any of that.

A new file in `src` goes in `scripts/test-changed.ts`, with the browser tests it matters most to.

## Before adding one

- Look for a test that already gets to the same state, and add the check there. Much of a browser test's time goes on getting into Cardboard mode.
- Don't repeat a unit test's cases in a browser. One case that shows it's connected is enough.
- Break the code it's for, and see it fail. If it still passes, it isn't testing that.
- For a bug, write the test first, and see it fail for the right reason.
- Tag it `@once` if the libraries' version can't affect it, as with the plugin's own controls. Drawing, and going in and out of Cardboard mode, are tested with them all.

## Keeping them reliable

- Don't wait in real time. `cardboard.wait` has the page's time go by, and `cardboard.poll` waits for something to become true. The linter rejects `waitForTimeout`.
- Check what the viewer would see or what the video does, and not private state.
- Start from a known position: put the head in the middle before a nod or a flick.
- Leave the time a person would between actions. Going back into Cardboard mode within about 100 ms of leaving gets the canvas's size wrong, but nobody is that quick.
- Use `cardboard.inNewPage` to open a page again. WebKit can hang when one page that draws VR is loaded over another.
- Don't fix a failure with a retry or a longer timeout. Find the cause, then repeat the test with the computer busy: `yarn test:render -g "its name" --repeat-each=20 --workers=10`.
