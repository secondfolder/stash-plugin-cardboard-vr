# Cardboard VR for Stash

A plugin for [Stash](https://github.com/stashapp/stash) that makes its VR player work in a Google Cardboard style headset on an iPhone.

**Not ready to use yet.** So far it fixes:

- the black screen in Cardboard mode on Stash v0.32.0, and the blank right eye behind it
- Cardboard mode getting stuck when the video changes, VR is turned off or you leave the page
- the page not scrolling after leaving Cardboard mode
- the screen turning off while watching

Still to come: asking for motion access, head tracking that follows your head properly, and lenses that line up.

It does nothing on other devices, so it's safe to have on a Stash that's also used from a computer.

## Which Stash versions

v0.31.1, v0.32.0 and the develop branch.

## Working on it

Needs Node, Yarn and, for `yarn test:stash`, Docker. Run `npx playwright install webkit` once.

| Command                                      | What it does                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `yarn dev`                                   | Builds the plugin into `dist/` whenever it changes. Link that folder into Stash's `plugins` folder to try it |
| `yarn test:unit`                             | Unit tests                                                                                                   |
| `yarn test:render`                           | Draws in the real VR libraries of each Stash version, in Safari's engine posing as an iPhone                 |
| `yarn test:stash`                            | The built plugin in a real Stash of each version                                                             |
| `yarn typecheck`, `yarn lint`, `yarn format` | Checks and formatting                                                                                        |

How the VR libraries behave, and why the plugin does what it does: [docs/vr-internals.md](docs/vr-internals.md).

## Licence

[Apache 2.0](LICENSE)
