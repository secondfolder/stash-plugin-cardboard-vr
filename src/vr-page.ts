import { clips } from "./clips.ts";
import { addMenuItem } from "./menu-item.ts";
import { needsOwnPage, openOwnPage, useOwnManifest } from "./own-page.ts";
import { phone, poseAsPhone } from "./platform.ts";
import { type PluginApi, pluginApi, type RouteProps } from "./plugin-api.ts";
import { isOnlyHere, qrCode } from "./qr-code.ts";
import { toBeResumed } from "./resume.ts";
import { showScenesHere, shownHere } from "./scene-links.ts";
import { type Shuffled, shuffleMarkers, shuffleVr, startWith } from "./shuffle.ts";
import { coverPage, type Startable } from "./start-cover.ts";
import { isDevBuild } from "./test-builds.ts";
import { warnOnce } from "./vr-internals.ts";

const PATH = "/vr";
/** Like Stash's own address for a video. Stash's router gives the page everything that starts with its path */
const ONE_VIDEO = /^\/vr\/scenes\/(\d+)\/?$/;

/** All those in VR videos, or starting with the one that has this number */
const MARKERS = /^\/vr\/markers(?:\/(\d+))?\/?$/;

type Problem = Exclude<Shuffled, { link: string }> | { problem: "failed" };

/** It's in many files, and one of them not coming is enough for it to fail. A moment later it often does */
const TRY_AGAIN_AFTER_MS = [250, 1000, 3000];

/** Stash's own page for a scene, which goes by the address it's given and not by the page's */
async function loadScenePage(api: PluginApi, tries = 0): Promise<unknown> {
  let loaded: { default?: unknown } | undefined;
  try {
    loaded = (await api.loadableComponents.Scene?.()) as typeof loaded;
  } catch (error) {
    const wait = TRY_AGAIN_AFTER_MS[tries];
    if (wait === undefined) throw error;
    await new Promise((resolve) => setTimeout(resolve, wait));
    return loadScenePage(api, tries + 1);
  }
  const page = loaded?.default;
  if (!page) throw new Error("Stash has no scene page to show");
  return page;
}

/** Shows what's in it until that throws, and then says so */
function makeCatcher({ React }: PluginApi): unknown {
  return class extends React.Component {
    declare props: { children: unknown; failed: () => void };
    state = { failed: false };
    static getDerivedStateFromError = () => ({ failed: true });
    componentDidCatch(error: unknown): void {
      warnOnce(`Couldn't show the scene page: ${error}`);
      this.props.failed();
    }
    render(): unknown {
      return this.state.failed ? null : this.props.children;
    }
  };
}

function makeProblemPage({ React, libraries }: PluginApi) {
  const { createElement: h } = React;
  const { Link } = libraries.ReactRouterDOM;
  return ({ found, retry }: { found: Problem; retry: () => void }) => {
    const say = (words: string, ...more: unknown[]) =>
      h("div", { className: "cardboard-vr-problem" }, h("p", null, words), ...more);
    if (found.problem === "no-tag") {
      return say(
        "Stash doesn't know which of your videos are VR. Give them a tag, then set it as the VR tag in Stash's settings.",
        h(Link, { to: "/settings?tab=interface" }, "Interface settings"),
      );
    }
    if (found.problem === "no-videos") {
      return say(`No videos have the tag "${found.tag}" yet.`, h(Link, { to: "/scenes" }, "All videos"));
    }
    if (found.problem === "not-found") {
      return say("There's no video with the number in this address.", h(Link, { to: PATH }, "All VR videos"));
    }
    if (found.problem === "no-markers") {
      return say("There are no markers in your VR videos yet.", h(Link, { to: PATH }, "All VR videos"));
    }
    if (found.problem === "marker-not-found") {
      return say(
        "There's no marker with the number in this address.",
        h(Link, { to: `${PATH}/markers` }, "All markers in VR videos"),
      );
    }
    return say("Couldn't get your videos.", h("button", { type: "button", onClick: retry }, "Try again"));
  };
}

/** For what has no Cardboard mode to start, such as a computer. Test builds can be tried there all the same */
function makePhoneNeededPage({ React }: PluginApi) {
  const { createElement: h, useState, useEffect } = React;
  const drawCode = (address: string) => {
    const { size, path } = qrCode(address);
    return h(
      "svg",
      { className: "cardboard-vr-code", viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": "QR code" },
      h("path", { d: path }),
    );
  };
  return () => {
    const address = location.origin + location.pathname + location.search;
    const hasCode = !isOnlyHere(location.hostname);
    const [isDev, setIsDev] = useState(false);
    useEffect(() => void isDevBuild().then(setIsDev), []);
    return h(
      "div",
      { className: "cardboard-vr-problem" },
      h("h1", null, "Open this on your phone"),
      h(
        "p",
        null,
        `It plays your VR videos in a Cardboard headset, which needs an iPhone or an Android phone. There, ${hasCode ? "scan this code or " : ""}go to:`,
      ),
      h("p", { className: "cardboard-vr-address" }, address),
      hasCode && drawCode(address),
      isDev &&
        h(
          "div",
          { className: "cardboard-vr-here" },
          h("p", null, "As this is a test build, you can also open it here. Escape leaves. Show it as:"),
          h("button", { type: "button", onClick: () => poseAsPhone("screen") }, "The phone's screen, in fullscreen"),
          h("button", { type: "button", onClick: () => poseAsPhone("one-eye") }, "What one eye sees in the headset"),
        ),
    );
  };
}

function makeShownPage(api: PluginApi, session: () => Startable | undefined) {
  const { createElement: h, useState, useEffect, useMemo } = api.React;
  const Catcher = makeCatcher(api);
  const ProblemPage = makeProblemPage(api);

  return ({ history, location, match }: RouteProps) => {
    const [ScenePage, setScenePage] = useState<unknown>(undefined);
    const [link, setLink] = useState<string | undefined>(undefined);
    const [problem, setProblem] = useState<Problem | undefined>(undefined);
    const [broken, setBroken] = useState(false);
    const [tries, setTries] = useState(0);
    /** A new one for each shuffle, and for going on after the page is reloaded. There's a cover for as long as there's one */
    const [round, setRound] = useState<{ goesOn: boolean } | undefined>(undefined);

    useEffect(() => useOwnManifest(), []);
    useEffect(() => showScenesHere(setLink), []);
    useEffect(() => void shownHere(link), [link]);

    useEffect(() => {
      loadScenePage(api).then(
        (page) => setScenePage(() => page),
        (error) => {
          warnOnce(`Couldn't load the scene page: ${error}`);
          setBroken(true);
        },
      );
      return undefined;
    }, []);

    // Coming here again, such as by the menu while it's open, is for another shuffle
    useEffect(() => {
      let wanted = true;
      const show = (found: Shuffled | { problem: "failed" }) => {
        if (!wanted) return;
        if ("link" in found) {
          if (found.clips) clips.start(found.clips);
          return setLink(found.link);
        }
        setRound(undefined);
        setProblem(found);
      };
      setLink(undefined);
      setProblem(undefined);
      const left = toBeResumed();
      // Playing outside Cardboard mode, it was the page that was being used
      setRound(left?.link && !left.as && !left.paused ? undefined : { goesOn: !!left?.link && !!left.as });
      if (left?.link) show({ link: left.link });
      else {
        const scene = ONE_VIDEO.exec(location.pathname)?.[1];
        const markers = MARKERS.exec(location.pathname);
        const finding = markers ? shuffleMarkers(markers[1]) : scene ? startWith(scene, location.search) : shuffleVr();
        finding.then(show, (error) => {
          warnOnce(`Couldn't get the videos: ${error}`);
          show({ problem: "failed" });
        });
      }
      return () => {
        wanted = false;
        clips.stop();
      };
    }, [location.key, tries]);

    useEffect(() => (round ? coverPage(session, round.goesOn) : undefined), [round]);

    // Failing that, Stash's own address for it still works
    useEffect(() => {
      if (broken && link) history.replace(link);
      return undefined;
    }, [broken, link]);

    // Stash changes the scene by changing the address, so that's what to go by, without letting it
    const ours = useMemo(
      () =>
        Object.assign(Object.create(history), {
          replace: (to: unknown) => {
            if (typeof to === "string" && /^\/scenes\/\d+/.test(to)) setLink(to);
            else history.replace(to);
          },
        }),
      [history],
    );

    if (problem) return h(ProblemPage, { found: problem, retry: () => setTries((before) => before + 1) });
    if (!link || !ScenePage || broken) return h(api.components.LoadingIndicator ?? "p");
    const { pathname, search } = new URL(link, document.baseURI);
    const id = pathname.split("/").at(-1);
    return h(
      Catcher,
      { failed: () => setBroken(true) },
      h(ScenePage, {
        history: ours,
        location: { ...location, pathname, search },
        match: { ...match, params: { id } },
      }),
    );
  };
}

/** Opens it again first, if adding it to the Home Screen wouldn't add the plugin's app */
function makePage(api: PluginApi, session: () => Startable | undefined) {
  const { createElement: h, useState, useEffect } = api.React;
  const shownPage = makeShownPage(api, session);
  return (props: RouteProps) => {
    const [isLeaving] = useState(needsOwnPage);
    useEffect(() => void (isLeaving && openOwnPage()), []);
    return isLeaving ? null : h(shownPage, props);
  };
}

/** Adds a page to Stash that plays all the VR videos, in a random order, or starts with a given one. Elsewhere than on a phone it says to use one */
export function addVrPage(session: () => Startable | undefined): void {
  const api = pluginApi();
  if (!api) return;
  try {
    api.register.route(PATH, phone ? makePage(api, session) : makePhoneNeededPage(api));
    addMenuItem(api, PATH);
  } catch (error) {
    warnOnce(`Couldn't add the VR page: ${error}`);
  }
}
