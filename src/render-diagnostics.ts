namespace RetroCrt {
  interface RenderFailureContext {
    stage: string;
    pass?: string;
    passIndex?: number;
    lastSubmittedPass?: string;
    lastSubmittedPassIndex?: number;
    glError?: string;
    contextLost?: boolean;
    currentProgram?: boolean | null;
  }

  const renderFailures = new WeakMap<object, RenderFailureContext>();

  // Preserve DOMException and ShaderCompileError identities for the existing recovery paths.
  export function markRenderFailure(error: unknown, context: RenderFailureContext): void {
    if (typeof error !== "object" || error === null) return;
    renderFailures.set(error, { ...context, ...renderFailures.get(error) });
  }

  export function renderFailureContext(error: unknown): RenderFailureContext | undefined {
    return typeof error === "object" && error !== null ? renderFailures.get(error) : undefined;
  }
}
