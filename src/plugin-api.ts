type Props = { children?: unknown; [name: string]: unknown };

/** What's used of the `PluginApi` that Stash gives plugins. Stash calls it experimental, so any of it may go */
export type PluginApi = {
  React: {
    createElement(type: unknown, props?: object | null, ...children: unknown[]): unknown;
    useState<T>(first: T | (() => T)): [T, (next: T | ((before: T) => T)) => void];
    useEffect(effect: () => (() => void) | undefined, dependencies: unknown[]): void;
    useMemo<T>(make: () => T, dependencies: unknown[]): T;
    Component: new (props: object) => object;
    Fragment: unknown;
  };
  GQL: {
    useConfigurationQuery(): {
      data?: { configuration: { interface: { menuItems?: string[] | null } } };
      refetch(): Promise<unknown>;
    };
  };
  libraries: {
    ReactRouterDOM: { Link: unknown; NavLink: unknown };
    Bootstrap: { Nav: { Link: unknown } };
    FontAwesomeSolid: Record<string, unknown>;
  };
  register: { route(path: string, component: unknown): void };
  patch: { before(component: string, change: (props: Props, ...others: unknown[]) => unknown[]): void };
  components: Record<string, unknown>;
  loadableComponents: Record<string, () => Promise<unknown>>;
};

/** What Stash's router gives the component of a page */
export type RouteProps = {
  history: { replace(to: unknown): void };
  location: { key?: string; pathname: string; search: string };
  match: { params: object };
};

export const pluginApi = () => (window as { PluginApi?: PluginApi }).PluginApi;
