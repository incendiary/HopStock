import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import * as api from '../api.js';
import EquipmentDetail from '../views/EquipmentDetail.vue';
import EquipmentCard from '../components/EquipmentCard.vue';
import TagInput from '../components/TagInput.vue';
import EquipmentForm from '../components/EquipmentForm.vue';
import EquipmentFormPhotos from '../components/equipment-form/EquipmentFormPhotos.vue';
import EquipmentTopbar from '../components/equipment-detail/EquipmentTopbar.vue';

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ params: { id: '3' } }),
}));
vi.mock('../api.js', async (original) => {
  const actual = await original();
  return Object.fromEntries(
    Object.entries(actual).map(([k, v]) => [k, typeof v === 'function' ? vi.fn() : v]),
  );
});

const item = (name) => ({ id: 3, name, condition: 'Good', quantity: 1, photos: [], tags: [] });
let w;

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of ['getCategories', 'getConditions', 'getTags', 'getLocations'])
    api[fn].mockResolvedValue([]);
  api.getMaintenanceEvents.mockResolvedValue([]);
  api.getMaintenanceEventTypes.mockResolvedValue([]);
  api.getLoans.mockResolvedValue([]);
  api.checkScanAvailable.mockResolvedValue({ available: false });
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
});
afterEach(() => w?.unmount());

describe('item page after a partly failed edit', () => {
  it('shows what was saved, and keeps the form open', async () => {
    api.getEquipmentItem.mockResolvedValue(item('Old name'));
    api.updateEquipment.mockResolvedValue({ id: 3 });
    api.uploadPhotos.mockRejectedValue(new Error('too big'));
    w = mount(EquipmentDetail, { global: { stubs: { RouterLink: true, QrCode: true } } });
    await flushPromises();
    w.findComponent(EquipmentTopbar).vm.$emit('edit');
    await flushPromises();
    w.findComponent(EquipmentForm)
      .findComponent(EquipmentFormPhotos)
      .vm.$emit('files-selected', [new File(['x'], 'a.png')]);
    api.getEquipmentItem.mockResolvedValue(item('New name'));
    document.body.querySelector('form.equipment-form').dispatchEvent(new Event('submit'));
    await flushPromises();

    expect(w.find('.detail-page').text()).toContain('New name');
    expect(w.findComponent(EquipmentForm).exists()).toBe(true);
  });
});

describe('failures that used to be quiet', () => {
  it('condition change on a list card says why it was not saved', async () => {
    api.updateEquipment.mockRejectedValue(new Error('server is down'));
    w = mount(EquipmentCard, { props: { item: item('Pot') } });
    await w.find('select').setValue('Fair');
    await flushPromises();
    expect(w.find('[role="alert"]').text()).toContain('server is down');
  });

  it('tag creation says why it failed, until the text changes', async () => {
    api.createTag.mockRejectedValue(new Error('Tag "x" already exists'));
    w = mount(TagInput);
    await w.find('input').setValue('x');
    await w.find('input').trigger('keydown.enter');
    await flushPromises();
    expect(w.find('[role="alert"]').text()).toContain('already exists');
    await w.find('input').setValue('xy');
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });
});
