# How Stash's VR player behaves

Stash plays VR with [videojs-vr](https://github.com/blaineam/videojs-vr), which draws with three.js and gets its Cardboard display from `cardboard-vr-display`. iPhones have no WebXR, so they always take this path. None of what's below is a public API.

| Stash   | VR library                   | three.js      | video.js |
| ------- | ---------------------------- | ------------- | -------- |
| v0.31.1 | `videojs-vr` 1.8.0           | r93, WebGL 1  | 7        |
| v0.32.0 | `@blaineam/videojs-vr` 3.3.0 | r183, WebGL 2 | 7        |
| develop | `@blaineam/videojs-vr` 3.3.0 | r183, WebGL 2 | 8        |

## Drawing

- **Black screen.** The library calls `Matrix4.getInverse()`, which r183 doesn't have. The first frame throws and drawing stops.
- **Blank right eye.** The display's lens correction (`submitFrame`) sets vertex attributes while three.js's vertex array object is bound, which corrupts the last thing three.js drew.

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
