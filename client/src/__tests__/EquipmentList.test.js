import { describe, it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import EquipmentList from '../views/EquipmentList.vue';
import EquipmentResults from '../components/equipment-list/EquipmentResults.vue';
import EquipmentToolbar from '../components/equipment-list/EquipmentToolbar.vue';
import EquipmentBatchBar from '../components/equipment-list/EquipmentBatchBar.vue';

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useRoute: () => ({ query: {} }),
}));
vi.mock('../api.js', () => ({
  getEquipment: vi.fn().mockResolvedValue([
    { id: 1, name: 'Kettle One', category: 'kettle', condition: 'Good', photos: [], tags: [] },
    { id: 2, name: 'Keg Two', category: 'keg', condition: 'Fair', photos: [], tags: [] },
  ]),
  getCategories: vi.fn().mockResolvedValue([]),
  getConditions: vi.fn().mockResolvedValue(['Good', 'Fair']),
  getTags: vi.fn().mockResolvedValue([]),
  getLocations: vi.fn().mockResolvedValue([]),
  batchEquipment: vi.fn(),
  updateEquipment: vi.fn(),
}));

async function selectMode() {
  const w = mount(EquipmentList);
  await flushPromises();
  w.findComponent(EquipmentToolbar).vm.$emit('toggle-select-mode');
  await flushPromises();
  return w;
}
const selected = (w) => [...w.findComponent(EquipmentResults).props('selected')];

describe('EquipmentList batch selection', () => {
  it('selects a card with one click, and unselects it with the next', async () => {
    const w = await selectMode();
    await w.find('.card').trigger('click');
    expect(selected(w)).toEqual([1]);
    await w.find('.card').trigger('click');
    expect(selected(w)).toEqual([]);
  });

  it.each([
    'filterCategory',
    'filterCondition',
    'filterTag',
    'filterLocation',
    'filterOnLoan',
    'searchQuery',
  ])('clears the selection when %s changes', async (filter) => {
    const w = await selectMode();
    await w.find('.card').trigger('click');
    expect(w.findComponent(EquipmentBatchBar).props('selectedCount')).toBe(1);

    w.findComponent(EquipmentToolbar).vm.$emit(
      `update:${filter}`,
      filter === 'filterOnLoan' ? true : 'x',
    );
    await flushPromises();
    expect(selected(w)).toEqual([]);
  });
});
