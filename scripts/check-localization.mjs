import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const catalogs = [
  "ui-labels.ts",
  "copy.ts",
  "zh-tw.ts",
  "player-menu-settings.ts",
  "messages.ts",
  "help-copy.ts",
];
const han = /\p{Script=Han}/u;
const context = vm.createContext({});
for (const file of catalogs) {
  const { outputText } = ts.transpileModule(read("src/" + file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  vm.runInContext(outputText, context, { filename: file });
  Object.assign(context, context.RetroCrt);
}
const { messages, uiLabels, englishCopy, twCopy, helpCopy } = context.RetroCrt;
const placeholders = (text) => [...text.matchAll(/\{(\d+)\}/g)].map((match) => +match[1]).sort();
const arity = new Map();
for (const [code, variants] of Object.entries(messages)) {
  assert.equal(variants.length, 3, code);
  const parameters = placeholders(variants[0]);
  arity.set(code, parameters.length);
  assert.deepEqual(
    parameters,
    Array.from({ length: parameters.length }, (_, id) => id),
    code,
  );
  for (const text of variants) {
    assert.ok(text.trim(), code);
    assert.deepEqual(placeholders(text), parameters, code);
  }
  assert.ok(!han.test(variants[1]), code);
}
for (const entry of [
  ...helpCopy.topics,
  ...helpCopy.history,
  helpCopy.title,
  helpCopy.settings,
  helpCopy.changes,
]) {
  assert.ok(
    entry.length === 3 && entry.every((text) => text.trim()) && !han.test(entry[1]),
    "Incomplete help translation",
  );
}
const violations = [];
for (const file of readdirSync("src", { recursive: true })) {
  if (
    !file.endsWith(".ts") ||
    file.endsWith(".generated.ts") ||
    catalogs.includes(file) ||
    file === "legacy-diagnostics.ts"
  )
    continue;
  const source = ts.createSourceFile(file, read("src/" + file), ts.ScriptTarget.Latest, true);
  function visit(node) {
    const location = () => file + ":" + (source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      if (han.test(node.text)) violations.push(location() + " move Chinese copy to a catalog");
    }
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      /^(RetroCrt\.)?(msg|translate|AppError)$/.test(node.expression.getText(source))
    ) {
      const key = node.arguments?.[0];
      if (
        key &&
        ts.isStringLiteral(key) &&
        !node.arguments.some(ts.isSpreadElement) &&
        arity.get(key.text) !== node.arguments.length - 1
      )
        violations.push(location() + " check the message code and arguments for " + key.text);
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = node.expression.getText(source);
      if (
        /^(console\.(warn|info|log|error|debug)|Error|AppError)$/.test(callee) &&
        node.arguments?.some((arg) =>
          /\b(uiLabels\.|(t|copy|translate|localize|errorText)\()/.test(arg.getText(source)),
        )
      )
        violations.push(location() + " keep localized copy out of errors and developer logs");
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const verifyLabel = (key, file) => {
  if (
    !Object.hasOwn(englishCopy, key) ||
    !Object.hasOwn(twCopy, key) ||
    !englishCopy[key]?.trim() ||
    !twCopy[key]?.trim()
  )
    violations.push(file + " missing translation for " + key);
};
for (const key of Object.values(uiLabels)) verifyLabel(key, "ui-labels.ts");
for (const page of ["manager.html", "popup.html", "help.html"]) {
  const html = read("extension/" + page).replace(/<select id="language"[^>]*>[\s\S]*?<\/select>/g, "");
  for (const match of html.matchAll(/>([^<>]+)<|(?:title|aria-label|placeholder|alt)="([^"]+)"/g)) {
    const value = (match[1] ?? match[2]).trim();
    if (han.test(value)) verifyLabel(value, page);
  }
}
for (const file of readdirSync("extension").filter((file) => file.endsWith(".css"))) {
  if (han.test(read("extension/" + file).replace(/\/\*[\s\S]*?\*\//g, "")))
    violations.push(file + " localized CSS selector or text");
}
const manifest = JSON.parse(read("extension/manifest.json"));
const keys = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
assert.ok(
  keys.includes("description") && manifest.default_locale === "en" && !han.test(JSON.stringify(manifest)),
);
for (const locale of ["en", "zh_CN", "zh_TW"]) {
  const table = JSON.parse(read("extension/_locales/" + locale + "/messages.json"));
  for (const key of keys) assert.ok(table[key]?.message?.trim(), locale + " " + key);
}
assert.deepEqual(violations, []);
console.log(
  "Localization checked:",
  arity.size,
  "messages,",
  Object.keys(uiLabels).length,
  "labels, static templates and Chrome metadata",
);
