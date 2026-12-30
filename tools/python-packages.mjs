// Puts the Python packages that a model may use beside Pyodide, which loads
// them from there at runtime without a network (src/lib/python). Runs after every
// install; Pyodide compares each file with the checksum in its lock file.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { loadPyodide } from "pyodide";

const PACKAGES = ["numpy", "sympy", "mpmath"];

const dir = realpathSync(
  path.join(import.meta.dirname, "../node_modules/pyodide"),
);
const { packages } = JSON.parse(
  readFileSync(path.join(dir, "pyodide-lock.json"), "utf8"),
);
const missing = () =>
  PACKAGES.filter(
    (name) => !existsSync(path.join(dir, packages[name].file_name)),
  );

if (missing().length > 0) {
  const python = await loadPyodide({ packageCacheDir: dir });
  await python.loadPackage(PACKAGES, { messageCallback() {} });
  if (missing().length > 0) {
    throw new Error(`Python packages are missing: ${missing().join(", ")}`);
  }
}
