import { addMenuItem } from "./menu-item.ts";
import { phone } from "./platform.ts";
import { type PluginApi, pluginApi, type RouteProps } from "./plugin-api.ts";
import { linkToResume } from "./resume.ts";
import { showScenesHere, shownHere } from "./scene-links.ts";
import { type Shuffled, shuffleVr } from "./shuffle.ts";
import { coverUntilTapped, type Startable } from "./start-cover.ts";
import { warnOnce } from "./vr-internals.ts";

const PATH = "/vr";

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
    return say("Couldn't get your videos.", h("button", { type: "button", onClick: retry }, "Try again"));
  };
}

/** For what has no Cardboard mode to start, such as a computer */
function makePhoneNeededPage({ React }: PluginApi) {
  const { createElement: h } = React;
  return () =>
    h(
      "div",
      { className: "cardboard-vr-problem" },
      h("h1", null, "Open this on your phone"),
      h(
        "p",
        null,
        "It plays your VR videos in a Cardboard headset, which needs an iPhone or an Android phone. There, go to:",
      ),
      h("p", { className: "cardboard-vr-address" }, location.origin + location.pathname),
    );
}

function makePage(api: PluginApi, session: () => Startable | undefined) {
  const { createElement: h, useState, useEffect, useMemo } = api.React;
  const Catcher = makeCatcher(api);
  const ProblemPage = makeProblemPage(api);

  return ({ history, location, match }: RouteProps) => {
    const [ScenePage, setScenePage] = useState<unknown>(undefined);
    const [link, setLink] = useState<string | undefined>(undefined);
    const [problem, setProblem] = useState<Problem | undefined>(undefined);
    const [broken, setBroken] = useState(false);
    const [tries, setTries] = useState(0);
    /** A new one for each shuffle that's to start with a tap */
    const [round, setRound] = useState<object | undefined>(undefined);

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
      const show = (found: Shuffled | { problem: "failed" }, resumed = false) => {
        if (!wanted) return;
        if ("problem" in found) return setProblem(found);
        setLink(found.link);
        if (!resumed) setRound({});
      };
      setLink(undefined);
      setProblem(undefined);
      setRound(undefined);
      const left = linkToResume();
      if (left) show({ link: left }, true);
      else {
        shuffleVr().then(show, (error) => {
          warnOnce(`Couldn't get the videos: ${error}`);
          show({ problem: "failed" });
        });
      }
      return () => {
        wanted = false;
      };
    }, [location.key, tries]);

    useEffect(() => (round ? coverUntilTapped(session) : undefined), [round]);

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

/** Adds a page to Stash that plays all the VR videos, in a random order. Elsewhere than on a phone it says to use one */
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
