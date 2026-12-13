import { DEFAULT_LAYERS, type MapLayers } from "./map-graph";

/** The Knowledge map graph's saved settings. Pure code. */

export type MapSettings = {
  layers: MapLayers;
};

export const DEFAULT_SETTINGS: MapSettings = {
  layers: DEFAULT_LAYERS,
};

/**
 * The settings in a saved string, with the defaults for anything missing or
 * invalid: a stored value from an older version, a broken one, or none.
 */
export function parseSettings(saved: string | null): MapSettings {
  let data: unknown;
  try {
    data = saved === null ? null : JSON.parse(saved);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof data !== "object" || data === null) return DEFAULT_SETTINGS;
  const stored = data as Record<string, unknown>;
  const storedLayers =
    typeof stored.layers === "object" && stored.layers !== null
      ? (stored.layers as Record<string, unknown>)
      : {};
  const flag = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;
  return {
    layers: {
      exercises: flag(storedLayers.exercises, DEFAULT_LAYERS.exercises),
      prerequisites: flag(
        storedLayers.prerequisites,
        DEFAULT_LAYERS.prerequisites,
      ),
    },
  };
}
