namespace RetroCrt {
  const api = browserAPI<"worker", never, never, ImportReply<unknown>>();

  api.commands.onCommand.addListener((command, tab) => {
    if (tab?.id === undefined) return;
    const type =
      command === "toggle-filter"
        ? "retrocrt-command-toggle"
        : command === "compare-original"
          ? "retrocrt-command-compare"
          : null;
    if (type)
      void api.tabs.sendMessage(tab.id, { type }, { frameId: 0 }).catch((error: unknown) => {
        // Commands may be invoked from a tab without a player.
        if (error instanceof Error && /Receiving end does not exist|No tab with id/.test(error.message))
          return;
        console.warn("[GlowCRT]", "command-delivery-failed", { type, error });
      });
  });
  api.runtime.onMessage.addListener((input, sender, respond) => {
    if (
      sender.id !== api.runtime.id ||
      sender.frameId !== 0 ||
      !isPlaybackPage(sender.url) ||
      !input ||
      typeof input !== "object"
    )
      return false;
    const request = input as ImportRequest;
    const handle = async () => {
      if (request.type === "retrocrt-import-list") return listImportPacks();
      if (request.type === "retrocrt-import-open") {
        await api.tabs.create({ url: api.runtime.getURL("manager.html#shader-management") });
        return;
      }
      if (request.type !== "retrocrt-import-asset" && request.type !== "retrocrt-import-result")
        throw new AppError("unknownRequest");
      if (
        typeof request.id !== "string" ||
        !/^[\da-f-]{36}$/.test(request.id) ||
        typeof request.path !== "string" ||
        importPath(request.path) !== request.path ||
        !importAsset(request.path)
      )
        throw new AppError("invalidRequest");
      if (request.type === "retrocrt-import-result") {
        if (
          !isMessage(request.detail) ||
          !["Ready", "Compile Failed", "Runtime Failed"].includes(request.state)
        ) {
          throw new AppError("invalidState");
        }
        return recordImportResult(request);
      }
      if (
        typeof request.owner !== "string" ||
        importPath(request.owner) !== request.owner ||
        !/\.glslp$/i.test(request.owner)
      ) {
        throw new AppError("invalidPresetPath");
      }
      const blob = await readImportAsset(request.id, request.path, request.owner);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      return btoa(binary);
    };
    void handle().then(
      (value) => respond({ value: value ?? null }),
      (error) => respond({ error: limitDiagnostic(diagnosticOf(error)) }),
    );
    return true;
  });
}
