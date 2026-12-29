/** All lengths in the app are whole sixteenths of an inch unless a name says otherwise. */

/** One material (D) record from a KSS file. */
export interface Part {
  drawing: string;
  mark: string;
  /** Total for the whole job, as written in the file. */
  qty: number;
  type: string;
  size: string;
  grade: string;
  len: number;
  finish: string;
  desc: string;
}

/** One drawing (assembly) with everything on it. */
export interface Drawing {
  mark: string;
  rev: string;
  /** How many of this drawing the job needs. */
  qty: number;
  /** Sequence number -> how many of this drawing are in it. */
  sequences: Record<string, number>;
  camber: string;
  welded: boolean;
  parts: Part[];
}

export interface KssFile {
  jobNumber: string;
  jobName: string;
  source: string;
  exportedOn: string;
  drawings: Drawing[];
  warnings: string[];
}

export interface StockLength {
  id: string;
  len: number;
  /** null means as many as needed. */
  qty: number | null;
  loc: string;
  heat: string;
}

export interface Cut {
  key: string;
  qty: number;
}

/** `count` identical bars, each cut the same way. */
export interface Bar {
  len: number;
  count: number;
  cuts: Cut[];
  drop: number;
  loc: string;
  heat: string;
  /** Cut from a limited piece already in the yard, so nothing to buy. */
  yard: boolean;
}

export interface GroupNest {
  /** Fingerprint of the inputs, used to tell when a nest is out of date. */
  signature: string;
  bars: Bar[];
  unnested: Cut[];
}

export interface LineOverride {
  /** Replaces the automatic PO REF text. */
  poRef?: string;
  exclude?: boolean;
}

export interface Batch {
  id: string;
  number: number;
  remark: string;
  createdAt: string;
  /** Drawing mark -> how many of it are in this batch. */
  drawings: Record<string, number>;
  overrides: Record<string, LineOverride>;
  /** Plate sizes (group key + width) the user wants cut from flat bar. */
  asBar: Record<string, boolean>;
  /** Stock lengths chosen for a profile, replacing the defaults. */
  stock: Record<string, StockLength[]>;
  nests: Record<string, GroupNest>;
  nestedAt: string | null;
}

export interface Job {
  id: string;
  schema: 1;
  number: string;
  name: string;
  customer: string;
  location: string;
  createdAt: string;
  updatedAt: string;
  imports: { file: string; at: string; exportedOn: string }[];
  drawings: Drawing[];
  batches: Batch[];
}

export interface JobSummary {
  id: string;
  number: string;
  name: string;
  customer: string;
  updatedAt: string;
  drawings: number;
  batches: number;
}

/** How the app looks. A null colour means the built-in one. */
export interface Look {
  theme: 'system' | 'light' | 'dark';
  accent: string | null;
  side: string | null;
  bars: string | null;
}

export interface Settings {
  look: Look;
  /** The user's own logo as a PNG data URL. It lives only in their settings file. */
  logo: string | null;
  company: string;
  /** Default stock lengths in feet, by profile family. */
  stockFeet: Record<string, number[]>;
  /** Saw kerf and end trim in sixteenths. */
  kerf: number;
  trim: number;
  /** Grade in the KSS file -> grade printed on the lists. */
  gradeMap: { from: string; to: string }[];
  includeShopStuds: boolean;
  markD: boolean;
}

export type Category = 'linear' | 'plate' | 'other';

/** One printed line of the short list. */
export interface Line {
  key: string;
  mark: string;
  qty: number;
  description: string;
  len: number;
  /** Plate width; 0 for everything else. */
  width: number;
  grade: string;
  remark: string;
  poRef: string;
  autoPoRef: string;
  excluded: boolean;
  weight: number;
  measure: number;
}

/** Lines that share a profile and grade: one block on the reports. */
export interface Group {
  key: string;
  category: Category;
  family: string;
  /** Title on the cut list, such as "W 27 x 84" or "PL 1/2". */
  title: string;
  grade: string;
  lines: Line[];
  qty: number;
  weight: number;
  /** Linear feet, square feet, or 0. */
  measure: number;
}
