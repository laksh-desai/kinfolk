import { ageOn, formatNumericDate, type CalendarDay } from '@kinfolk/shared/dates/partialDate';
import type { LayoutNode } from '@kinfolk/shared/layout/layoutTypes';
import type { Person } from '@kinfolk/shared/schemas/person';
import { memo, useId } from 'react';
import { Icon } from '../components/Icon';
import { cx } from '../lib/cx';

interface PersonCardProps {
  node: LayoutNode;
  person: Person;
  name: string;
  relation: string | null;
  isFocus: boolean;
  isClient: boolean;
  isSelected: boolean;
  isTabStop: boolean;
  dimmed: boolean;
  today: CalendarDay;
  onSelect: (personId: string) => void;
  onToggleCollapsed: (personId: string) => void;
}

const INK = '#1e2430';
const MUTED = '#374151';
const BORDER = '#2b3240';
const SILHOUETTE = '#3b3838';

const DECEASED_CARD_BG = '#e4e7ec';
const DECEASED_INK = '#3f4756';
const DECEASED_MUTED = '#4b5563';
const DECEASED_BORDER = '#7c8594';
const DECEASED_SILHOUETTE = '#7b818c';

const TINT: Record<Person['gender'], string> = {
  male: '#89CFF0',
  female: '#FFB8DA',
  other: '#d6dde8',
  pet: '#A3C1AD',
  unknown: '#d6dde8',
};

const DECEASED_TINT: Record<Person['gender'], string> = {
  male: '#c8dce8',
  female: '#eedae4',
  other: '#d5dae2',
  pet: '#c7d6cc',
  unknown: '#d5dae2',
};

const GENDER_LABEL: Record<Person['gender'], string | null> = {
  male: 'male',
  female: 'female',
  other: 'other gender',
  pet: 'pet',
  unknown: null,
};

const DESCENDANT_RELATION_PATTERN =
  /^(?:(?:former|adopted|adoptive|foster|step|great)[\s-]+)*(?:son|daughter|child|grandson|granddaughter|grandchild|son-in-law|daughter-in-law|child-in-law|grandson-in-law|granddaughter-in-law)$/i;

function descendantFamilyLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^self$/i.test(trimmed)) return null;
  return DESCENDANT_RELATION_PATTERN.test(trimmed) ? trimmed : null;
}

function statusOrAgeLine(person: Person, today: CalendarDay): string | null {
  if (person.lifeStatus === 'deceased') {
    const deathText = formatNumericDate(person.deathDate, null);
    return deathText ? `Deceased (${deathText})` : 'Deceased';
  }
  const birth = person.birthDate;
  if (!birth) return null;
  const age = ageOn(birth, today);
  if (!age) return null;
  return age.exact ? `Age ${age.years}` : `Age ~${age.years}`;
}

function PortraitSilhouette({ width, height, fill }: { width: number; height: number; fill: string }) {
  const cx = width / 2;
  const cy = height / 2;
  const unit = Math.min(width, height * 0.78);

  const headR = unit * 0.19;
  const headCy = cy - unit * 0.17;

  const shoulderHalfW = unit * 0.34;
  const shoulderTopY = headCy + headR + unit * 0.055;
  const shoulderBottomY = cy + unit * 0.32;
  const shoulderCurveY = shoulderTopY + (shoulderBottomY - shoulderTopY) * 0.52;

  const d = [
    `M ${(cx - shoulderHalfW).toFixed(1)} ${shoulderBottomY.toFixed(1)}`,
    `C ${(cx - shoulderHalfW).toFixed(1)} ${shoulderCurveY.toFixed(1)}, ${(cx - shoulderHalfW * 0.62).toFixed(1)} ${shoulderTopY.toFixed(1)}, ${cx.toFixed(1)} ${shoulderTopY.toFixed(1)}`,
    `C ${(cx + shoulderHalfW * 0.62).toFixed(1)} ${shoulderTopY.toFixed(1)}, ${(cx + shoulderHalfW).toFixed(1)} ${shoulderCurveY.toFixed(1)}, ${(cx + shoulderHalfW).toFixed(1)} ${shoulderBottomY.toFixed(1)}`,
    'Z',
  ].join(' ');

  return (
    <svg aria-hidden="true" focusable="false" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block h-full w-full">
      <circle cx={cx} cy={headCy} r={headR} fill={fill} />
      <path d={d} fill={fill} />
    </svg>
  );
}

function PawSilhouette({ width, height, fill }: { width: number; height: number; fill: string }) {
  const cx = width / 2;
  const cy = height / 2;
  const unit = Math.min(width, height * 0.78);
  const padRx = unit * 0.24;
  const padRy = unit * 0.17;
  const padCy = cy + unit * 0.11;

  return (
    <svg aria-hidden="true" focusable="false" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block h-full w-full">
      <ellipse cx={cx} cy={padCy} rx={padRx} ry={padRy} fill={fill} />
      <circle cx={cx - unit * 0.22} cy={cy - unit * 0.12} r={unit * 0.095} fill={fill} />
      <circle cx={cx - unit * 0.075} cy={cy - unit * 0.24} r={unit * 0.1} fill={fill} />
      <circle cx={cx + unit * 0.075} cy={cy - unit * 0.24} r={unit * 0.1} fill={fill} />
      <circle cx={cx + unit * 0.22} cy={cy - unit * 0.12} r={unit * 0.095} fill={fill} />
    </svg>
  );
}

export const PersonCard = memo(function PersonCard({
  node,
  person,
  name,
  relation,
  isFocus,
  isClient,
  isSelected,
  isTabStop,
  dimmed,
  today,
  onSelect,
  onToggleCollapsed,
}: PersonCardProps) {
  const detailsId = useId();
  const deceased = person.lifeStatus === 'deceased';
  const visibleRelation = !isFocus && person.gender !== 'pet' ? descendantFamilyLabel(relation) : null;
  const statusOrAge = statusOrAgeLine(person, today);
  const birthText = formatNumericDate(person.birthDate);
  const genderWord = GENDER_LABEL[person.gender];
  const twin = node.multipleBirthId !== null;

  const cardW = Math.round(node.width);
  const cardH = Math.round(node.height);
  const portraitW = Math.min(Math.round(cardH * 0.72), Math.round(cardW * 0.24));

  const cardFill = deceased ? DECEASED_CARD_BG : '#ffffff';
  const borderColor = deceased ? DECEASED_BORDER : BORDER;
  const panelTint = deceased ? DECEASED_TINT[person.gender] : TINT[person.gender];
  const primaryInk = deceased ? DECEASED_INK : INK;
  const secondaryInk = deceased ? DECEASED_MUTED : MUTED;
  const silhouetteFill = deceased ? DECEASED_SILHOUETTE : SILHOUETTE;

  return (
    <div
      className="absolute"
      style={{
        transform: `translate(${node.x}px, ${node.y}px)`,
        width: cardW,
        height: cardH,
        transition: 'transform 220ms ease',
      }}
    >
      <button
        type="button"
        data-person-id={person.id}
        tabIndex={isTabStop ? 0 : -1}
        aria-label={`${name}${person.gender !== 'pet' && relation ? `, ${relation}` : ''}${isFocus ? ', focus person' : ''}${isClient && !isFocus ? ', client' : ''}`}
        aria-describedby={detailsId}
        aria-current={isSelected ? 'true' : undefined}
        onClick={() => onSelect(person.id)}
        style={{
          backgroundColor: cardFill,
          borderColor,
          borderStyle: person.isPlaceholder ? 'dashed' : 'solid',
          fontFamily: "'Segoe UI', Helvetica, Arial, sans-serif",
        }}
        className={cx(
          'group relative flex h-full w-full items-stretch overflow-hidden border-[1.5px] p-0 text-center transition-[opacity,box-shadow] duration-150 focus:outline-none',
          isSelected && 'ring-4 ring-accent/40',
          dimmed && 'opacity-40',
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col items-center justify-center px-2 py-1.5">
          <span style={{ color: primaryInk, fontSize: '15.5px', lineHeight: '19px' }} className={cx('w-full whitespace-nowrap font-bold', person.isPlaceholder && 'italic')}>
            {name}
          </span>
          <span id={detailsId} className="flex w-full flex-col items-center">
            {deceased ? <span className="sr-only">Deceased. </span> : null}
            {visibleRelation ? (
              <span style={{ color: secondaryInk, fontSize: '14px', lineHeight: '17px' }} className="whitespace-nowrap font-bold">
                {visibleRelation}
              </span>
            ) : null}
            {statusOrAge ? (
              <span style={{ color: primaryInk, fontSize: '14.5px', lineHeight: '17.5px' }} className="whitespace-nowrap font-semibold">
                {statusOrAge}
              </span>
            ) : null}
            {birthText ? (
              <span style={{ color: secondaryInk, fontSize: '14.5px', lineHeight: '17.5px' }} className="whitespace-nowrap font-medium">
                {birthText}
              </span>
            ) : null}
            {genderWord ? <span className="sr-only">, {genderWord}</span> : null}
            {twin ? <span className="sr-only">, multiple birth</span> : null}
          </span>
        </span>

        <span
          aria-hidden="true"
          style={{
            width: portraitW,
            minWidth: portraitW,
            backgroundColor: panelTint,
            borderLeft: `1.5px solid ${borderColor}`,
          }}
          className="relative flex h-full shrink-0 items-center justify-center overflow-hidden"
        >
          {person.photoUrl ? (
            <img src={person.photoUrl} alt="" className={cx('h-full w-full object-cover', deceased && 'grayscale opacity-75')} />
          ) : person.gender === 'pet' ? (
            <PawSilhouette width={portraitW} height={cardH} fill={silhouetteFill} />
          ) : (
            <PortraitSilhouette width={portraitW} height={cardH} fill={silhouetteFill} />
          )}
        </span>
      </button>

      {node.hiddenCount > 0 ? (
        <button
          type="button"
          tabIndex={isTabStop ? 0 : -1}
          onClick={() => onToggleCollapsed(person.id)}
          aria-label={`Show ${node.hiddenCount} hidden ${node.hiddenCount === 1 ? 'relative' : 'relatives'} of ${name}`}
          className="absolute -bottom-5 left-1/2 inline-flex min-h-8 -translate-x-1/2 items-center gap-1 rounded-full border border-line-strong bg-surface px-3 text-sm font-semibold text-ink shadow-card hover:bg-sunken"
        >
          <Icon name="expand" className="h-4 w-4" />+{node.hiddenCount}
        </button>
      ) : null}
    </div>
  );
});