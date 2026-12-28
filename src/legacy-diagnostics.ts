namespace RetroCrt {
  // Earlier imports persisted human-readable text. Decode only signatures written
  // by those builds. Do not translate arbitrary compiler output or user filenames.
  export function legacyImportDescription(detail: string): string {
    const shader = /^Missing Dependency · shader(\d+) 未指定$/.exec(detail);
    if (shader) return localize(msg("missingShader", shader[1]));
    const pass = /^Unsupported · Pass (\d+) 需要 GLSL 文件$/.exec(detail);
    if (pass) return localize(msg("passNeedsGlsl", pass[1]));
    const legacyPrefixes = {
      "Unsupported · 历史帧或 Frame Feedback · ": "frameFeedback",
      "Missing Dependency · ": "missingDependency",
      "不可应用参数 · ": "parameterRejected",
      "非法包内路径 · ": "invalidPath",
    } as const;
    for (const [prefix, code] of Object.entries(legacyPrefixes))
      if (detail.startsWith(prefix)) return localize(msg(code, detail.slice(prefix.length)));
    for (const code of [
      "importPending",
      "importReady",
      "textureSize",
      "textureBudget",
      "floatFbo",
      "floatFilter",
      "previewLimit",
      "baseMissing",
      "storeUnavailable",
      "packUnavailable",
      "presetUnavailable",
      "noShader",
    ] as const)
      if (detail === messages[code][0]) return localize(msg(code));
    return detail;
  }
}
