import { describe, it, expect } from 'vitest';
import { bestServiceForText } from '@/lib/descriptionCategoryMatch';
import { getCategoryKeywords } from '@/lib/taskFlowConfig';

const map = {
  assemblies: { category_key: 'assemblies', parent_key: null },
  furniture_assembly: { category_key: 'furniture_assembly', parent_key: 'assemblies' },
  bed_assembly: { category_key: 'bed_assembly', parent_key: 'assemblies' },
  shelf_install: { category_key: 'shelf_install', parent_key: 'assemblies' },
  tv_mounting: { category_key: 'tv_mounting', parent_key: 'assemblies' },
  picture_hanging: { category_key: 'picture_hanging', parent_key: 'assemblies' },
  carpentry: { category_key: 'carpentry', parent_key: null },
  handyman: { category_key: 'handyman', parent_key: null },
};
const services = Object.keys(map);
const pick = (text, currentKey = '') => bestServiceForText({
  text, services, map, currentKey,
  keywordsFor: (k) => getCategoryKeywords(k) || [],
});

describe('installation wording', () => {
  it('installs a dresser and a wardrobe as assembly, not carpentry', () => {
    const got = pick('צריך להתקין שידה וארון בגדים');
    expect(got).toBe('furniture_assembly');
  });

  it('keeps an explicit carpentry job in carpentry', () => {
    expect(pick('צריך נגר לבנות ארון מעץ מלא')).toBe('carpentry');
  });

  it('a chosen matching service is not traded', () => {
    expect(pick('צריך להתקין שידה וארון בגדים', 'furniture_assembly')).toBeNull();
  });
});