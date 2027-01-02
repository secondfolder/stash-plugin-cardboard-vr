# How Stash's VR player behaves

Stash plays VR with [videojs-vr](https://github.com/blaineam/videojs-vr), which draws with three.js and gets its Cardboard display from `cardboard-vr-display`. iPhones have no WebXR, so they always take this path. Android phones are [made to](#android). None of what's below is a public API.

| Stash   | VR library                   | three.js      | video.js |
| ------- | ---------------------------- | ------------- | -------- |
| v0.31.1 | `videojs-vr` 1.8.0           | r93, WebGL 1  | 7        |
| v0.32.0 | `@blaineam/videojs-vr` 3.3.0 | r183, WebGL 2 | 7        |
| develop | `@blaineam/videojs-vr` 3.3.0 | r183, WebGL 2 | 8        |

## Drawing

- **Black screen.** The library calls `Matrix4.getInverse()`, which r183 doesn't have. The first frame throws and drawing stops.
- **Blank right eye.** The display's lens correction (`submitFrame`) sets vertex attributes while three.js's vertex array object is bound, which corrupts the last thing three.js drew.
- **A still picture over the video.** The library shows the poster until the video plays. If the poster loads later than that, nothing takes it away again.
- **Pale colours.** r183 takes a picture to be in linear light unless it's marked as sRGB, and makes everything sRGB as it's drawn. The library doesn't mark the video or the poster, so they're made brighter twice. `keepColours` has the renderer draw colours as they are, and the menu's are then left unmarked too.

`tests/render/still-needed.test.ts` fails if a library fixes these itself.

## Entering and leaving

- **The display belongs to the page.** There's one, shared by every player, and it outlives them.
- **The VR player starts again** on `loadedmetadata` and whenever a projection is chosen. It makes a new canvas each time, and Cardboard mode stays on the old one.
- **Not every way out fires an event:**

  | Way out                                  | `vrdisplaydeactivate` | `vrdisplaypresentchange` |
  | ---------------------------------------- | --------------------- | ------------------------ |
  | The player's Cardboard button            | Yes                   | Yes                      |
  | The on-screen back arrow                 | No                    | Yes                      |
  | Choosing "Off", or the player going away | No                    | No                       |

  So `PlayerSession` works its state out from the display and the canvas, and uses events only as a reason to look.
- **Restarting** fires `vrdisplaydeactivate` then `vrdisplayactivate`, so that the player's Cardboard button also starts afresh. It would otherwise take the full-window size to be the normal one.
- **While a player is being disposed**, leaving Cardboard mode throws: the Cardboard button calls `player.vr()`, which by then makes a new plugin. So the session waits for a microtask.

## What it leaves behind

- **Scrolling.** Entering calls video.js's `enterFullWindow()` twice. The second call saves "no scrolling" as the page's normal state. A player that goes away while filling the window never gives scrolling back at all.
- **The canvas's style**, which the display replaces. It also has a delayed Safari workaround that resizes the canvas about 100 ms after a resize, even once Cardboard mode is over. So the plugin watches the canvas until the next time.
- **The screen.** The display keeps it on with a hidden video, which iPhones refuse to play ("The operation is not supported").

## Following the head

- **The library's own controls** turn the camera half as far again as the head, stop before a 180° video's edges and ignore leaning. So in Cardboard mode the plugin replaces `controls3d.update`, which is a new object each time the VR player starts. Out of Cardboard mode they work as usual.
- **They also move the camera.** They swing it around a place a metre ahead, so turning the view in the page takes it out of the middle, by up to 2 m. What's far away looks the same, but the menu doesn't. So in Cardboard mode the camera's kept in the middle, and put back for the page.
- **`controls3d.lastAngle_`** is the angle they compare the next one with. If it's kept while they're not in use, the view jumps when they take over again.
- **Where the head is** comes from the display's `poseSensor_`, which predicts a little ahead. It gives an answer even when it has had no motion, so the plugin ignores it until there's been a real `devicemotion` event.
- **Motion access** can only be asked for from a tap, and the library never asks. A listener added before it's given works afterwards.

## Going on after a reload

- **Without a tap**, a page may only play video with no sound, and can't ask for motion access. `PlayerSession.resume` tries both, and says to tap the screen if either is refused. iPhones are thought to remember that motion was allowed until Stash is closed, but that hasn't been checked.
- **Chrome on Android loads nothing of a video** until it's played, not even how long it is. So resuming can't wait for `loadedmetadata`. The player can also be found before it has its video, so `loadstart` counts too.

## Lenses

- **The screen's size** comes from a list (`dpdb_`) that stops at older iPhones, and takes newer ones for a much smaller iPhone 6. It may be replaced by an online copy at any time, so the plugin overrides the lookup and not the list. **Display settings** in the menu changes the picture's size by changing the answer (`withPicture`), and `recalculateDeviceParams_()` then updates the lens correction and each eye's view at once.
- **The headsets** are in `DeviceInfo.Viewers`. The gear that chooses between them is taken out (`hideGear`), as the menu has that. `CARDBOARD_UI_DISABLED` would take the back arrow and the line between the eyes as well.
- **`WEBVR_CARDBOARD_VIEWER`** in local storage is the library's own memory of the choice. If it names a headset the library doesn't have, making the display throws on every page. So the plugin keeps the choice under its own key and removes this one.

## Android

No real Android phone has been tried. This is from reading the libraries, and from Chrome's engine posing as one.

- **WebXR gets in first.** If `navigator.xr` is there, which it is in Chrome, videojs-vr 3.3.0 never looks for the Cardboard display, and its Cardboard button starts WebXR. The phone says it can do that by itself, so there's no telling whether there's a real headset. `giveDisplay` gives the VR player the display, and has it think there's no WebXR.
- **The display needs fullscreen**, which only a recent tap can ask for. So it would stop for good whenever the video or its kind changed. `presentWithoutFullscreen` has it start and stop as on iPhones. Filling the screen is then an extra (`fillScreen`), and if it's refused the browser's bars stay.
- **Going back** leaves fullscreen first, so that leaves Cardboard mode too. Stash also leaves fullscreen when the phone's turned upright, but that can't happen while the page is locked on its side.
- **Only what's inside the fullscreen element shows**, so messages and the back arrow go in there.
- **Gravity** in `devicemotion` points away from the ground, as the standard says, which is the opposite to iPhones.
- **The sensor** is `RelativeOrientationSensor` if there is one, and `devicemotion` if not. Firefox may not have `window.orientation`, which the second needs, so `addWindowOrientation` adds it.
- **The screen's size** isn't known. Chrome says every phone is a model "K", and the display would then take it to be 110 × 62 mm. So the plugin takes all those that aren't in the display's list to be 68 mm wide (`androidScreenParams`).
- **Headsets** such as the Quest also say they're Android. They're left alone.

## Stash's page

- Stash doesn't load the VR library's stylesheet, so its Cardboard button has no icon. The plugin hides it, as Stash's VR button does its job.
- video.js acts on a button's touches, and stops the click that would follow. So `VrButton` keeps the touches from it, and acts on them itself. The click comes up to 0.7 s after the finger is lifted, by when the prompt for motion access is over the page.
- Stash has its own play, pause and seek buttons for touchscreens (`.vjs-big-button-group`), which show whenever the video is paused.
- On an upright phone the player's bar is too narrow for a long video, and the VR buttons are what falls off.
- The queue is only in Stash's own React state, and in its list beside the video (`#queue-content`), which is in the page even when its tab isn't open. `Queue` reads that list, and clicks its links, so that the queue carries on from there.
- Stash always gives its next and previous buttons something to call, which does nothing at the ends of the queue. So whether there's another comes from `Queue` too.
- Going to a video that Stash has no link to on the page is done by changing the address and sending `popstate`, which Stash's router takes as the viewer going back or forward. Loading the page would leave Cardboard mode. The `qs` parameters are the queue.
- Stash's bottom bar and the player's controls are above the picture in Cardboard mode.

## Videos that take minutes to seek

- **Firefox on Macs** only starts decoding HEVC from IDR keyframes. Many videos have one at the start and then only CRA ones ("open GOP"). Going anywhere in those has it read through the whole file and decode from the start: 17 s rather than 24 ms in a 10-minute test video (Firefox 162), and minutes in a long 8K one.
- **Meanwhile** `seeking` is true, `currentTime` is already where it's going and `readyState` is 1. If the video's small enough to be kept whole (188 MB), `buffered` soon has all of it and `networkState` is idle. If not (2 GB), `progress` events keep coming, but `buffered` has nothing near there for most of a minute.
- **It can already have what it needs while it goes on loading.** One of 691 MB had 10 s either side of the place within a second, and `networkState` stayed at loading for the 32 s it took to read the rest. So having 3 s from there on, for a second, counts as having enough.
- **Over a slow connection**, a video without that problem had some of what's there in `buffered` within 3 s, even at 50 KB a second. So `Waiting` can tell the two apart after 4 s without knowing what's in the file.
- **Going to 0 can have to wait for it too.** In the small video that took 11 ms, but in the big one 36 s. Loading the video again (`load()`) had it playing from the start within 40 ms in both, so that's what **Play from the start** does. The VR player then starts again, as it does for another video. Going anywhere else afterwards is as slow as before.
- **Having Stash convert it avoids the problem**, as what it sends starts with a keyframe. Only copying the video into another file doesn't help. Stash does that for H.264 that's no bigger than what was asked for, so `lighterStream` leaves those sizes out.
- **Whether that's quick depends on the server**, which the plugin can't measure beforehand. So it switches by itself only if an old one would manage: a Xeon E3-1280 with 4 cores, no graphics chip and hard drives. What mattered was the codec, the pixels a second to read, and the pixels a second to write. Where in the video made no clear difference. Stash sends nothing until it has about 250 frames. A second conversion at the same time took the start from 4 s to 10 s.

  | Original                 | Converted to | Starts after | Speed        |
  | ------------------------ | ------------ | ------------ | ------------ |
  | H.264 1080p, 30 fps      | 1080p        | 7 s          | 1.45×        |
  | HEVC 1440p, 30 fps       | 1080p        | 8 s          | 1.45×        |
  | HEVC 1080p, 60 fps       | 720p         | 3 to 6 s     | 1.6 to 1.9×  |
  | HEVC 1080p, 60 fps       | 1080p        | 6 s          | 0.95×        |
  | HEVC 4K, 24 fps          | 720p         | 12 s         | not measured |
  | HEVC 3840 × 1920, 60 fps | 480p         | 5 to 9 s     | 0.9 to 1.3×  |
  | AV1 4K, 24 fps           | 720p         | over 13 s    | not measured |

- **The constants in `src/lighter-stream.ts`** come from those. At 1× it only just keeps up, so it has to leave some to spare. Anything else, or anything unknown, is asked about first.
- **The original's size matters more than what it's converted to** for how soon it starts, and for a big one just reading it takes most of the server's time. So lowering the quality of those only helps so far. For smaller ones it makes a lot of difference to whether the server then keeps up.
- **When the server can't keep up, the browser needn't say so.** In Firefox `readyState` stayed at 4 with nothing left in `buffered`. The sound and `currentTime` went on a little as each piece came, and nearly every picture was too late to be shown (22,065 of 22,310). So `KeepingUp` goes by how far it's got over 12 s, and `Waiting` by `currentTime` not having changed for 2.5 s.
- **How fast it was** is taken from when it began playing, as starting can take longer than all the rest. That picks the next quality to try, and `src/server-speed.ts` keeps it for an hour as what the server manages in all, whatever the video. The plugin only changes a quality that it chose itself.
- **Stash's own quality menu isn't used for the switch**, as it would have the video converted from the start, and then again from the right place. Setting `currentTime` on `loadstart` asks for the right place first. The menu is still told, so it shows what's playing.
- **In Safari** Stash only offers HLS, which wasn't timed enough to count on, so it's always asked about. That's unless Safari can't play the original at all.

## Videos that play with no picture

- **The same videos can go on with sound and no picture.** In a Matroska file, Firefox 162 on a Mac then got there in the end, but never decoded any of it: the clock went on, `readyState` was 4 and there was no error. It's the same if that had already happened before Cardboard mode. From the start it's fine.
- **`totalVideoFrames` can't be used to notice.** It stayed at 0 or 7 on an iPhone (the iOS 27.3 simulator) for all of an ordinary MP4, and at 0 in Playwright's WebKit.
- **`requestVideoFrameCallback` is better**, but on the iPhone it said nothing of an HLS video in Cardboard mode, as the video's hidden then. So `PictureWatch` only trusts it alone once it's called back a while into Cardboard mode. The picture must also not have changed for 3 s. Otherwise it takes 10 s of black.
- **What Firefox draws for no picture** is nothing at all at first, and then not quite black (2, 0, 2).
- **Having it converted helps** here too, so that's done or offered as it is for slow seeking.

## Types of file that the browser can't play

- **Safari loads all of a Matroska file before it says it can't play it.** For 691 MB that was 23 s on a fast network. Meanwhile `readyState` is 0, `seeking` is false and there's no error. Only then does Stash go on to the next stream.
- **`canPlayType` says so straight away.** For each type that Stash tells apart, `""` was right in Chrome, Firefox and WebKit. Chrome also says it of `video/quicktime` and then plays it, but Stash calls those MP4, which isn't asked about.
- **Stash labels every original as `video/mp4`**, so it has to go by the file's `format`.
- **The original may not be that file.** If Stash has generated a transcode, it sends that from the same address. So the size of what it sends is compared with the file's first. Stash doesn't answer `HEAD`, so that's from asking for one byte.
- **It's never asked about**, even if the server may be slow, as the original wouldn't play and Stash would end up converting it anyway. H.264 is only copied into an MP4, where there is one, as then it's only the type of file that's wrong.
- **It's only skipped while nothing of it has loaded**, in case the browser can play it after all.

## The page of VR videos

`/vr` is a page of the plugin's own, in `src/vr-page.ts`. It shows Stash's whole scene page, from `PluginApi.loadableComponents.Scene()`, and not only the player. So the queue's there, along with everything that depends on it.

- **Its address** can't start with `/plugin/`, though Stash's documentation suggests that. Stash's server keeps those for plugins' files, so opening or reloading the page would be a 404.
- **The scene page goes by what it's given**: the `location`, `match` and `history` that a router would give it. It changes the scene by calling `history.replace` with a link, so the page catches those and gives it the new link. The address stays the same.
- **If that stops working**, because there's no scene page to load or it throws, it goes to the same link at Stash's own address.
- **Going to a scene by changing the address** would leave the page, and Cardboard mode with it. So `goToScene` has the page show it instead, if it's open.
- **The queue is a filter**, and not a list of scenes, so Stash loads more of it as it's got to. The order is `random_` and a number, which gives the same order each time.
- **`/vr/scenes/{id}`** is the same page, as Stash's router gives it every address that starts with `/vr`. A filter can't be shuffled with a given scene first, so its queue is a list of that one and up to 100 others. An address with a queue of its own (`qs`, `qsort` and so on) keeps that.
- **It starts with a tap**, for motion access and sound, and only once there's a player for that tap to start. Stash takes the video out of the player for a moment as it sets it up, so a tap just then is kept until it's back.
- **Its place in the menu** is one of Stash's own choices of menu items, saved with the rest as `vr` (`src/menu-item.ts`). Stash leaves out names it doesn't know, so it's harmless once the plugin's gone. The plugin switches it on once, and remembers that in its own settings as `addedToMenu`.
- **Only phones get it.** Anything else has no Cardboard mode to start, so there the page is a note saying to open it on a phone, with a QR code of its address unless that's `localhost`. In pre-releases and test builds the note has two buttons to open it anyway. They load the page again with the browser posing as an Android phone (`src/platform.ts`), until the tab's closed, as the libraries only make a Cardboard display for phones. The mouse then stands in for the head (`src/mouse-head.ts`).
- **What one eye sees** (`src/one-eye.ts`) is one of those two. The VR library draws a flat picture for each eye, and the display then bends both for the lenses, which bend them back. So this has the display put the left eye's over the whole window as it is. A computer's screen would also let an eye see more than a phone's does, so it's taken to be the size of an iPhone's.
- **The cover is there all along.** The stylesheet hides it in Cardboard mode, along with the rest of the page, so the page can't be seen between the two. What's left out of that rule (`.cardboard-vr-on body *`) has to be made visible again, as it's in something that's hidden. The video is one of those, as browsers can stop one that's hidden.
- **The cover's words are only changed when they're different.** WebKit drops a tap if the text under it is replaced before the finger lifts.
- **The Home Screen.** iPhones open the manifest's `start_url` and not the page that was added. They take the manifest that the page had from the start: changing the link, replacing it or removing it afterwards makes no difference (iOS 27.3's simulator). The `apple-touch-icon` can be changed, but the name still comes from the manifest and the app still opens its `start_url`. So changing only the icon on `/vr` would give Stash's home page our icon. Stash's pages all have Stash's. So on an iPhone `/vr` opens itself again from a page that has the plugin's own, `public/assets/install.html` (`src/own-page.ts`). That page fetches Stash's, puts the plugin's manifest and icon in it, changes the address back to `/vr`, and writes it over itself. What's then added is the plugin's app, without the viewer doing anything different. If that fails, `/vr` is shown as Stash serves it. Android's browsers go by the manifest that's there at the time, so there the link is changed.
- **The same page says how to add it**, if it's opened by itself. It has no button for the Share menu, as the one that `navigator.share` opens on an iPhone doesn't have Add to Home Screen in it (iOS 27.3's simulator).
- **Manifests** have to be `.json`, as Stash serves `.webmanifest` as plain text.
- **The app's icon** is written into that page and the manifest. As a file of its own it didn't show on the Home Screen of a Stash with a login. It's drawn in `scripts/app-icon.svg`, and `yarn make:icon` puts it in them.
- **The status bar's colour** in the app isn't the manifest's. It follows the page as that changes, so the page is made black while it's covered or in Cardboard mode (`blackAround`), and apps that were added earlier get it too.
- **The app has its own login**, and asks for motion access itself, whatever Safari's been given.

## Upright pages

- **The display draws half as many pixels as the screen has**, across and down, going by `BUFFER_SCALE`. Small words then look ragged, so the plugin has it draw them all (`drawSharply`).
- **The display draws for a phone on its side** whatever the page does, so on an upright page only the canvas has to be turned (`TurnedPicture`). Everything there is to see in Cardboard mode is drawn in it.
- **The lenses only line up if the canvas is exactly as long as the screen.** Stash's app on the Home Screen starts below the status bar, with no inset to say so. The canvas then starts above the page, and that end of it is hidden.
- **The sensor goes by `window.orientation`**, so on an upright page it takes the phone to be upright too. The plugin adds the quarter turn that the display would have.
- **Which way the phone's turned** comes from gravity, `accelerationIncludingGravity`, which on iPhones points towards the ground and not away from it as the standard says.
- **The display's arrow** goes by where on the page a tap is, so taps are moved to where they'd be on a page that had turned. Its arrow can be under the status bar, and the plugin then adds its own.
- **The VR library's controls cancel touches** on the picture, which stops the click that would follow, and clicks by a mouse pause the video. So `ScreenTaps` goes by the touches themselves, and makes the clicks that the display needs.
- **What's been tapped** is worked out by undoing the lens correction (`throughLens`), as the picture on the screen is bent for the lenses. That's from one eye, and the menu is only put in the same place for both if it's far away. So it's then followed from that eye to the menu (`Panel.lookedAt`). In a 3D video the menu can be 15 cm away, and it'd be 12° out otherwise.

## Non-VR videos, and what's drawn over the video

- **There's no projection for a flat screen** that all the versions have. So the plugin starts the VR player with `360`, and then moves the sphere's points to make a curved screen. The first and last rows of a sphere have only half their triangles, so they're squashed flat. All the types the library isn't asked for by name are made the same way, in `src/shapes.ts`. Those with a picture for each eye get a second copy of the sphere, and three.js's layers 1 and 2 keep each to its own eye. 180° with one picture is one of them, as `180_MONO` gives the right eye only half the picture in the old version, and stretches a 16:9 one to be as high as it's wide.
- **Zooming moves the shape's points**, the library's own included (`src/zoom.ts`), so the VR player doesn't start again. They're found by having the video as their picture. In the old version `movieScreen` is only the right eye's of two, and the library mirrors its 360° shapes and gives them a quarter turn, so straight ahead isn't the same way for each.
- **Stash's VR menu doesn't know about it**, and shows "Off". So leaving Cardboard mode turns VR off as well, as choosing "Off" wouldn't.
- **Stash hides its VR button** for each scene without the VR tag, which also turns VR off. `watchVrButton` steps in when it's meant to be on all videos, and in Cardboard mode, so that the next video can be an ordinary one.
- **The menu is in the 3D scene**, not over the page, so that the lens correction and both eyes' views apply to it. Its classes come from the video's own mesh (`findParts`). Each start of the VR player makes a new scene, so it's all made again.
- **Stash's security policy** refuses pictures from `blob:` addresses, so sprites have to come straight from Stash.
- **iPhones** can't play backwards, and may not play very fast. `Winder` tries, measures, and jumps along if it has to.
