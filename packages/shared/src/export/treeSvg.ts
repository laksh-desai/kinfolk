import { cardLabel, lifespanLabel, type CalendarDay } from '../dates/partialDate';
import type { LayoutResult } from '../layout/layoutTypes';
import type { GraphPerson, GraphShape } from '../schemas/graph';

export interface TreeSvgOptions {
  title: string;
  /** Person → the label under their name, usually their relationship to the focus person. */
  relationOf?: (personId: string) => string | null;
  padding?: number;
  /** Bottom left: when this was exported. */
  footer?: string;
  /** Bottom centre. Every export of a family's private details carries it. */
  confidential?: string;
  /** Data URI of the ATS tree, drawn large and faint behind the tree itself. */
  watermark?: string;
  /** Data URI of the full ATS lockup, set in the bottom right corner. */
  logo?: string;
  /** Today, so cards read the same age they do on screen. Without it they show dates. */
  today?: CalendarDay;
  /** Person → their photo as a data URI, drawn beside the name. Null draws their initials. */
  photoOf?: (personId: string) => string | null;
}

/** Ink, paper, and the two colours that mark a person's gender — the app's palette on paper. */
const INK = '#0f1829';
const MUTED = '#46536b';
const LINE = '#d3dae5';
const EDGE = '#67728a';
const NAVY = '#102a5e';
const TINT: Record<string, string> = {
  male: '#17458c',
  female: '#8d2a63',
  other: '#102a5e',
  unknown: '#102a5e',
};

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const truncate = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** The ATS tree's proportions, as trimmed by `buildBrandAssets.mjs`. */
const MARK_ASPECT = 512 / 392;
/** How much of the page the watermark may take, in whichever direction runs out first. */
const MARK_FILL = 0.94;

/** The round picture at the left of every card: the same place and size the screen gives it. */
const AVATAR = { x: 14, y: 12, size: 44 };
const TEXT_X = AVATAR.x + AVATAR.size + 10;
/** A line of a name at 16px beside the picture, and the longest single word kept whole at 12px. */
const NAME_CHARS = 17;
const NAME_LONGEST = 22;

/**
 * Breaks text at spaces over at most `maxLines` lines of about `perLine` characters. One word
 * longer than a line is kept whole up to `longest` characters — the caller sets it smaller —
 * and cut with an ellipsis past that, as is whatever will not fit on the last line.
 */
function wrap(text: string, perLine: number, maxLines: number, longest = perLine): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (current && (current + ' ' + word).length <= perLine) {
      current += ' ' + word;
      continue;
    }
    if (current) lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = lines.slice(maxLines - 1).join(' ');
  return kept.map((line, index) => truncate(line, index === maxLines - 1 && lines.length > maxLines ? perLine : Math.max(perLine, longest)));
}

function initialsOf(person: GraphPerson): string {
  if (person.isPlaceholder && !person.firstName) return '?';
  const letters = [person.firstName, person.lastName].map((part) => (part ?? '').trim().charAt(0)).join('');
  return (letters || '?').toUpperCase();
}

const DASH: Record<string, string> = { solid: '', dashed: ' stroke-dasharray="8 6"', dotted: ' stroke-dasharray="2 5"' };

/**
 * The tree as a standalone SVG for export (SPEC §5.3): the same geometry the canvas draws, in a
 * file that opens anywhere. Pure — no DOM — so it runs in tests and on a server too.
 */
export function treeSvg<P extends GraphPerson>(graph: GraphShape<P>, layout: LayoutResult, options: TreeSvgOptions): string {
  const padding = options.padding ?? 48;
  // A family tree exports many times wider than a screen, and 13px type on a 7,000px page is
  // invisible. The title and the footer grow with the page so they stay small but legible.
  const scale = Math.min(4, Math.max(1, Math.round((Math.max(layout.bounds.width, 320) / 1600) * 2) / 2));
  const headerHeight = Math.round(72 * scale);
  const hasFooter = Boolean(options.footer || options.confidential || options.logo);
  const footerHeight = hasFooter ? Math.round(56 * scale) : 0;
  const width = Math.max(layout.bounds.width, 320) + padding * 2;
  const height = layout.bounds.height + padding * 2 + headerHeight + footerHeight;
  const people = new Map(graph.people.map((person) => [person.id, person]));
  const offsetX = padding - layout.bounds.x;
  const offsetY = padding + headerHeight - layout.bounds.y;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" font-family="Segoe UI, Helvetica, Arial, sans-serif">`,
    `<title>${escape(options.title)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
  ];

  // The ATS tree, centred and faint behind the family: visible on the page, never in the way
  // of a name. Drawn before the tree so every card and connector sits on top of it.
  if (options.watermark) {
    // As large as the page allows without cropping it: the limit is the height on a wide tree
    // and the width on a tall one.
    const roomWidth = width * MARK_FILL;
    // Behind the title as well: the title is dark type on a faint mark, and the band it sits in
    // is a fifth of a wide page that the mark would otherwise never reach.
    const roomHeight = (height - footerHeight) * MARK_FILL;
    const markWidth = Math.min(roomWidth, roomHeight * MARK_ASPECT);
    const markHeight = markWidth / MARK_ASPECT;
    parts.push(
      `<image href="${options.watermark}" x="${Math.round((width - markWidth) / 2)}" y="${Math.round((height - footerHeight - markHeight) / 2)}" width="${Math.round(markWidth)}" height="${Math.round(markHeight)}" opacity="0.07" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }

  // One circle to cut every photo round, and one filter to grey a photo of someone who has died.
  // Each card is drawn in its own translated group, so the same shape serves them all.
  parts.push(
    `<defs><clipPath id="kf-avatar"><circle cx="${AVATAR.x + AVATAR.size / 2}" cy="${AVATAR.y + AVATAR.size / 2}" r="${AVATAR.size / 2}"/></clipPath>`,
    `<filter id="kf-grey"><feColorMatrix type="saturate" values="0"/></filter></defs>`,
  );

  parts.push(
    `<text x="${padding}" y="${Math.round(padding + 8 * scale)}" font-size="${Math.round(28 * scale)}" font-weight="600" fill="${INK}">${escape(options.title)}</text>`,
    `<g transform="translate(${Math.round(offsetX)} ${Math.round(offsetY)})">`,
  );

  for (const union of layout.unions) {
    if (union.path.length > 1) {
      const points = union.path.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
      parts.push(`<polyline points="${points}" fill="none" stroke="${EDGE}" stroke-width="2.5"${DASH[union.style] ?? ''}/>`);
    }
  }
  for (const edge of layout.edges) {
    const points = edge.path.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
    parts.push(`<polyline points="${points}" fill="none" stroke="${EDGE}" stroke-width="2"${DASH[edge.style] ?? ''}/>`);
  }

  for (const node of layout.nodes) {
    const person = people.get(node.personId);
    if (!person) continue;
    const fullName = [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';
    const years = options.today ? cardLabel(person, options.today) : lifespanLabel(person);
    const relation = options.relationOf?.(person.id) ?? null;
    const deceased = person.lifeStatus === 'deceased';
    const tint = TINT[person.gender] ?? NAVY;
    const photo = options.photoOf?.(person.id) ?? null;
    const centre = { x: AVATAR.x + AVATAR.size / 2, y: AVATAR.y + AVATAR.size / 2 };

    // What fits beside the picture: about 17 characters of a name and 22 of smaller type. A
    // card has room for five lines, so a long name or relationship takes a second one before
    // anything is cut — but never both at the cost of running off the bottom.
    const room = Math.max(3, Math.floor((node.height - 20) / 18));
    // A single long word (a double-barrelled surname) stays whole in smaller type, down to 12px.
    let nameLines = wrap(fullName, NAME_CHARS, 2, NAME_LONGEST);
    let relationLines = relation ? wrap(relation, 22, 2) : [];
    const used = () => nameLines.length + (years ? 1 : 0) + relationLines.length;
    if (used() > room && relationLines.length > 1) relationLines = wrap(relation ?? '', 22, 1);
    if (used() > room && nameLines.length > 1) nameLines = wrap(fullName, NAME_CHARS, 1);

    parts.push(
      `<g transform="translate(${Math.round(node.x)} ${Math.round(node.y)})">`,
      `<rect width="${Math.round(node.width)}" height="${Math.round(node.height)}" rx="12" fill="${deceased ? '#eef1f6' : '#ffffff'}" stroke="${person.isPlaceholder ? '#9aa6bb' : LINE}" stroke-width="2"${person.isPlaceholder ? ' stroke-dasharray="6 5"' : ''}/>`,
      // A slim bar in the person's colour: blue for men, pink for women (ADR 033).
      `<rect x="2" y="12" width="5" height="${Math.round(node.height) - 24}" rx="2.5" fill="${tint}"${deceased ? ' opacity="0.55"' : ''}/>`,
    );
    if (photo) {
      parts.push(
        `<image href="${photo}" x="${AVATAR.x}" y="${AVATAR.y}" width="${AVATAR.size}" height="${AVATAR.size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#kf-avatar)"${deceased ? ' filter="url(#kf-grey)"' : ''}/>`,
        `<circle data-avatar="photo" cx="${centre.x}" cy="${centre.y}" r="${AVATAR.size / 2}" fill="none" stroke="${LINE}" stroke-width="1.5"/>`,
      );
    } else {
      parts.push(
        `<circle data-avatar="initials" cx="${centre.x}" cy="${centre.y}" r="${AVATAR.size / 2}" fill="${person.isPlaceholder ? '#ffffff' : tint}" fill-opacity="${person.isPlaceholder ? 1 : 0.12}" stroke="${person.isPlaceholder ? '#9aa6bb' : 'none'}" stroke-width="1.5"${person.isPlaceholder ? ' stroke-dasharray="4 4"' : ''}/>`,
        `<text x="${centre.x}" y="${centre.y + 6}" font-size="16" font-weight="600" text-anchor="middle" fill="${person.isPlaceholder ? MUTED : tint}">${escape(initialsOf(person))}</text>`,
      );
    }
    let baseline = 28;
    for (const line of nameLines) {
      const size = line.length > NAME_CHARS ? Math.max(12, Math.floor((16 * NAME_CHARS) / line.length)) : 16;
      parts.push(`<text x="${TEXT_X}" y="${baseline}" font-size="${size}" font-weight="600" fill="${INK}">${escape(line)}</text>`);
      baseline += 19;
    }
    if (years) {
      parts.push(`<text x="${TEXT_X}" y="${baseline}" font-size="13" fill="${MUTED}">${escape(years)}</text>`);
      baseline += 17;
    }
    for (const line of relationLines) {
      parts.push(`<text x="${TEXT_X}" y="${baseline}" font-size="13" fill="${NAVY}">${escape(line)}</text>`);
      baseline += 16;
    }
    parts.push('</g>');
  }

  parts.push('</g>');

  // The foot of every export: when it was made, that it is confidential, and whose it is.
  if (hasFooter) {
    const baseline = Math.round(height - 20 * scale);
    parts.push(`<line x1="${padding}" y1="${Math.round(height - footerHeight)}" x2="${Math.round(width - padding)}" y2="${Math.round(height - footerHeight)}" stroke="${LINE}" stroke-width="1"/>`);
    if (options.footer) parts.push(`<text x="${padding}" y="${baseline}" font-size="${Math.round(13 * scale)}" font-weight="500" fill="${MUTED}">${escape(options.footer)}</text>`);
    if (options.confidential) {
      parts.push(
        `<text x="${Math.round(width / 2)}" y="${baseline}" font-size="${Math.round(13 * scale)}" font-weight="700" letter-spacing="${(2.4 * scale).toFixed(1)}" text-anchor="middle" fill="${NAVY}">${escape(options.confidential)}</text>`,
      );
    }
    if (options.logo) {
      const logoHeight = Math.round(34 * scale);
      const logoWidth = logoHeight * (900 / 214);
      parts.push(
        `<image href="${options.logo}" x="${Math.round(width - padding - logoWidth)}" y="${Math.round(height - footerHeight + (footerHeight - logoHeight) / 2)}" width="${Math.round(logoWidth)}" height="${logoHeight}" preserveAspectRatio="xMidYMid meet"/>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}
