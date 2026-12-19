import type { MessageKey } from '@monstera/shared';

/**
 * Where a command appears — declared BY the command, never by the surface.
 *
 * §7: *"Placements are part of the command, not of the surface. A projection
 * needs data to project from, so every command declares where it appears."* A
 * surface that decided its own contents would be the second wiring place the
 * registry exists to forbid, and `check:secondwiring` scans for exactly that.
 *
 * ## Why the union is the exhaustiveness anchor
 *
 * ADR-0029 Decision 4: a projection is only a projection if nothing else can
 * add to it, and the cheapest *you have not finished* signal is a `never` case.
 * Every surface narrows on `placement.surface` and ends in one, so **adding a
 * variant here fails to compile in every surface that has not handled it**.
 *
 * That property is the whole reason this union lives in its own module rather
 * than beside `UiCommand`: the surfaces import it and the commands import it,
 * and a cycle between them would be resolved by someone duplicating the union.
 */

/**
 * The eight feature sections of §10.3's left rail, in rail order.
 *
 * A literal union rather than an enum, and the array below is the runtime half:
 * §7 says `SectionId` is *exactly* the eight sections, so a ninth is a change to
 * the layout anatomy and not to a command.
 */
export type SectionId = (typeof SECTION_IDS)[number];

/**
 * The sections in rail order, which is also ribbon order — the owner's v5 order
 * ([ADR-0105](../../../../docs/DECISIONS/0105-the-section-rails-order-is-the-owners-v5-order.md)).
 *
 * Ordered because the ribbon renders them in this sequence and a `Set` would
 * not say so; the ORDER is data the projection needs, and deriving it from
 * object key order elsewhere would make it depend on a declaration nobody reads
 * as ordering. A literal tuple, so `SectionId` and the setting that remembers the
 * active section are both read off this one list rather than spelling it again.
 */
export const SECTION_IDS = ['home', 'organize', 'edit', 'comment', 'forms', 'protect', 'review', 'tools'] as const;

/**
 * Where on the start screen a command sits (ARCHITECTURE §7, ADR-0068): the button under the hero, the grid of
 * feature shortcuts, or the footer beside the screen's own text. A slot and not an `order` range, because a range is a
 * convention in numbers that no type and no single placement shows.
 */
export type StartScreenSlot = 'primary' | 'shortcut' | 'footer';

/**
 * Where a context menu was opened. §7's five contexts; `object` is Edit object's selected object (ADR-0153), and `field`
 * the fields *Edit fields* has selected (ADR-0226 Decision 7). `mark` is the redaction mark the right press landed on,
 * selected or not (`CommandContext.pressedMark`).
 */
export type MenuContext = 'page' | 'annotation' | 'selection' | 'tab' | 'object' | 'field' | 'mark';

/** How a ribbon placement is drawn (ADR-0194). */
export type RibbonSize = 'large' | 'small' | 'icon';

/**
 * One place a command appears.
 *
 * `order` is a number rather than a position in an array because two features
 * that never see each other's code have to interleave — §7's example is
 * Highlight living in Home › Quick tools, Comment › Markup and the annotation
 * context menu at once. Ties are broken by id, so a projection is deterministic
 * even when two features pick the same number, which they will.
 */
export type Placement =
  | {
      readonly surface: 'ribbon';
      readonly section: SectionId;
      /**
       * The captioned group this command sits in, as a catalogue key.
       *
       * **A `MessageKey` and not a `string`** (ARCHITECTURE amendment,
       * 2026-09-08). §10.3 puts this on screen as the group's caption, so a
       * plain string here is a visible user-facing literal reaching the ribbon
       * through the one door the JSX lint rule cannot see — a variable. Free-
       * form is preserved, which is what §7 needs so two features that never
       * see each other's code can interleave; a `MessageKey` is a branded
       * string, so ordering and map keying are unchanged.
       */
      readonly group: MessageKey;
      readonly order: number;
      /**
       * `'secondary'` makes the tool one that folds FIRST: it sits after the group's primaries and is drawn in
       * the row while there is room, in the group's *More* when there is not; absent is primary
       * ([ADR-0098](../../../../docs/DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md)
       * and its correction of 2026-10-02).
       * The owner's design draws fewer tools per group than are placed there and folds the less-used
       * ones, and which those are is a fact about this command IN THIS GROUP — Highlight is primary
       * in two groups at once — so it is on the placement.
       */
      readonly prominence?: 'secondary';
      /**
       * How big the tool is drawn IN THIS GROUP ([ADR-0194](../../../../docs/DECISIONS/0194-a-ribbon-placement-may-be-small-and-a-run-of-small-tools-draws-as-columns.md)):
       * `large` (absent) is a glyph over its caption; `small` is a glyph beside its caption, stacked with the small tools
       * next to it; `icon` is the glyph alone, named by its caption and described by its full title. Consecutive
       * entries of one small size are gathered into columns of at most three by `ribbonUnits`, never by the surface.
       */
      readonly size?: RibbonSize;
      /**
       * Placements in one group naming the same `menu` draw as ONE captioned button that opens them
       * ([ADR-0101](../../../../docs/DECISIONS/0101-a-ribbon-placement-may-name-a-menu.md)) — the owner's
       * Forms › Data is *Export* and *Import* over six format commands. Never with `'secondary'`: a menu's
       * members are one button where the first falls, and a secondary is a button of its own after the
       * primaries, so a member cannot be both; the registry refuses the pair.
       */
      readonly menu?: MessageKey;
      /**
       * The menu's FACE runs a member ([ADR-0241](../../../../docs/DECISIONS/0241-a-ribbon-menu-may-run-its-last-choice-from-its-face.md)):
       * the one chosen last from this menu in this window, its first by `order` until then, with a chevron beside
       * it that opens the menu. Edit object is one mode with four filters, so a press on its face means *turn the
       * mode on*; Forms › Data's formats have no obvious member and declare nothing. Every placement naming the
       * menu declares the same, and only with `menu`; the registry refuses either mistake.
       */
      readonly menuRuns?: 'last';
    }
  | { readonly surface: 'quick-toolbar'; readonly order: number }
  | { readonly surface: 'context-menu'; readonly context: MenuContext; readonly order: number }
  | { readonly surface: 'start-screen'; readonly slot: StartScreenSlot; readonly order: number }
  | StatusBarPlacement
  | MenuBarCommandsPlacement
  | RailPlacement
  | PropertiesPlacement
  | CertificationLinePlacement
  | MenuBarPlacement;

/** The menu bar's own menus (ADR-0107); the section menus between View and Window are the ribbon's sections. */
export type MenuBarMenu = 'file' | 'edit' | 'view' | 'window' | 'help';

/**
 * An item in one of the menu bar's APPLICATION menus ([ADR-0107](../../../../docs/DECISIONS/0107-the-menu-bar-is-a-projection.md)).
 * `group` numbers the runs between separators, in order; a group with a caption (View's *Layout*, *Theme*, *Zoom*) takes
 * it from its placements, and two placements in one group naming different captions are refused by the registry. A
 * section's menu is its ribbon section and needs no placement.
 */
export interface MenuBarPlacement {
  readonly surface: 'menu-bar';
  readonly menu: MenuBarMenu;
  readonly group: number;
  readonly order: number;
  readonly caption?: MessageKey | undefined;
  /**
   * The submenu this command is drawn INSIDE, after the submenu's own values and a separator
   * ([ADR-0143](../../../../docs/DECISIONS/0143-file-recent-is-the-menu-rows-own-value-control-and-main-keeps-ten.md)).
   * The submenu sits in this placement's menu and group, where its first member's `order` falls; every placement
   * naming one submenu names the same menu and group, which the registry holds.
   */
  readonly submenu?: MenuBarSubmenu | undefined;
}

/**
 * A submenu of an application menu. A CLOSED union rather than a caption, because the menu row draws each submenu's
 * own values — File › Recent's files — so a submenu the row cannot draw is a compile error there, not an empty list.
 */
export type MenuBarSubmenu = 'recent';

/**
 * A button at the FOOT of the right panel's Properties tab, drawn while marks are selected
 * ([ADR-0102](../../../../docs/DECISIONS/0102-a-selection-survives-a-command-that-keeps-the-walk.md)).
 * The owner's v5-02 draws *Reply* and *Delete* there. Each is drawn while its own `when` holds, so a
 * foot never offers a command the context menu has hidden.
 */
export interface PropertiesPlacement {
  readonly surface: 'properties';
  readonly order: number;
}

/**
 * A button on the line at the top of a certified document, and of its copy
 * ([ADR-0295](../../../../docs/DECISIONS/0295-the-certification-line-projects-the-commands-placed-on-it.md),
 * the line ADR-0291's amendment built). *Check signatures* is drawn there; the line names no command itself.
 */
export interface CertificationLinePlacement {
  readonly surface: 'certification-line';
  readonly order: number;
}

/**
 * An icon button at the FOOT of the section rail, below the eight sections
 * ([ADR-0098](../../../../docs/DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md)).
 * The owner's design draws Settings there on every document screen. Labelled in Ribbon mode as the
 * sections are, icon-only in Studio; not drawn in Focus, which draws no rail.
 */
export interface RailPlacement {
  readonly surface: 'rail';
  readonly order: number;
}

/**
 * A labelled button at the CENTRE OF THE MENU ROW (ARCHITECTURE §7 and §10.3,
 * [ADR-0113](../../../../docs/DECISIONS/0113-the-applications-own-commands-sit-at-the-centre-of-the-menu-row.md),
 * which moved them from the title bar that [ADR-0095](../../../../docs/DECISIONS/0095-the-title-bar-projects-the-applications-own-commands.md)
 * placed them in).
 *
 * The owner puts Donate and Rate Us there, centred on the window's top row, so the tab row below keeps
 * its whole width for the open documents. Each is an ordinary command.
 *
 * **`tone` is here rather than on the command** because a bar that chose a colour by reading a command's
 * id would be the hand-maintained layout table this union exists to forbid, one field narrower. It is
 * also not a property of the command: Donate is gold here and an ordinary item in the Help menu. `gold`
 * and `violet` are the owner's brand tones, which do not follow the accent; `plain` is the row's
 * ordinary outlined button, for a notice such as *Update available* that is not an appeal.
 */
export interface MenuBarCommandsPlacement {
  readonly surface: 'menu-bar-commands';
  readonly tone: 'gold' | 'violet' | 'plain';
  readonly order: number;
}

/**
 * A status-bar button, DISCRIMINATED BY CLUSTER (ARCHITECTURE §7, ADR-0067 and its 2026-09-15
 * correction). Each cluster's `side` is exactly the gaps between the bar's own controls in that
 * cluster, so a gap that does not exist cannot be spelt:
 *
 * - `navigation` — `before` or `after` the page field;
 * - `zoom` — `before` the slider, `between` the slider and the percentage, `after` the percentage,
 *   which is what renders §10.3's *"zoom-out button · slider · zoom-in button · current percentage ·
 *   fit mode"*;
 * - `chrome` — the commands about the chrome itself. No control of the bar's own, so no `side`.
 */
export type StatusBarPlacement =
  | {
      readonly surface: 'status-bar';
      readonly cluster: 'navigation';
      readonly side: 'before' | 'after';
      readonly order: number;
    }
  | {
      readonly surface: 'status-bar';
      readonly cluster: 'zoom';
      readonly side: 'before' | 'between' | 'after';
      readonly order: number;
    }
  | { readonly surface: 'status-bar'; readonly cluster: 'chrome'; readonly order: number };

/** §10.3's status-bar groups (ADR-0067). */
export type StatusBarCluster = StatusBarPlacement['cluster'];

/** Every `surface` tag, for a projection that needs to name the one it is. */
export type SurfaceId = Placement['surface'];

/**
 * The section menus, in v5-14's order, which is the prototype's and not the rail's (ADR-0107). Home is not a menu: its
 * tools are placed on the application menus. Edit is a section too, and its menu is the Edit application menu.
 */
export const MENU_BAR_SECTIONS = ['organize', 'comment', 'forms', 'review', 'protect', 'tools'] as const satisfies readonly SectionId[];

/** A menu on the bar: an application menu, or a ribbon section's. */
export type MenuId = MenuBarMenu | (typeof MENU_BAR_SECTIONS)[number];

/**
 * Which menu a placement puts its command in — THE ONE RULE (B3a), taken by the menu bar's projection and by the
 * registry's check that no menu names two items alike: an application menu by its placement, the Edit menu for the
 * Edit section, a section's own menu for the sections that are menus, and none for Home or any other surface.
 */
export function menuOf(placement: Placement): MenuId | undefined {
  if (placement.surface === 'menu-bar') return placement.menu;
  if (placement.surface !== 'ribbon') return undefined;
  if (placement.section === 'edit') return 'edit';
  return (MENU_BAR_SECTIONS as readonly SectionId[]).includes(placement.section)
    ? (placement.section as (typeof MENU_BAR_SECTIONS)[number])
    : undefined;
}
