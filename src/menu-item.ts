import type { PluginApi } from "./plugin-api.ts";
import { graphql, savedSettings, saveSettings } from "./settings.ts";
import { warnOnce } from "./vr-internals.ts";

/** What it's called in Stash's setting for which items the menu has */
const ID = "vr";
const NAME = "VR";

/** What Stash gives its component for a group of switches */
type CheckboxGroup = {
  groupId: string;
  items: { id: string; headingID: string }[];
  checkedIds: string[];
  onChange: (ids: string[]) => void;
};

type Chosen = { configuration: { interface: { menuItems?: string[] | null } } };

/** Whether it's been switched on since the page opened. Stash's settings may then still have it as off */
let switchedOnHere = false;

/** Stash has all of them if none were ever chosen */
export const isChosen = (items?: string[] | null) => !items || items.includes(ID);

/**
 * Switches it on the first time, as nobody would know of it otherwise. After that it's up to them.
 *
 * @returns Whether it did
 */
export async function switchOnOnce(): Promise<boolean> {
  if ((await savedSettings())?.addedToMenu) return false;
  const { menuItems } = (await graphql<Chosen>("{ configuration { interface { menuItems } } }")).configuration
    .interface;
  const switchOn = !isChosen(menuItems);
  if (switchOn) {
    const query = "mutation ($items: [String!]) { configureInterface(input: { menuItems: $items }) { menuItems } }";
    await graphql(query, { items: [...(menuItems ?? []), ID] });
    switchedOnHere = true;
  }
  await saveSettings({ addedToMenu: true });
  return switchOn;
}

function makeItem({ React, GQL, libraries, components }: PluginApi, path: string) {
  const { createElement: h, useEffect } = React;
  const { ReactRouterDOM, Bootstrap, FontAwesomeSolid } = libraries;
  return () => {
    const { data, refetch } = GQL.useConfigurationQuery();
    useEffect(() => {
      switchOnOnce().then(
        (changed) => void (changed && refetch()),
        (error) => warnOnce(`Couldn't add the VR page to the menu: ${error}`),
      );
      return undefined;
    }, []);
    if (!data || !isChosen(data.configuration.interface.menuItems)) return null;
    // As Stash makes its own
    const look =
      "minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary";
    return h(
      Bootstrap.Nav.Link,
      { as: "div", eventKey: path, className: "col-4 col-sm-3 col-md-2 col-lg-auto" },
      h(
        ReactRouterDOM.NavLink,
        { className: `cardboard-vr-link ${look}`, exact: true, to: path },
        components.Icon &&
          h(components.Icon, {
            icon: FontAwesomeSolid.faVrCardboard,
            className: "nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0",
          }),
        h("span", null, NAME),
      ),
    );
  };
}

/** Adds it to Stash's setting for what's in the menu, from what that's given */
function makeChoice({ GQL }: PluginApi) {
  return (props: object, ...others: unknown[]): unknown[] => {
    // Only to be drawn again once it's been switched on
    GQL.useConfigurationQuery();
    const { groupId, items, checkedIds, onChange } = props as Partial<CheckboxGroup>;
    if (groupId !== "menu-items" || !items) return [props, ...others];
    const added: Partial<CheckboxGroup> = { items: [...items, { id: ID, headingID: NAME }] };
    if (switchedOnHere && checkedIds) {
      // Otherwise it could look switched off, and changing any of the others would save it as that
      added.checkedIds = [...new Set([...checkedIds, ID])];
      // From then on Stash's are right, whether or not they were
      added.onChange = (ids) => {
        switchedOnHere = false;
        onChange?.(ids);
      };
    }
    return [{ ...props, ...added }, ...others];
  };
}

/** Adds a page to Stash's menu, and to the setting for what's in the menu */
export function addMenuItem(api: PluginApi, path: string): void {
  const { React, patch } = api;
  const Item = makeItem(api, path);

  patch.before("CheckboxGroup", makeChoice(api));
  patch.before("MainNavBar.MenuItems", ({ children, ...props }, ...others) => [
    { ...props, children: React.createElement(React.Fragment, null, children, React.createElement(Item)) },
    ...others,
  ]);
}
