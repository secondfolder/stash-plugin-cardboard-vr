# Cardboard VR for Stash

A plugin for [Stash](https://github.com/stashapp/stash) that makes its VR player work with a phone in a Google Cardboard style headset as well as adds some nicites like video controls using head motion.

![On the phone, a lake at sunset once for each eye, and next to it the single picture that makes in the headset. In front of it is a menu, with Pause being chosen](docs/images/menu.webp)

- Fixes Cardboard VR which is currently broken in Stash
- Access though the normal VR button in the video toolbar or via a new `/vr` page
- Allows you to navigate with head movement alone, nod left/right to skip around and nod up/down to show more options
- Auto-detects the video’s VR format (180°, 360°, etc)
- View non-VR videos on a big VR screen
- Rotates the screen itself so you can leave rotation lock on and not have the screen flip around as you move the headset around
- Auto-detects the primary subject’s distance from the camara to match the menu’s distance and make it feel more comfortable to look at
- Use a connected game controller to move around the video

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

To start with a particular video, put `/vr` before its address in Stash, such as `https://stash.example.com/vr/scenes/123`. The VR videos then follow it in a random order.

To play markers instead of whole videos, go to `/vr/markers`. It plays all the markers in your VR videos in a random order, each from its start to its end. To start with a particular one, add its number, such as `https://stash.example.com/vr/markers/123`. See [playing markers](#playing-markers).

To have it as an app of its own:

1. Open `/vr` in Safari, or in Chrome on Android, rather than in Stash's own app.
2. Press Share in Safari, or the menu at the top in Chrome, and choose **Add to Home Screen**. It may be under **View More**. The button at the bottom of the page says how.

It's a separate app from Stash's. You may have to log in again in it, and choose anything again that's remembered on the phone, such as the size of the picture.

On a computer or a tablet, `/vr` only says to open it on a phone.

To take **VR** out of the menu, switch it off in Stash's settings, under **Interface** and then **Menu items**.

### Controlling it with your head

![Someone in a Cardboard headset nods, down and straight back up, and a menu opens in front of the lake they're watching](docs/images/nod.webp)

![Seen from above, they flick their head right and straight back, and the video skips forward a minute, with a timeline showing where that is. Then left, and it skips back a minute](docs/images/flick.webp)

- **Flick your head left or right**, and straight back, to skip back or forward a minute. The timeline shows for a few seconds, near the bottom of the view, with the video showing through it. Look at it and it stays, until you stare at **Hide timeline**. Once you've used it to go somewhere, the video no longer shows through.
- **Flick it up or down**, and straight back, for the menu. Stare at something in it for about a second to choose it. **Exit VR** and **Play from the start** take a little longer, so they aren't chosen by accident. To close it, look away or stare at **Close menu**. **Play** closes it too. While the video's paused and the menu's closed, there are play buttons all around it, with about one in view wherever you look. Stare at one or tap it to play.
- **Or tap the screen** for the menu, and tap what you want in it, in either eye's picture. A tap beside the menu chooses what you're looking at, for headsets with a button that touches the screen, or closes the menu if that's nothing.
- **Fast / rewind**, in the menu, goes faster the further you look to the right, and backwards to the left. At its fastest, the whole video goes by in 10 seconds. A timeline shows how far through you are, and the view stays still meanwhile. Look ahead to play normally. Nod, tap the screen, or stare at Done below, when you've finished.
- **If the video takes long to load**, a ring goes round, and after a few seconds it says what it's waiting for and for how long it has been. If that isn't at the start of the video, a **Play from the start** button then shows below it: after 12 seconds, or after about 4 if it's the browser that's slow to get there and not the connection. Stare at it or tap it. It also takes the place of Fast / rewind in the menu, where what it's waiting for shows above the buttons, in yellow if it's taking long. After you've chosen a place on the timeline, both show above that.
- **If it's the browser that's slow to get there**, the video can go on from the same place in a lower quality, with Stash converting it as it plays. That happens by itself after 4 seconds if even an old server should manage it quickly, which is up to about 1080p at 60 fps or 1440p at 30. For anything bigger, and always in Safari, there's a **Keep my place, lower quality** button instead. To go back to the full quality, choose **Original file** in the menu, under **More** and then **Quality**.
- **If the video plays but there's no picture**, which some browsers do with some videos after you've jumped ahead, it does the same: it goes on in a lower quality, or offers to. It takes 3 to 10 seconds to be sure.
- **If your browser can't play that type of file**, such as MKV on an iPhone, your server converts it straight away. Otherwise the browser might load the whole file before finding out.
- **If your server can't convert the video as fast as it plays**, it says so. It then lowers the quality again, as far as 480p, unless you chose that quality yourself. If nothing would be fast enough it offers **Play from the start** instead. For the next hour it only offers qualities that your server should keep up with.
- **Recentre** chooses which part of the video is straight ahead. Look at the part you want, and hold still while the ring fills. It then goes along with your head, so look straight ahead, and hold still again to let go of it there. It works lying down too. Tap the screen to do either step at once, or nod to cancel.
- **Lie on your side** and the video turns to match, then back when you sit up. Leaning a little doesn't turn it.
- **Video type**, under **More**, changes how the video is shown, if it was worked out wrong. It has pictures of what the video would look like as each type: first its shape, then whether both eyes see the same picture or each has its own, side by side or one above the other. Each shows what one eye would see, so the right one looks straight and natural. You can look at the pictures for as long as you like: it's staring at the name below one that chooses it. The menu stays open so you can try another.
- **The timeline**, along the bottom of the menu, goes to wherever on it you stare at or tap. The rest of the menu then gets out of the way, so you can see the video while you look for the right place. **Back** brings it back. The scene's markers are marked on it in yellow, and looking at one shows its name.
- **Previous marker** and **Next marker** are there if the scene has markers. The marker's name shows in the middle of the menu once you're at it, or all the names if there are several together.
- **Queue**, under **More**, lists the videos in Stash's queue, to go straight to one of them. Stare at the play button at the end of a row to choose it, so you can read the names for as long as you like. Tapping the screen chooses whichever row you're looking at.
- **Browse**, under **More**, has all of Stash's videos to choose from, with **Filter & sort** to narrow them down. As in the queue, stare at the play button on a picture to choose it, or tap the screen while looking anywhere on it. **Saved filters** has the filters for scenes that you've saved in Stash. Choosing one finds what it does in Stash, in the same order, and **Filter & sort** then narrows that down: it's still only VR videos unless you choose otherwise there. It starts with the newest VR videos, going by the VR tag in Stash's settings. The others around the one you choose become the queue. **Scenes** and **Markers**, at the side, choose which of them to browse. Each has filters, an order and saved filters of its own.
- To scroll through a list, look above or below its middle. The further you look the faster it scrolls, while the view follows your head less. Look back at the middle to stop.
- **Quality**, under **More**, plays the original file, or has Stash convert the video to a smaller size as it plays. That's for when the original is slow to load or to get around in, or your browser can't play it. What you choose is for that video only, and the plugin won't change it by itself.
- **Centre what I watch**, under **More**, is for when the action moves to one side. Once you've kept looking at the same place there for a few seconds, it slowly comes round to the front. Follow the ring: its arrows point at a small cross, which is where it's going. Look outside the ring and it slows down, then stops if you don't look back in time. It's off until you turn it on, and that's remembered on your phone.
- **Zoom in** and **Zoom out**, under **More**, work on every type of video, and **Normal size** puts it back. It's remembered on your phone, separately for VR and the big screen. VR goes from 70% to 200%, or to 150% in 3D, as the two eyes' pictures stop lining up beyond that. In 3D, zooming in also makes things seem nearer.
- **More** also has the O count. Once you've added to the count, the same button takes it back. **Rate**, beside it, rates the scene, with five stars or from 1 to 10 as Stash is set to.

![Going forward at 18 times the speed, with a timeline of how far through the video it is](docs/images/winding.webp)

### Playing markers

Choose one under **Browse** and then **Markers**, or go to [`/vr/markers`](#all-your-vr-videos-in-a-random-order). It plays from its start to its end, and then the next one in the list does, whichever video that's in. Meanwhile:

- **Next**, **Previous**, the queue and flicks go from marker to marker.
- The timeline and **Fast / rewind** are for the marker only.
- While the menu's open, the marker starts again at its end rather than going on.
- **Watch the whole video**, in the menu, leaves the markers and carries on with the video from there.

A marker with no end plays for as long as **Default marker preview duration** in Stash's settings, under **System**, or 20 seconds if your version of Stash doesn't have that.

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
- **Headset**, for which of Google's two Cardboard designs yours is like. Most are like the one from 2015. Try the other if straight lines look bent. It's remembered on that phone only.
- **Lens fit: smaller** and **Lens fit: bigger**, for when the picture is too big or small for the lenses. Your phone can give the wrong size for its screen, such as when it's set to show everything larger (Display Zoom). It's remembered on that phone only. **Lens fit: normal** puts it back.

### Settings

In Stash, under Settings > Plugins:

| Setting                                  | What it does                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Distance between lenses (mm)             | Measure your headset from the middle of one lens to the middle of the other, from 45 to 80. 0 is a standard Cardboard (64 mm). Change it if you see double |
| Show the VR button on all videos         | Not only on ones with the VR tag. Non-VR videos are shown on a big screen                                                                                  |
| Turn off head controls                   | Stops flicks and nods. Tapping still opens the menu                                                                                                        |
| Don't enter Cardboard mode automatically | Choosing a kind of VR from the menu then only changes the video                                                                                            |

### How it works out the kind of VR

Stash offers three kinds, and the menu in Cardboard mode has more (More, then Video type). There's 150°, 180°, 360°, fisheye at 180°, 190°, 200° and 220°, and a big screen, each with one picture for both eyes or one for each. The menu says what it thinks the video is, and why, so you can judge. If straight lines look bent, try another.

How each eye's picture is laid out comes from the video itself. In 180 LR video the left half of the picture looks like the right, and in 360 TB the top looks like the bottom. It compares them in the small frames Stash generates for the progress bar (sprites), or in the video itself if there are none. It starts within 0.2 seconds with its best guess so far, which is 180 LR if there's nothing to go by. If that turns out wrong once the rest has loaded, it changes. If it can't tell, it asks.

If the picture doesn't tell, it goes by words in the file's name, such as `LR` or `TB`.

How far around you it goes comes from the first of these that says:

1. **The scene's tags:** `150°`, `180°`, `190°`, `200°`, `220°`, `360°` and `Fisheye`. 190°, 200° and 220° mean fisheye even without that tag.
2. **The file's name**, such as `180`, `360`, `FISHEYE190`, `MKX200`, `VRCA220` or `RF52`. These names of fisheye lenses count for more than a `180°` tag.
3. **The picture**, if it's a circle with black around it. That's fisheye, but not all fisheye videos have it.

Otherwise it guesses 180° for side by side, and 360° for top and bottom.

The VR button only shows on videos with the VR tag that's set in Stash's settings, unless it's set to show on all of them. A video without the VR tag, or any of those above, is only taken for VR if it's the right shape too.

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
| `yarn test:home-screen`                      | Adds the VR page to an iPhone simulator's Home Screen and opens it. Needs Xcode and Docker. CI doesn't run it                  |
| `yarn push:test`                             | Installs the build in the Stash at `STASH_TEST_URL` (set it in `.env`), which must be able to reach this computer              |
| `yarn typecheck`, `yarn lint`, `yarn format` | Checks and formatting                                                                                                          |

`yarn test:changed` is the one to run while working. It goes by the list in `scripts/test-changed.ts`. Add `--all-versions` to use every version's libraries. CI runs everything. To choose for yourself, name a file, a test or a browser, as in `yarn test:render timeline`, `yarn test:render -g "skips a minute"` or `yarn test:stash vr-page --project=v0.32.0`.

In the tests the page's time isn't real, so they don't have to wait for it: see `tests/render/page-clock.ts`. Drawing takes the longest, and is only done when something looks at it. With `PICTURES=1` they also leave pictures to look at in `test-results`.

After `yarn push:test`, phones with that Stash open reload by themselves and go on where they were. That only happens from one test build to another, and never for released versions.

To try a test build or a pre-release without a phone, open `/vr` on a computer and choose one of the buttons for opening it there. **The phone's screen** is just what the phone would show, in fullscreen. **What one eye sees** is how that looks through the headset's lens, for a phone with a 6.1″ screen. It fills the tab and isn't bent. That tab then poses as an Android phone until it's closed, so open another to see it the other way. Dragging the picture looks around in place of your head, quickly enough for a flick too. A click opens the menu or chooses from it, and Escape leaves.

Committing checks the formatting and lint of what's staged, and the types. Those hooks are set up by `yarn install`, which each new worktree needs too.

How the VR libraries behave, and why the plugin does what it does: [docs/vr-internals.md](docs/vr-internals.md).

## Releasing

Pushing to `main` releases a new version once every check passes, if there's been a `feat`, `fix` or `perf` commit since the last one. `develop` does the same for pre-releases. [stash-plugins](https://github.com/secondfolder/stash-plugins) then offers it to Stash: releases from `main` in its stable channel, and whichever version is highest, pre-releases included, in its develop channel.

## Licence

[Apache 2.0](LICENSE). Some of the menu's icons are from [Font Awesome Free](https://fontawesome.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and some from Google's [Material icons](https://github.com/google/material-design-icons) (Apache 2.0), as Stash's own are. QR codes are made with [uqr](https://github.com/unjs/uqr) ([MIT](public/uqr-licence.txt)).
