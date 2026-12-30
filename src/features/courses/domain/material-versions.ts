/**
 * A Student can upload a new version of a Material. The old one is used until
 * the new one is read, and goes once the topics have moved over to it.
 */

type Version = {
  id: string;
  /** The Material of which this one is a new version. */
  replaces: string | null;
};

/** The earlier versions of a Material, the latest one first. */
export function versionsBefore(
  materials: readonly Version[],
  id: string,
): string[] {
  const replaced = materials.find((material) => material.id === id)?.replaces;
  return replaced ? [replaced, ...versionsBefore(materials, replaced)] : [];
}

/** The Materials to teach from: of each the latest version that is read. */
export function usedMaterials<Material extends Version & { isRead: boolean }>(
  materials: readonly Material[],
): Material[] {
  const read = materials.filter(({ isRead }) => isRead);
  const old = new Set(read.flatMap(({ id }) => versionsBefore(materials, id)));
  return read.filter(({ id }) => !old.has(id));
}
