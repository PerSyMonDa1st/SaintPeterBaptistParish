import type { Dictionary } from "../../types";
import { tlCommon } from "./common";
import { tlHome } from "./home";
import { tlInfo } from "./info";
import { tlServices } from "./services";

export const tlDictionary: Dictionary = {
  common: tlCommon,
  home: tlHome,
  ...tlInfo,
  ...tlServices,
};
