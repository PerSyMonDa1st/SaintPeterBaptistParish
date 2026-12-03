import type { Dictionary } from "../../types";
import { bclCommon } from "./common";
import { bclHome } from "./home";
import { bclInfo } from "./info";
import { bclServices } from "./services";

export const bclDictionary: Dictionary = {
  common: bclCommon,
  home: bclHome,
  ...bclInfo,
  ...bclServices,
};
