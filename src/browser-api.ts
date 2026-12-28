namespace RetroCrt {
  type EventChannel<T> = { addListener(listener: T): void };
  export type StorageListener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;
  interface Tab {
    id?: number;
    url?: string;
  }
  interface Platform<Port, Request, Response> {
    runtime: {
      id: string;
      getManifest(): { version: string };
      getURL(path: string): string;
      openOptionsPage(): Promise<void>;
      lastError?: { message: string };
      sendMessage(request: Request): Promise<unknown>;
      onConnect: EventChannel<(port: Port) => void>;
      onMessage: EventChannel<
        (
          input: unknown,
          sender: { id?: string; url?: string; frameId?: number },
          respond: (response: Response) => void,
        ) => boolean
      >;
    };
    storage: {
      local: {
        get(keys: string | string[] | null): Promise<Record<string, unknown>>;
        set(items: Record<string, unknown>): Promise<void>;
        remove(key: string): Promise<void>;
      };
      onChanged: EventChannel<StorageListener> & { removeListener(listener: StorageListener): void };
    };
    tabs: {
      query(options: { active?: boolean; currentWindow?: boolean }): Promise<Tab[]>;
      connect(id: number, options: { name: string; frameId: number }): Port;
      create(options: { url: string }): Promise<unknown>;
      sendMessage(
        id: number,
        message: { type: "retrocrt-backup-impact" },
        options: { frameId: number },
      ): Promise<{ busy?: boolean } | undefined>;
      sendMessage(
        id: number,
        message: { type: string; ids?: readonly string[] },
        options: { frameId: number },
      ): Promise<unknown>;
    };
    commands: {
      getAll(): Promise<{ name?: string; shortcut?: string }[]>;
      onCommand: EventChannel<(command: string, tab?: Tab) => void>;
    };
  }
  // Keep platform access explicit. Content scripts do not have the page tabs API.
  type Context = {
    content: "runtime" | "storage";
    settings: "runtime" | "tabs" | "commands";
    popup: "runtime" | "tabs";
    worker: "runtime" | "tabs" | "commands";
    preferences: "storage";
  };
  export function browserAPI<C extends keyof Context, Port = never, Request = never, Response = unknown>() {
    return (globalThis as unknown as { chrome: Pick<Platform<Port, Request, Response>, Context[C]> }).chrome;
  }
}
