namespace RetroCrt {
  // The player owns the draft. An open dialog only keeps the identity it was opened for.
  export function bindPopupEditor({ read, send }: PopupActions) {
    const panel = popupElement("popup-parameters");
    panel.innerHTML = parameterEditorTemplate;
    const back = requiredElement<HTMLButtonElement>(panel, "[data-home]");
    back.setAttribute("aria-label", uiLabels.backToCenter);
    back.title = uiLabels.backToCenter;
    const dialog = popupElement<HTMLDialogElement>("save-preset");
    const name = popupElement<HTMLInputElement>("preset-name");
    let target: (Pick<ParameterEditorState, "source" | "epoch"> & { session: number }) | null = null;
    let presetId = "";

    const editor = new ParameterEditor(
      panel,
      (edit) => {
        const playback = read();
        if (!playback) return;
        const { source, epoch } = playback.editor;
        if (edit.kind === "save") {
          target = { source, epoch, session: playback.session };
          name.value = "";
          dialog.returnValue = "";
          dialog.showModal();
          return;
        }
        send({ action: "parameter", source, epoch, edit });
      },
      false,
    );
    dialog.addEventListener("close", () => {
      const saved = target;
      target = null;
      if (dialog.returnValue !== "save" || !saved || saved.session !== read()?.session) return;
      send({
        action: "parameter",
        source: saved.source,
        epoch: saved.epoch,
        edit: { kind: "save" },
        name: name.value,
      });
    });

    return (playback: PopupPlayback, feedback: string) => {
      if (presetId !== playback.editor.source) {
        editor.clearSearch();
        editor.scrollToStart();
        presetId = playback.editor.source;
      }
      editor.update(
        { ...playback.editor, notice: feedback || playback.editor.notice },
        playback.locked || playback.saving || playback.phase === "waiting" || playback.phase === "applying",
      );
    };
  }
}
