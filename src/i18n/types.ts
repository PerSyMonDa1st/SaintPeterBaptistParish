import type { enDictionary } from "./dictionaries/en";

export type DeepString<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly DeepString<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepString<T[K]> }
      : T;

export type Dictionary = DeepString<typeof enDictionary>;
