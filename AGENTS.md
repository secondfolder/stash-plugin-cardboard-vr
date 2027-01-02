# Notes for agents

- Read [docs/vr-internals.md](docs/vr-internals.md) before changing how Cardboard mode is entered, left or restarted.
- Check for what's needed, not for a Stash version. Each fix does nothing where the library doesn't need it.
- Nothing from three.js or video.js is bundled. Take classes from the live objects.
- Everything read from the libraries' internals is described in `src/vr-internals.ts`.
- Never call `player.vr()` after setting up a player. Keep the object.
- Read [docs/testing.md](docs/testing.md) before adding or changing tests.
- While working, run `yarn test:changed`. A new file in `src` goes in the list in `scripts/test-changed.ts`.
- Tests mustn't wait in real time, or depend on how busy the computer is. Use `cardboard.wait` and `cardboard.poll`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org).
- WebKit in Playwright isn't an iPhone. Head tracking, lenses and comfort need a real one.
