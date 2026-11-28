// Garment generations. tshirt-v5.3 / pants-v3.1 (pattern panels, UV layout v3; pants v3.1 has no knee step) are the
// default for every body and size; its sizes pass the size gates (services/garments/size_gates.py). pants-v3.1 replaced
// pants-v3 as the default bottom after the browser check of 2026-11-19; a wardrobe template "pants-v3" names the pants
// family and its UV layout, so it is shown on pants-v3.1. The previous generation (tshirt-v5.2 / pants-v2, ?gen=v5.2,
// "legacy, ungated") was removed in Sprint 3.7: ?gen= is ignored. Wardrobe templates tshirt-v5.2 / pants-v2 still name
// the T-shirt and pants families and are shown on this generation.
export const GENERATIONS = {
  "v5.3": { label: "v5.3 / pants-v3.1", top: "tshirt-v5.3", bottom: "pants-v3.1", topVariant: "v5.3", bottomVariant: "pants-v3.1", topSizesDir: "sizes", bottomSizesDir: "sizes", topTexture: "shirt-v3", bottomTexture: "pants-v3", layout: "v3" },
} as const;
export type Generation = keyof typeof GENERATIONS;
export const DEFAULT_GENERATION: Generation = "v5.3";

// Wardrobe templates name a garment family; every T-shirt or pants template is shown in the active generation.
export const TOP_TEMPLATES: readonly string[] = ["tshirt-v5.3", "tshirt-v5.2"];
export const BOTTOM_TEMPLATES: readonly string[] = ["pants-v3", "pants-v2", "pants-basic-v2"];
export const isTopTemplate = (template: string | null | undefined) => TOP_TEMPLATES.includes(template ?? "");
export const isBottomTemplate = (template: string | null | undefined) => BOTTOM_TEMPLATES.includes(template ?? "");

/** The template a new piece of this category starts with: the default generation's T-shirt or pants, none otherwise. */
export function defaultTemplate(category: string): string | null {
  return category === "top" ? "tshirt-v5.3" : category === "bottom" ? "pants-v3" : null;
}

/** The template after the piece's category changes: an empty template, or a T-shirt / pants template that does not fit the
 *  new category, becomes the new category's default; a fitting template, or any other template typed in, is kept. */
export function templateForCategory(category: string, template: string | null): string | null {
  if (template && !isTopTemplate(template) && !isBottomTemplate(template)) return template;
  const fits = category === "top" ? isTopTemplate(template) : category === "bottom" ? isBottomTemplate(template) : false;
  return fits ? template : defaultTemplate(category);
}

/** The UV layout a template's textures are painted in (a texture only fits a mesh with that layout). */
export function templateLayout(template: string | null | undefined): "v3" | "v2" | null {
  return template === "tshirt-v5.3" || template === "pants-v3" ? "v3" : template === "tshirt-v5.2" || template === "pants-v2" || template === "pants-basic-v2" ? "v2" : null;
}

/** The size-file garment name (fit.json "garment") of a wardrobe template in a generation, or null if unsupported. */
export function garmentForTemplate(template: string | null | undefined, generation: Generation = DEFAULT_GENERATION): string | null {
  return isTopTemplate(template) ? GENERATIONS[generation].top : isBottomTemplate(template) ? GENERATIONS[generation].bottom : null;
}
