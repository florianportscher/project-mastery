const FUNCTION_TYPES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

/** The functions a declaration declares, by name. */
function declaredFunctions(declaration) {
  if (declaration?.type === "FunctionDeclaration" && declaration.id) {
    return [{ name: declaration.id.name, fn: declaration }];
  }
  if (declaration?.type !== "VariableDeclaration") return [];
  return declaration.declarations
    .filter(
      ({ id, init }) =>
        init && FUNCTION_TYPES.has(init.type) && id.type === "Identifier",
    )
    .map(({ id, init }) => ({ name: id.name, fn: init }));
}

/**
 * The functions a module exports, with their exported names:
 * `export async function a() {}`, `export const b = async () => {}`,
 * `export default async function c() {}`, and a function of the module
 * exported by name: `export { d, e as f }` or `export default g`.
 */
export function exportedFunctions(program) {
  const local = new Map();
  for (const node of program.body) {
    const declaration =
      node.type === "ExportNamedDeclaration" ? node.declaration : node;
    for (const { name, fn } of declaredFunctions(declaration)) {
      local.set(name, fn);
    }
  }
  const byName = (name, exported) =>
    local.has(name) ? [{ name: exported, fn: local.get(name) }] : [];

  const found = [];
  for (const node of program.body) {
    if (node.type === "ExportDefaultDeclaration") {
      const { declaration } = node;
      if (FUNCTION_TYPES.has(declaration.type)) {
        found.push({ name: "default", fn: declaration });
      } else if (declaration.type === "Identifier") {
        found.push(...byName(declaration.name, "default"));
      }
    } else if (node.type === "ExportNamedDeclaration") {
      found.push(...declaredFunctions(node.declaration));
      if (node.source) continue;
      for (const { local: from, exported } of node.specifiers) {
        found.push(...byName(from.name, exported.name ?? exported.value));
      }
    }
  }
  return found;
}

/**
 * Every node inside `root` that runs as part of it: nested functions are
 * skipped, since their code runs only when they are called.
 */
export function ownNodes(root, visitorKeys) {
  const nodes = [];
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    nodes.push(node);
    if (node !== root && FUNCTION_TYPES.has(node.type)) return;
    for (const key of visitorKeys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  visit(root);
  return nodes;
}
