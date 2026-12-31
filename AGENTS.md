# Notes for agents

- Read [docs/vr-internals.md](docs/vr-internals.md) before changing how Cardboard mode is entered, left or restarted.
- Check for what's needed, not for a Stash version. Each fix does nothing where the library doesn't need it.
- Nothing from three.js or video.js is bundled. Take classes from the live objects.
- Everything read from the libraries' internals is described in `src/vr-internals.ts`.
- Never call `player.vr()` after setting up a player. Keep the object.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org).
- WebKit in Playwright isn't an iPhone. Head tracking, lenses and comfort need a real one.
