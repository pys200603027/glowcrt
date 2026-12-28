import parser from "@typescript-eslint/parser";
const avoidAny = { selector: "TSAnyKeyword", message: "Use unknown and narrow at the boundary." };

// Check declarations, never serialized property keys, translation strings or shader uniforms.
const conventions = [
  {
    selector:
      ":matches(ClassDeclaration, TSInterfaceDeclaration, TSTypeAliasDeclaration, TSEnumDeclaration)[id.name]:not([id.name=/^[A-Z][A-Za-z0-9]*$/])",
    message: "Use PascalCase for type names.",
  },
  {
    selector: "FunctionDeclaration[id.name]:not([id.name=/^[a-z][A-Za-z0-9]*$/])",
    message: "Use camelCase for named functions.",
  },
  {
    selector: "MethodDefinition[computed=false][key.type=Identifier]:not([key.name=/^[a-z][A-Za-z0-9]*$/])",
    message: "Use camelCase for methods and accessors.",
  },
  {
    selector:
      "VariableDeclarator[id.type=Identifier]:not([id.name=/^([a-z][A-Za-z0-9]*|[A-Z][A-Z0-9]*(_[A-Z0-9]+)*)$/])",
    message: "Use camelCase for variables or UPPER_SNAKE_CASE for constants.",
  },
  {
    selector:
      "PropertyDefinition[computed=false][key.type=Identifier]:not([key.name=/^([a-z][A-Za-z0-9]*|[A-Z][A-Z0-9]*(_[A-Z0-9]+)*)$/])",
    message: "Use camelCase for fields or UPPER_SNAKE_CASE for constants.",
  },
  {
    selector: "ClassBody > PropertyDefinition[static=false] ~ PropertyDefinition[static=true]",
    message: "Declare static fields before instance fields.",
  },
  {
    selector: "ClassBody > MethodDefinition[kind=method] ~ MethodDefinition:matches([kind=get],[kind=set])",
    message: "Group accessors before methods.",
  },
  {
    selector: "ClassBody > MethodDefinition ~ PropertyDefinition:not([value.type=ArrowFunctionExpression])",
    message:
      "Group data fields before the constructor and methods. Check initializer dependencies before moving fields.",
  },
  {
    selector: "ClassBody > MethodDefinition:not([kind=constructor]) ~ MethodDefinition[kind=constructor]",
    message: "Put the constructor before accessors and methods.",
  },
  {
    selector:
      "ClassBody > MethodDefinition[accessibility=private] ~ MethodDefinition:not([accessibility=private])",
    message: "Keep public operations above private helpers.",
  },
];
export default [
  { ignores: ["dist/**", "extension/**", "src/*.generated.ts"] },
  {
    files: ["src/**/*.ts", "tests/**/*.{ts,mjs}", "scripts/**/*.mjs", "eslint.config.mjs"],
    languageOptions: { parser },
    rules: {
      "no-debugger": "error",
      "no-dupe-else-if": "error",
      "no-duplicate-case": "error",
      "no-unreachable": "error",
      "no-self-assign": "error",
      "no-unsafe-finally": "error",
      "no-constant-binary-expression": "error",
      "no-async-promise-executor": "error",
      "no-cond-assign": "error",
      "no-fallthrough": "error",
      "no-throw-literal": "error",
      "no-restricted-syntax": ["error", avoidAny],
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-var": "error",
      "prefer-const": "error",
      "no-restricted-syntax": ["error", avoidAny, ...conventions],
    },
  },
];
