/**
 * Types for Path of Exile 2 Build Planner `.build` files.
 * Source: https://www.pathofexile.com/developer/docs/game#buildplanner
 * (summarised in docs/faz0-bulgular.md).
 *
 * `Raw*` types describe the file as written: passives and skills may be plain
 * id strings or objects, and `level_interval` may be a single number or a
 * `[min, max]` pair. `Build*` types are the normalised form the app uses.
 */

/** A single level, or an inclusive `[min, max]` range. */
export type RawLevelInterval = number | [number, number];

export interface RawBuildPassiveObject {
  id: string;
  level_interval?: RawLevelInterval;
  /** 0 = both weapon sets, 1 or 2 = that weapon set only. */
  weapon_set?: number;
  additional_text?: string;
}
export type RawBuildPassive = string | RawBuildPassiveObject;

export interface RawBuildSupportObject {
  id: string;
  level_interval?: RawLevelInterval;
  additional_text?: string;
}
export type RawBuildSupport = string | RawBuildSupportObject;

export interface RawBuildSkillObject {
  /** BaseItemTypes path, e.g. `Metadata/Items/Gems/SkillGemHeraldOfAsh`. */
  id: string;
  level_interval?: RawLevelInterval;
  additional_text?: string;
  support_skills?: RawBuildSupport[];
}
export type RawBuildSkill = string | RawBuildSkillObject;

export interface RawBuildInventorySlot {
  /** e.g. `Weapon1`, `Offhand1`, `Helm1`, `BodyArmour1`, `Ring1`, `Ring2`, `Amulet1`, `Belt1`, `Flask1`. */
  inventory_id: string;
  slot_x?: number;
  slot_y?: number;
  level_interval?: RawLevelInterval;
  unique_name?: string;
  additional_text?: string;
}

export interface RawBuild {
  name: string;
  author?: string;
  link?: string;
  description?: string;
  ascendancy?: string;
  passives?: RawBuildPassive[];
  skills?: RawBuildSkill[];
  inventory_slots?: RawBuildInventorySlot[];
}

/** Inclusive level range. Missing intervals become `[1, 100]`. */
export type LevelRange = [number, number];

export interface BuildPassive {
  id: string;
  levels: LevelRange;
  weaponSet: number;
  additionalText?: string;
}

export interface BuildSupport {
  id: string;
  /** Readable name derived from the id, e.g. `Ice Bite`. */
  name: string;
  levels: LevelRange;
  additionalText?: string;
}

export interface BuildSkill {
  id: string;
  name: string;
  levels: LevelRange;
  additionalText?: string;
  supports: BuildSupport[];
}

export interface BuildInventorySlot {
  inventoryId: string;
  slotX: number;
  slotY: number;
  levels: LevelRange;
  uniqueName?: string;
  /** Text with the game's colour markup (`<silver>{…}`). */
  additionalText?: string;
  /** Same text with markup removed. */
  plainText?: string;
}

export interface Build {
  name: string;
  author?: string;
  link?: string;
  description?: string;
  ascendancy?: string;
  passives: BuildPassive[];
  skills: BuildSkill[];
  inventorySlots: BuildInventorySlot[];
}
