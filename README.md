# Cardboard VR for Stash

A plugin for [Stash](https://github.com/stashapp/stash) that makes its VR player work with a phone in a Google Cardboard style headset.

![On the phone, a lake at sunset once for each eye, and next to it the single picture that makes in the headset. In front of it is a menu, with Pause being chosen](docs/images/menu.webp)

- Tap the player's VR button to go straight into Cardboard mode. It works out what kind of VR the video is by itself.
- Or go to [a page of its own](#all-your-vr-videos-in-a-random-order) that plays all your VR videos in a random order. It can be added to the Home Screen as an app.
- Press and hold the VR button for Stash's usual menu, to choose the kind yourself or turn VR off.
- The picture follows your head, including when you lean it.
- Non-VR videos can be shown on a big screen in front of you.
- You can control the video with your head: flick to skip, or nod for a menu. Or tap the screen for the menu, or use a gamepad.
- It works with the phone's rotation locked.
- On 180° video, looking past the edge pulls the video along. Use that to move it to wherever is comfortable. Looking past any edge of the big screen moves that too.
- The picture lines up with the lenses, and you can adjust that while you're looking through them.
- Cardboard mode works on Stash v0.32.0, where the screen is otherwise black. It also keeps going when the video changes, and leaves the page as it was.
- The screen stays on.

It works on iPhones. It should work on Android phones too, but hasn't been tried on a real one yet, so please [say how it goes](https://github.com/secondfolder/stash-plugin-cardboard-vr/issues). On other devices it leaves Stash as it is, apart from **VR** in its menu, so it's safe to have on a Stash that's also used from a computer.

## Installing it

1. In Stash, go to Settings > Plugins, and under Available Plugins press Add Source.
2. Enter `lewd.toys (stable)` as the name, `https://stashplugins.lewd.toys/stable/index.yml` as the source URL and `lewd.toys/stable` as the local path.
3. Install Cardboard VR from the new section.

To try changes before they're released, use `develop` in place of `stable` in all three. Only install it from one of the two at a time.

Or download the zip from the [latest release](https://github.com/secondfolder/stash-plugin-cardboard-vr/releases/latest) and unzip it into a folder called `cardboard-vr` in Stash's plugins folder. Then press Reload plugins.

## Using it

- **Open Stash at an `https://` address.** Phones only share their motion with secure pages, so at `http://` the picture won't follow your head.
- **Add Stash to your Home Screen**, or [the page of VR videos](#all-your-vr-videos-in-a-random-order), and open it from there. In the browser itself, its bars take up some of the picture.
- **Allow motion access** when asked. If you said no, close Stash completely and reopen it to be asked again.
- **Lock the phone's rotation** if you look straight up a lot, as the page otherwise turns around then. Cardboard mode's picture goes sideways by itself, whichever way you turn the phone. The status bar then stays on, over one end of the picture.
- After updating the plugin, close Stash completely and reopen it.

### All your VR videos in a random order

Choose **VR** in Stash's menu, or go to `/vr` in your Stash, such as `https://stash.example.com/vr`. Then tap the screen to start. It plays all the videos with the VR tag that's set in Stash's settings, one after another, in a new order each time you open it. Next, the queue and Browse all work as usual.

To have it as an app of its own:

1. Open `/vr` in Safari, or in Chrome on Android, rather than in Stash's own app.
2. Press **Add to Home Screen** at the bottom, and follow what it says there. It has to be from that page: from any other, the iPhone adds Stash itself.

It's a separate app from Stash's. You may have to log in again in it, and choose anything again that's remembered on the phone, such as the size of the picture.

On a computer or a tablet, `/vr` only says to open it on a phone.

To take **VR** out of the menu, switch it off in Stash's settings, under **Interface** and then **Menu items**.

### Controlling it with your head

![Someone in a Cardboard headset nods, down and straight back up, and a menu opens in front of the lake they're watching](docs/images/nod.webp)

![Seen from above, they flick their head right and straight back, and the video skips forward a minute, with a timeline showing where that is. Then left, and it skips back a minute](docs/images/flick.webp)

- **Flick your head left or right**, and straight back, to skip back or forward a minute. The timeline shows for a few seconds, near the bottom of the view, with the video showing through it. Look at it and it stays, until you stare at **Hide timeline**. Once you've used it to go somewhere, the video no longer shows through.
- **Flick it up or down**, and straight back, for the menu. Stare at something in it for a second to choose it. To close it, look away or stare at **Close menu**.
- **Or tap the screen** for the menu, and tap what you want in it, in either eye's picture. A tap beside the menu chooses what you're looking at, for headsets with a button that touches the screen, or closes the menu if that's nothing.
- **Fast / rewind**, in the menu, goes faster the further you look to the right, and backwards to the left. At its fastest, the whole video goes by in 10 seconds. A timeline shows how far through you are, and the view stays still meanwhile. Look ahead to play normally. Nod, tap the screen, or stare at Done below, when you've finished.
- **Recentre** puts the video wherever you were facing when you opened the menu, so you can watch lying down.
- **Video type**, under **More**, changes how the video is shown, if it was worked out wrong. It has pictures of what the video would look like as each type: first its shape, then whether both eyes see the same picture or each has its own, side by side or one above the other. Each shows what one eye would see, so the right one looks straight and natural. You can look at the pictures for as long as you like: it's staring at the name below one that chooses it. The menu stays open so you can try another.
- **The timeline**, along the bottom of the menu, goes to wherever on it you stare at or tap. The rest of the menu then gets out of the way, so you can see the video while you look for the right place. **Back** brings it back. The scene's markers are marked on it in yellow, and looking at one shows its name.
- **Previous marker** and **Next marker** are there if the scene has markers. The marker's name shows in the middle of the menu once you're at it, or all the names if there are several together.
- **Queue**, under **More**, lists the videos in Stash's queue, to go straight to one of them.
- **Browse**, under **More**, has all of Stash's videos to choose from, with **Filter & sort** to narrow them down. It starts with the newest VR videos, going by the VR tag in Stash's settings. The others around the one you choose become the queue.
- To scroll through a list, look above or below its middle. The further you look the faster it scrolls, while the view follows your head less. Look back at the middle to stop.
- **More** also has the big screen's size, and the O count. Once you've added to the count, the same button takes it back.

![Going forward at 18 times the speed, with a timeline of how far through the video it is](docs/images/winding.webp)

### Non-VR videos

They're shown on a big screen. Look past any of its edges to pull it along, and change its size under **More** in the menu.

![A non-VR video on a big screen in the dark, on the phone and in the headset](docs/images/screen.webp)

### Controlling it with a gamepad

Pair it with the phone, and press any button on it once Stash is open. In Cardboard mode, the right stick:

- **Left or right** rewinds or goes forward, faster the further you push it.
- **Up or down**, nearly all the way, goes to the previous or next video in the queue.

### Lining the picture up with your lenses

Under **More** in the menu, **Display settings** has:

- **Lenses closer** and **Lenses further apart**, for the distance between your headset's lenses. Change it if you see double. It's the same as the one in Stash's settings.
- **Smaller picture** and **Bigger picture**, for when the picture is too big or small for the lenses. Your phone can give the wrong size for its screen, such as when it's set to show everything larger (Display Zoom). It's remembered on that phone only. **Normal picture** puts it back.

### Settings

In Stash, under Settings > Plugins:

| Setting                                  | What it does                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Distance between lenses (mm)             | Measure your headset from the middle of one lens to the middle of the other, from 45 to 80. 0 is a standard Cardboard (64 mm). Change it if you see double |
| Show the VR button on all videos         | Not only on ones with the VR tag. Non-VR videos are shown on a big screen                                                                                  |
| Turn off head controls                   | Stops flicks and nods. Tapping still opens the menu                                                                                                        |
| Don't enter Cardboard mode automatically | Choosing a kind of VR from the menu then only changes the video                                                                                            |

The gear in Cardboard mode chooses between the two standard Cardboard headsets and your own lens distance.

### How it works out the kind of VR

Stash offers three kinds, and the menu in Cardboard mode has more: 180°, 190° fisheye, 360° and a big screen, each with one picture for both eyes or one for each. It can't recognise fisheye, so choose that from the menu (More, then Video type) if straight lines look bent. In 180 LR video the left half of the picture looks like the right, and in 360 TB the top looks like the bottom. It compares them in the small frames Stash generates for the progress bar (sprites), or in the video itself if there are none. It starts within 0.2 seconds with its best guess so far, which is 180 LR if there's nothing to go by. If that turns out wrong once the rest has loaded, it changes. If it can't tell, it asks.

After the pictures it goes by words in the file's name, such as `LR`, `TB` or `360`. The VR button only shows on videos with the VR tag that's set in Stash's settings, unless it's set to show on all of them. A video without the tag is only taken for VR if it's the right shape too.

### Known problems

- With the phone set to show everything larger (Display Zoom), the picture is too big for the lenses, as the phone then reports a smaller screen. Make it smaller in the menu's display settings.

## Which Stash versions

v0.31.1, v0.32.0 and the develop branch.

## Working on it

Needs Node, Yarn and, for `yarn test:stash`, Docker. Run `npx playwright install webkit chromium` once.

| Command                                      | What it does                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `yarn dev`                                   | Builds the plugin into `dist/` whenever it changes. Link that folder into Stash's `plugins` folder to try it                   |
| `yarn test:changed`                          | The tests for what's changed since `origin/develop`, committed or not, with one version's libraries                            |
| `yarn test:quick`                            | Unit tests, and everything in `yarn test:render`, with one version's libraries                                                 |
| `yarn test:unit`                             | Unit tests                                                                                                                     |
| `yarn test:render`                           | Draws in the real VR libraries of each Stash version, in Safari's engine posing as an iPhone, and Chrome's as an Android phone |
| `yarn test:stash`                            | The built plugin in a real Stash of each version                                                                               |
| `yarn push:test`                             | Installs the build in the Stash at `STASH_TEST_URL` (set it in `.env`), which must be able to reach this computer              |
| `yarn typecheck`, `yarn lint`, `yarn format` | Checks and formatting                                                                                                          |

`yarn test:changed` is the one to run while working. It goes by the list in `scripts/test-changed.ts`. Add `--all-versions` to use every version's libraries. CI runs everything. To choose for yourself, name a file, a test or a browser, as in `yarn test:render timeline`, `yarn test:render -g "skips a minute"` or `yarn test:stash vr-page --project=v0.32.0`.

In the tests the page's time isn't real, so they don't have to wait for it: see `tests/render/page-clock.ts`. Drawing takes the longest, and is only done when something looks at it. With `PICTURES=1` they also leave pictures to look at in `test-results`.

After `yarn push:test`, phones with that Stash open reload by themselves and go on where they were. That only happens from one test build to another, and never for released versions.

To try a test build or a pre-release without a phone, open `/vr` on a computer and choose "Open it here anyway". That tab then poses as an Android phone until it's closed. Dragging the picture looks around in place of your head, quickly enough for a flick too. A click opens the menu or chooses from it, and Escape leaves.

Committing checks the formatting and lint of what's staged, and the types. Those hooks are set up by `yarn install`, which each new worktree needs too.

How the VR libraries behave, and why the plugin does what it does: [docs/vr-internals.md](docs/vr-internals.md).

## Releasing

Pushing to `main` releases a new version once every check passes, if there's been a `feat`, `fix` or `perf` commit since the last one. `develop` does the same for pre-releases. [stash-plugins](https://github.com/secondfolder/stash-plugins) then offers it to Stash: releases from `main` in its stable channel, and whichever version is highest, pre-releases included, in its develop channel.

## Licence

[Apache 2.0](LICENSE). Some of the menu's icons are from [Font Awesome Free](https://fontawesome.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and some from Google's [Material icons](https://github.com/google/material-design-icons) (Apache 2.0), as Stash's own are. QR codes are made with [uqr](https://github.com/unjs/uqr) ([MIT](public/uqr-licence.txt)).
