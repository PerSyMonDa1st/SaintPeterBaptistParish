import { enCommon } from "./common";
import { enHome } from "./home";
import { enInfo } from "./info";
import { enServices } from "./services";

export const enDictionary = {
  common: enCommon,
  home: enHome,
  ...enInfo,
  ...enServices,
} as const;
