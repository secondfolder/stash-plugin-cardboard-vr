# Cardboard VR for Stash

A plugin for [Stash](https://github.com/stashapp/stash) that makes its VR player work in a Google Cardboard style headset on an iPhone.

**Not released yet.**

- Choose a kind of VR from the player's menu and it goes straight into Cardboard mode. The Cardboard button, at the end of the player's bar, takes you back in.
- The picture follows your head, including when you lean it.
- On 180° video, looking past the edge pulls the video along. Use that to move it to wherever is comfortable.
- The lenses line up on newer iPhones, and you can set the distance between them.
- Cardboard mode works on Stash v0.32.0, where the screen is otherwise black. It also keeps going when the video changes, and leaves the page as it was.
- The screen stays on.

It does nothing on other devices, so it's safe to have on a Stash that's also used from a computer.

## Using it

- **Open Stash at an `https://` address.** iPhones only share their motion with secure pages, so at `http://` the picture won't follow your head.
- **Add Stash to your Home Screen** and open it from there. In Safari itself, its bars take up some of the picture.
- **Allow motion access** when asked. If you said no, close Stash completely and reopen it to be asked again.
- **Remove any custom JavaScript you added to fix VR**, as the two would get in each other's way.
- After updating the plugin, close Stash completely and reopen it.

### Settings

In Stash, under Settings > Plugins:

| Setting                                  | What it does                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Distance between lenses (mm)             | Measure your headset from the middle of one lens to the middle of the other. 0 is a standard Cardboard (64 mm). Change it if you see double |
| Don't enter Cardboard mode automatically | Choosing a kind of VR then only changes the video                                                                                           |

The gear in Cardboard mode chooses between the two standard Cardboard headsets and your own lens distance.

### Known problems

- 8K video stutters: a 7680 × 3840, 60 fps one is more than an iPhone 15 Pro can decode. 3840 × 1920 at 60 fps is fine.
- With Display Zoom on (iOS Settings > Display & Brightness), the lenses don't line up, as the iPhone then reports a smaller screen.

## Which Stash versions

v0.31.1, v0.32.0 and the develop branch.

## Working on it

Needs Node, Yarn and, for `yarn test:stash`, Docker. Run `npx playwright install webkit` once.

| Command                                      | What it does                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `yarn dev`                                   | Builds the plugin into `dist/` whenever it changes. Link that folder into Stash's `plugins` folder to try it      |
| `yarn test:unit`                             | Unit tests                                                                                                        |
| `yarn test:render`                           | Draws in the real VR libraries of each Stash version, in Safari's engine posing as an iPhone                      |
| `yarn test:stash`                            | The built plugin in a real Stash of each version                                                                  |
| `yarn push:test`                             | Installs the build in the Stash at `STASH_TEST_URL` (set it in `.env`), which must be able to reach this computer |
| `yarn typecheck`, `yarn lint`, `yarn format` | Checks and formatting                                                                                             |

How the VR libraries behave, and why the plugin does what it does: [docs/vr-internals.md](docs/vr-internals.md).

## Licence

[Apache 2.0](LICENSE)
