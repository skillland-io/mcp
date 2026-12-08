import type { Grade, Rule } from "@skillland/validator";

/** One skill in the index, in the shape of the public https://skillland.io/skills.json. */
export interface IndexSkill {
  /** `owner/repo/skill`. */
  id: string;
  name: string;
  /** `owner/repo`. */
  source: string;
  /** The skill's Skillland report page. */
  url: string;
  repo: string;
  /** The skill's folder on GitHub, when known. */
  skillUrl?: string | null;
  /** Category slug. */
  purpose: string;
  description?: string | null;
  installs: number;
  stars?: number | null;
  official: boolean;
  /** True for skills taken from GitHub rather than the install list: they show stars, not installs. */
  fromGitHub?: boolean;
  score: number | null;
  grade: Grade | null;
  /** Every rule the skill fails, notes included. */
  failedRules: string[];
}

export interface Category {
  slug: string;
  label: string;
}

export interface SkillIndex {
  /** Snapshot date, `YYYY-MM-DD`. */
  generatedAt: string;
  /** Validator version that scored the index. */
  validator: string | null;
  total: number;
  skills: IndexSkill[];
  categories: Category[];
}

/** The long explanation of a rule, when the host has one written for people. */
export interface RuleGuide {
  whyHeading: string;
  fixHeading: string;
  why: string;
  fix: string;
  /** True when the text carries its own example. */
  written: boolean;
}

/** What a tool call reports to `onTool`: never the skill text or the caller. */
export interface ToolEvent {
  tool: "validate_skill" | "explain_rule" | "search_skills";
  /** validate_skill: the grade. */
  grade?: string;
  /** validate_skill: whether other folder files were sent. */
  input?: "folder" | "skill-md";
  /** search_skills: the query and how many skills matched. */
  query?: string;
  matched?: number;
}

export interface SkillServerOptions {
  /**
   * The scored skill index for search_skills and rule counts. A function is called on each use,
   * so a host can swap the data without making a new server. `null` when it couldn't be loaded:
   * validate_skill and explain_rule still work.
   */
  index: SkillIndex | null | (() => SkillIndex | null);
  /** Long rule explanations. Without it, explain_rule uses the validator's own text. */
  ruleGuide?: (rule: Rule) => RuleGuide | undefined;
  /** Base URL for report and rule links. Default https://skillland.io. */
  siteUrl?: string;
  /** Installed validator version, shown under each report. Found automatically when left out. */
  validatorVersion?: string;
  /** Called after each tool call, for counting. */
  onTool?: (event: ToolEvent) => void;
}
