import type { Gender } from '../schemas/person';

const SPOUSE_LABEL: Record<Gender, string> = {
  male: 'Husband',
  female: 'Wife',
  other: 'Partner',
  pet: 'Partner',
  unknown: 'Partner',
};

const CHILD_LABEL: Record<Gender, string> = {
  male: 'Son',
  female: 'Daughter',
  other: 'Child',
  pet: 'Pet',
  unknown: 'Child',
};

const PARENT_LABEL: Record<Gender, string> = {
  male: 'Father',
  female: 'Mother',
  other: 'Parent',
  pet: 'Parent',
  unknown: 'Parent',
};

export function spouseLabel(gender: Gender): string {
  return SPOUSE_LABEL[gender];
}

export function childLabel(gender: Gender): string {
  return CHILD_LABEL[gender];
}

export function parentLabel(gender: Gender): string {
  return PARENT_LABEL[gender];
}