import { ageOn, formatNumericDate, type CalendarDay } from '../dates/partialDate';
import { createKinshipResolver } from '../kinship/resolveKinship';
import type { LayoutNode, LayoutResult } from '../layout/layoutTypes';
import type { GraphPerson, GraphShape } from '../schemas/graph';

export interface TreeSvgOptions {
  title: string;
  /** Optional override for a person's relationship label relative to the focus person. */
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
  /** Today, so cards read the same age they do on screen. */
  today?: CalendarDay;
  /** Person → their photo as a data URI, drawn beside the name. Null draws silhouette. */
  photoOf?: (personId: string) => string | null;
}

/** Classic ATS print palette + distinct lighter/grayed-out deceased palette. */
const INK = '#1e2430';
const MUTED = '#374151';
const BORDER = '#2b3240';
const SILHOUETTE = '#3b3838';

const DECEASED_CARD_BG = '#e4e7ec';
const DECEASED_INK = '#525b6b';
const DECEASED_MUTED = '#6b7280';
const DECEASED_BORDER = '#7c8594';
const DECEASED_SILHOUETTE = '#7b818c';

const TINT: Record<string, string> = {
  male: '#89CFF0',
  female: '#FE8F8E',
  other: '#d6dde8',
  unknown: '#d6dde8',
};

/** Noticeably lighter, gray-washed baby blue & coral pink for deceased cards. */
const DECEASED_TINT: Record<string, string> = {
  male: '#c8dce8',
  female: '#ebd0d2',
  other: '#d5dae2',
  unknown: '#d5dae2',
};

/**
 * Immediate-family relationship labels shown on exported cards so relatives with similar or
 * identical names (e.g. Daughter vs. Step-daughter, Son vs. Grandson) are unmistakable.
 */
const IMMEDIATE_RELATION_PATTERN =
  /^(?:(?:late|former|adoptive|adopted|foster|half|step|maternal|paternal)[\s-]+)*(?:husband|wife|spouse|partner|father|mother|parent|son|daughter|child|brother|sister|sibling|grandson|granddaughter|grandchild|grandfather|grandmother|grandparent|son-in-law|daughter-in-law|father-in-law|mother-in-law)(?:\s*\(separated\))?$/i;

function immediateFamilyLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^self$/i.test(trimmed)) return null;
  return IMMEDIATE_RELATION_PATTERN.test(trimmed) ? trimmed : null;
}

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const truncate = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** The ATS tree's proportions, as trimmed by `buildBrandAssets.mjs`. */
const MARK_ASPECT = 512 / 392;
/** How much of the page the watermark may take, in whichever direction runs out first. */
const MARK_FILL = 0.92;

const NAME_CHARS = 18;
const NAME_LONGEST = 24;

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

function formatPrintHeading(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) return 'FAMILY TREE';
  const upper = trimmed.toUpperCase();
  if (upper.includes('FAMILY TREE')) return upper.startsWith('THE ') ? upper : `THE ${upper}`;
  const withoutFamily = upper.replace(/\s+FAMILY$/, '');
  return withoutFamily.startsWith('THE ') ? `${withoutFamily} FAMILY TREE` : `THE ${withoutFamily} FAMILY TREE`;
}

/** Primary status/age line: "Deceased" for deceased members, "Age X" for living members. */
function exportStatusOrAgeLine(person: GraphPerson, today?: CalendarDay): string | null {
  if (person.lifeStatus === 'deceased') {
    const deathText = formatNumericDate(person.deathDate, null);
    return deathText ? `Deceased (${deathText})` : 'Deceased';
  }
  if (!today) return null;
  const birth = person.birthDate ?? (person.birthYear ? { year: person.birthYear, month: null, day: null, approximate: false } : null);
  if (!birth) return null;
  const age = ageOn(birth, today);
  if (!age) return null;
  return age.exact ? `Age ${age.years}` : `Age ~${age.years}`;
}

const DASH: Record<string, string> = { solid: '', dashed: ' stroke-dasharray="7 5"', dotted: ' stroke-dasharray="2 4"' };

/** Head-and-shoulders portrait silhouette centered inside a `w x h` box. */
function silhouetteSvg(x: number, y: number, w: number, h: number, fill = SILHOUETTE): string {
  const cx = x + w / 2;
  const scale = Math.min(w, h);
  const headR = scale * 0.165;
  const headCy = y + h * 0.37;
  const neckW = scale * 0.11;
  const shoulderTop = headCy + headR * 1.15;
  const bottomY = y + h * 0.84;
  const halfBust = w * 0.36;
  const d = [
    `M ${(cx - halfBust).toFixed(1)} ${bottomY.toFixed(1)}`,
    `L ${(cx - halfBust).toFixed(1)} ${(bottomY - scale * 0.08).toFixed(1)}`,
    `C ${(cx - halfBust).toFixed(1)} ${(shoulderTop + scale * 0.05).toFixed(1)}, ${(cx - neckW).toFixed(1)} ${(shoulderTop + scale * 0.04).toFixed(1)}, ${(cx - neckW).toFixed(1)} ${(headCy + headR * 0.85).toFixed(1)}`,
    `L ${(cx + neckW).toFixed(1)} ${(headCy + headR * 0.85).toFixed(1)}`,
    `C ${(cx + neckW).toFixed(1)} ${(shoulderTop + scale * 0.04).toFixed(1)}, ${(cx + halfBust).toFixed(1)} ${(shoulderTop + scale * 0.05).toFixed(1)}, ${(cx + halfBust).toFixed(1)} ${(bottomY - scale * 0.08).toFixed(1)}`,
    `L ${(cx + halfBust).toFixed(1)} ${bottomY.toFixed(1)}`,
    'Z',
  ].join(' ');
  return [
    `<ellipse cx="${cx.toFixed(1)}" cy="${headCy.toFixed(1)}" rx="${(headR * 0.88).toFixed(1)}" ry="${(headR * 1.05).toFixed(1)}" fill="${fill}"/>`,
    `<path d="${d}" fill="${fill}"/>`,
  ].join('');
}

/** Finds partner node pairs belonging to a union so an outer couple frame can wrap adjacent partners. */
function findUnionPartnerBoxes(
  graph: GraphShape<GraphPerson>,
  nodesByPerson: Map<string, LayoutNode>,
): Map<string, { x: number; y: number; width: number; height: number }> {
  const boxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  const unionRecords = (graph as unknown as { unions?: ReadonlyArray<{ id: string; partnerAId?: string; partnerBId?: string | null; person1Id?: string; person2Id?: string | null }> }).unions ?? [];
  const pad = 10;
  for (const u of unionRecords) {
    const idA = u.partnerAId ?? u.person1Id;
    const idB = u.partnerBId ?? u.person2Id;
    if (!idA || !idB) continue;
    const nodeA = nodesByPerson.get(idA);
    const nodeB = nodesByPerson.get(idB);
    if (!nodeA || !nodeB) continue;
    if (Math.abs(nodeA.y - nodeB.y) > 20) continue;
    const left = Math.min(nodeA.x, nodeB.x);
    const right = Math.max(nodeA.x + nodeA.width, nodeB.x + nodeB.width);
    if (right - left > (nodeA.width + nodeB.width) * 1.65) continue;
    const top = Math.min(nodeA.y, nodeB.y);
    const bottom = Math.max(nodeA.y + nodeA.height, nodeB.y + nodeB.height);
    boxes.set(u.id, {
      x: left - pad,
      y: top - pad,
      width: right - left + pad * 2,
      height: bottom - top + pad * 2,
    });
  }
  return boxes;
}

/**
 * The tree as a standalone SVG for export (SPEC §5.3), styled after the classic ATS family tree print sheet.
 */
export function treeSvg<P extends GraphPerson>(graph: GraphShape<P>, layout: LayoutResult, options: TreeSvgOptions): string {
  const padding = options.padding ?? 64;
  const baseWidth = Math.max(layout.bounds.width, 680);
  const scale = Math.min(4, Math.max(1, Math.round((baseWidth / 1400) * 2) / 2));
  const headerHeight = Math.round(92 * scale);
  const hasFooter = Boolean(options.footer || options.confidential || options.logo);
  const footerHeight = hasFooter ? Math.round(72 * scale) : 0;

  const contentSpan = layout.bounds.width;
  const innerWidth = Math.max(contentSpan, 680);
  const width = innerWidth + padding * 2;
  const minInnerHeight = Math.round(innerWidth * 0.56);
  const treeVerticalPad = Math.max(0, Math.round((minInnerHeight - layout.bounds.height) / 2));
  const height = Math.max(layout.bounds.height, minInnerHeight) + padding * 2 + headerHeight + footerHeight;

  const people = new Map(graph.people.map((person) => [person.id, person]));
  const nodesByPerson = new Map(layout.nodes.map((node) => [node.personId, node]));
  const focusPersonId = (graph as { focusPersonId?: string | null }).focusPersonId ?? null;
  const fallbackResolver = !options.relationOf && focusPersonId ? createKinshipResolver(graph) : null;
  const resolveImmediateRelation = (personId: string): string | null => {
    const raw =
      options.relationOf?.(personId) ??
      (fallbackResolver && focusPersonId && personId !== focusPersonId ? fallbackResolver(focusPersonId, personId).label : null);
    return immediateFamilyLabel(raw);
  };

  const offsetX = Math.round((width - contentSpan) / 2 - layout.bounds.x);
  const offsetY = Math.round(padding + headerHeight + treeVerticalPad - layout.bounds.y);

  const heading = formatPrintHeading(options.title);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" font-family="Segoe UI, Helvetica, Arial, sans-serif">`,
    `<title>${escape(options.title)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
  ];

  // Classic ATS tree silhouette watermark behind the diagram.
  if (options.watermark) {
    const roomWidth = width * MARK_FILL;
    const roomHeight = (height - footerHeight * 0.35) * MARK_FILL;
    const markWidth = Math.min(roomWidth, roomHeight * MARK_ASPECT);
    const markHeight = markWidth / MARK_ASPECT;
    parts.push(
      `<image href="${options.watermark}" x="${Math.round((width - markWidth) / 2)}" y="${Math.round((height - markHeight) / 2)}" width="${Math.round(markWidth)}" height="${Math.round(markHeight)}" opacity="0.22" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }

  parts.push(
    `<defs>`,
    `<filter id="kf-grey"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="0.82" intercept="0.14"/><feFuncG type="linear" slope="0.82" intercept="0.14"/><feFuncB type="linear" slope="0.82" intercept="0.14"/></feComponentTransfer></filter>`,
    `<marker id="kf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">`,
    `<path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${BORDER}"/>`,
    `</marker>`,
    `</defs>`,
  );

  // Centered uppercase family tree title at top.
  parts.push(
    `<text x="${Math.round(width / 2)}" y="${Math.round(padding + 26 * scale)}" font-size="${Math.round(26 * scale)}" font-weight="700" letter-spacing="${(1.2 * scale).toFixed(1)}" text-anchor="middle" fill="${INK}">${escape(heading)}</text>`,
    `<g transform="translate(${offsetX} ${offsetY})">`,
  );

  // Outer rectangular frames around married/partnered couples.
  const coupleBoxes = findUnionPartnerBoxes(graph, nodesByPerson);
  for (const box of coupleBoxes.values()) {
    parts.push(
      `<rect x="${Math.round(box.x)}" y="${Math.round(box.y)}" width="${Math.round(box.width)}" height="${Math.round(box.height)}" fill="none" stroke="${BORDER}" stroke-width="1.4"/>`,
    );
  }

  // Union lines (drawn only when not already enclosed by an outer couple box, or when dashed/divorced).
  for (const union of layout.unions) {
    const unionId = (union as { unionId?: string; id?: string }).unionId ?? (union as { id?: string }).id ?? '';
    if (coupleBoxes.has(unionId) && union.style === 'solid') continue;
    if (union.path.length > 1) {
      const points = union.path.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
      parts.push(`<polyline points="${points}" fill="none" stroke="${BORDER}" stroke-width="1.6"${DASH[union.style] ?? ''}/>`);
    }
  }

  // Orthogonal parent-to-child edges with downward arrowheads.
  for (const edge of layout.edges) {
    const adjusted = edge.path.map((pt, idx) => {
      if (idx === 0) {
        for (const box of coupleBoxes.values()) {
          if (pt.x >= box.x && pt.x <= box.x + box.width && pt.y >= box.y && pt.y <= box.y + box.height) {
            return { x: pt.x, y: box.y + box.height };
          }
        }
      }
      return pt;
    });
    const points = adjusted.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
    parts.push(`<polyline points="${points}" fill="none" stroke="${BORDER}" stroke-width="1.6" marker-end="url(#kf-arrow)"${DASH[edge.style] ?? ''}/>`);
  }

  // Person cards: info panel on the left, gender-colored portrait/silhouette panel on the right.
  // Deceased cards use noticeably lighter, grayed-out fills, border, silhouette, and text.
  for (const node of layout.nodes) {
    const person = people.get(node.personId);
    if (!person) continue;
    const cardW = Math.round(node.width);
    const cardH = Math.round(node.height);
    const portraitW = Math.min(Math.round(cardH * 0.88), Math.round(cardW * 0.31));
    const textW = cardW - portraitW;
    const textCenterX = Math.round(textW / 2);

    const fullName = [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';
    const relationText = resolveImmediateRelation(person.id);
    const statusOrAgeText = exportStatusOrAgeLine(person, options.today);
    const birthText = formatNumericDate(person.birthDate, person.birthYear);
    const deceased = person.lifeStatus === 'deceased';

    const cardFill = deceased ? DECEASED_CARD_BG : '#ffffff';
    const cardBorder = deceased ? DECEASED_BORDER : BORDER;
    const panelTint = deceased ? (DECEASED_TINT[person.gender] ?? DECEASED_TINT.unknown) : (TINT[person.gender] ?? TINT.unknown);
    const primaryInk = deceased ? DECEASED_INK : INK;
    const secondaryInk = deceased ? DECEASED_MUTED : MUTED;
    const silhouetteFill = deceased ? DECEASED_SILHOUETTE : SILHOUETTE;

    const photo = options.photoOf?.(person.id) ?? null;
    const clipId = `kf-photo-${escape(person.id.replace(/[^a-zA-Z0-9_-]/g, '_'))}`;

    let nameLines = wrap(fullName, NAME_CHARS, 2, NAME_LONGEST);
    const detailLines: Array<{ text: string; kind: 'relation' | 'primary' | 'secondary' }> = [];
    if (relationText) detailLines.push({ text: truncate(relationText, 22), kind: 'relation' });
    if (statusOrAgeText) detailLines.push({ text: statusOrAgeText, kind: 'primary' });
    if (birthText) detailLines.push({ text: birthText, kind: 'secondary' });

    if (nameLines.length + detailLines.length > 4 && nameLines.length > 1) {
      nameLines = wrap(fullName, NAME_CHARS, 1, NAME_LONGEST);
    }

    parts.push(
      `<g transform="translate(${Math.round(node.x)} ${Math.round(node.y)})">`,
      `<rect x="0" y="0" width="${cardW}" height="${cardH}" fill="${cardFill}" stroke="${cardBorder}" stroke-width="1.5"${person.isPlaceholder ? ' stroke-dasharray="6 4"' : ''}/>`,
      `<rect x="${textW}" y="0" width="${portraitW}" height="${cardH}" fill="${panelTint}" stroke="${cardBorder}" stroke-width="1.5"/>`,
    );

    if (photo) {
      parts.push(
        `<clipPath id="${clipId}"><rect x="${textW + 1}" y="1" width="${portraitW - 2}" height="${cardH - 2}"/></clipPath>`,
        `<image data-avatar="photo" href="${photo}" x="${textW + 1}" y="1" width="${portraitW - 2}" height="${cardH - 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"${deceased ? ' filter="url(#kf-grey)" opacity="0.72"' : ''}/>`,
      );
    } else {
      parts.push(`<g data-avatar="silhouette">${silhouetteSvg(textW, 0, portraitW, cardH, silhouetteFill)}</g>`);
    }

    const totalLines = nameLines.length + detailLines.length;
    const nameLineH = totalLines >= 4 ? 14 : 16;
    const detailLineH = totalLines >= 4 ? 13 : 15;
    const totalTextH = nameLines.length * nameLineH + detailLines.length * detailLineH;
    let baseline = Math.max(16, Math.round((cardH - totalTextH) / 2) + 11);

    for (const line of nameLines) {
      const baseFont = totalLines >= 4 ? 13 : 13.5;
      const size = line.length > NAME_CHARS ? Math.max(10.5, Math.floor((baseFont * NAME_CHARS) / line.length)) : baseFont;
      parts.push(
        `<text x="${textCenterX}" y="${baseline}" font-size="${size}" font-weight="700" text-anchor="middle" fill="${primaryInk}">${escape(line)}</text>`,
      );
      baseline += nameLineH;
    }

    for (const item of detailLines) {
      const fontSize = item.kind === 'relation' ? 11.5 : totalLines >= 4 ? 11.5 : 12.5;
      const fontWeight = item.kind === 'relation' ? '700' : item.kind === 'primary' ? '600' : '500';
      const fill = item.kind === 'primary' ? primaryInk : secondaryInk;
      parts.push(
        `<text x="${textCenterX}" y="${baseline}" font-size="${fontSize}" font-weight="${fontWeight}" text-anchor="middle" fill="${fill}">${escape(item.text)}</text>`,
      );
      baseline += detailLineH;
    }

    parts.push('</g>');
  }

  parts.push('</g>');

  // Classic ATS print footer: Month/Year on bottom-left, CONFIDENTIAL bottom-center, ATS lockup bottom-right.
  if (hasFooter) {
    const footerTop = height - footerHeight;
    const baseline = Math.round(height - 24 * scale);
    if (options.footer) {
      const footerLines = options.footer.split('\n');
      if (footerLines.length > 1) {
        const line1Y = Math.round(baseline - 15 * scale);
        parts.push(
          `<text x="${padding}" y="${line1Y}" font-size="${Math.round(13 * scale)}" font-weight="700" text-anchor="middle" transform="translate(${Math.round(28 * scale)} 0)" fill="${INK}">${escape(footerLines[0] ?? '')}</text>`,
          `<text x="${padding}" y="${baseline}" font-size="${Math.round(13 * scale)}" font-weight="700" text-anchor="middle" transform="translate(${Math.round(28 * scale)} 0)" fill="${INK}">${escape(footerLines[1] ?? '')}</text>`,
        );
      } else {
        parts.push(
          `<text x="${padding}" y="${baseline}" font-size="${Math.round(13 * scale)}" font-weight="700" fill="${INK}">${escape(options.footer)}</text>`,
        );
      }
    }
    if (options.confidential) {
      parts.push(
        `<text x="${Math.round(width / 2)}" y="${baseline}" font-size="${Math.round(12 * scale)}" font-weight="700" letter-spacing="${(1.4 * scale).toFixed(1)}" text-anchor="middle" fill="${INK}">${escape(options.confidential)}</text>`,
      );
    }
    if (options.logo) {
      const logoHeight = Math.round(42 * scale);
      const logoWidth = logoHeight * (900 / 214);
      parts.push(
        `<image href="${options.logo}" x="${Math.round(width - padding - logoWidth)}" y="${Math.round(footerTop + (footerHeight - logoHeight) / 2)}" width="${Math.round(logoWidth)}" height="${logoHeight}" preserveAspectRatio="xMidYMid meet"/>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}