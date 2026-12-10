export type HouseStyle = {
  id: string; label: string; roof: "gable" | "hip" | "swept" | "parapet";
  material: "plaster" | "timber" | "stone" | "adobe";
  porch?: boolean; raised?: boolean; shutters?: boolean; balcony?: boolean;
  halfTimber?: boolean; chimney?: boolean;
};
export type HouseProfile = {
  styles: readonly HouseStyle[]; walls: readonly string[]; roof: string; trim: string;
};
const style = (id: string, label: string, roof: HouseStyle["roof"], material: HouseStyle["material"],
  details: Partial<HouseStyle> = {}): HouseStyle => ({ id, label, roof, material, ...details });
const profile = (styles: readonly HouseStyle[], walls: readonly string[], roof: string, trim: string): HouseProfile =>
  ({ styles, walls, roof, trim });

/** Domestic architectural inspirations, mixed within the route's broad regions. */
export const REGIONAL_HOUSES: Readonly<Record<string, HouseProfile>> = {
  "oceania": profile([
    style("weatherboard", "Weatherboard veranda cottage", "gable", "timber", { porch: true }),
    style("island-timber", "Raised island timber home", "hip", "timber", { porch: true, raised: true }),
  ], ["#abb9ab", "#c4b99d", "#87a6a5"], "#647c83", "#dfcba5"),
  "east-asia": profile([
    style("swept-timber", "Timber home with swept tiled eaves", "swept", "timber", { shutters: true }),
    style("asian-veranda", "Shuttered veranda home", "hip", "plaster", { porch: true, shutters: true }),
  ], ["#b6a58d", "#a0b2a6", "#c7b69e"], "#667e82", "#be8d69"),
  "south-west-asia": profile([
    style("plaster-parapet", "Plastered parapet home", "parapet", "plaster", { shutters: true }),
    style("tiled-veranda", "Tiled veranda house", "hip", "plaster", { porch: true }),
  ], ["#d1b38c", "#c4aa9d", "#b8b79c"], "#aa7868", "#a4b6ad"),
  "east-south-africa": profile([
    style("stucco-veranda", "Stucco veranda cottage", "hip", "plaster", { porch: true }),
    style("whitewashed-gable", "Whitewashed gabled home", "gable", "plaster", { shutters: true, chimney: true }),
  ], ["#cfccb4", "#c3b599", "#a4b7ac"], "#888b80", "#7eaca3"),
  "eastern-europe": profile([
    style("painted-timber", "Painted timber cottage", "gable", "timber", { shutters: true, chimney: true }),
    style("steep-plaster", "Steep tiled plaster cottage", "gable", "plaster", { shutters: true, chimney: true }),
  ], ["#9cafa7", "#beac98", "#91a6b8"], "#9a7274", "#d7c49f"),
  "central-north-europe": profile([
    style("timber-frame", "Timber-framed cottage", "gable", "plaster", { halfTimber: true, chimney: true }),
    style("chalet", "Wooden chalet", "gable", "timber", { balcony: true, chimney: true }),
  ], ["#c8bba1", "#ad9985", "#a6b5a3"], "#7a7676", "#d9c4a2"),
  "western-europe": profile([
    style("stone-cottage", "Stone cottage", "gable", "stone", { chimney: true }),
    style("shuttered-townhouse", "Shuttered plaster townhouse", "hip", "plaster", { shutters: true, chimney: true }),
  ], ["#b7b3a6", "#b3aaa0", "#b7bca5"], "#7f8695", "#9fb5ac"),
  "west-central-africa": profile([
    style("earth-courtyard", "Earth-toned courtyard-front home", "parapet", "adobe"),
    style("painted-veranda", "Painted veranda house", "hip", "plaster", { porch: true, shutters: true }),
  ], ["#c29b7b", "#b2ad8a", "#a8b4a4"], "#8d7972", "#cfb17c"),
  "eastern-south-america": profile([
    style("colourful-tile", "Colourful tiled plaster home", "hip", "plaster", { shutters: true }),
    style("veranda-townhouse", "Shuttered veranda townhouse", "gable", "plaster", { porch: true, shutters: true }),
  ], ["#c2a4a2", "#9fb7b2", "#d0bd8d"], "#ac7a68", "#d8c9a5"),
  "andean-south-america": profile([
    style("adobe-tile", "Adobe-style tiled cottage", "gable", "adobe", { shutters: true }),
    style("andean-balcony", "Stone and plaster balcony home", "gable", "stone", { balcony: true }),
  ], ["#c5ac90", "#bbad9b", "#b8a39d"], "#a47770", "#bd9974"),
  "central-america-caribbean": profile([
    style("bright-courtyard", "Bright stucco courtyard-front home", "parapet", "plaster", { shutters: true }),
    style("caribbean-veranda", "Timber veranda cottage", "hip", "timber", { porch: true, shutters: true, raised: true }),
  ], ["#b2c3ae", "#c3a6af", "#cfbe91"], "#9d7a73", "#d6c7a4"),
  "north-america": profile([
    style("clapboard-porch", "Clapboard porch house", "gable", "timber", { porch: true, chimney: true }),
    style("timber-stone", "Timber and stone cabin", "gable", "stone", { halfTimber: true, chimney: true }),
  ], ["#a4b6b4", "#bca493", "#a5b5a0"], "#7e7d88", "#d7c5a7"),
};
export const DEFAULT_HOUSES = profile([
  REGIONAL_HOUSES["western-europe"].styles[0], REGIONAL_HOUSES["central-north-europe"].styles[1],
], ["#a9b6b0", "#b8a39b", "#b7b49c"], "#788391", "#d9c7a5");
