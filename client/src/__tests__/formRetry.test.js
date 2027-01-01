import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import EquipmentForm from '../components/EquipmentForm.vue';
import RoutineForm from '../components/RoutineForm.vue';
import EquipmentFormPhotos from '../components/equipment-form/EquipmentFormPhotos.vue';
import * as api from '../api.js';

vi.mock('../api.js', () => ({
  getCategories: vi.fn().mockResolvedValue([]),
  getConditions: vi.fn().mockResolvedValue(['Good']),
  getTags: vi.fn().mockResolvedValue([]),
  checkScanAvailable: vi.fn().mockResolvedValue({ available: false }),
  getLocations: vi.fn().mockResolvedValue([]),
  getEquipmentItem: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  uploadPhotos: vi.fn(),
  deletePhoto: vi.fn(),
  getEquipment: vi.fn(),
  getRoutine: vi.fn(),
  createRoutine: vi.fn(),
  updateRoutine: vi.fn(),
  attachEquipment: vi.fn(),
  detachEquipment: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
});

async function submit(wrapper) {
  await wrapper.find('form').trigger('submit');
  await flushPromises();
}
const addPhoto = (w) =>
  w.findComponent(EquipmentFormPhotos).vm.$emit('files-selected', [new File(['x'], 'a.png')]);

describe('saving again after a failed step', () => {
  it('does not create a second item when a photo upload fails', async () => {
    api.createEquipment.mockResolvedValue({ id: 7 });
    api.updateEquipment.mockResolvedValue({ id: 7 });
    api.uploadPhotos.mockRejectedValueOnce(new Error('too big')).mockResolvedValue([]);
    const w = mount(EquipmentForm);
    await flushPromises();
    addPhoto(w);

    await submit(w);
    expect(w.text()).toContain('too big');
    await submit(w);

    expect(api.createEquipment).toHaveBeenCalledTimes(1);
    expect(api.updateEquipment).toHaveBeenCalledWith(7, expect.anything());
    expect(w.emitted('saved')).toHaveLength(1);
  });

  it('does not delete a photo twice when a later upload fails', async () => {
    api.getEquipmentItem.mockResolvedValue({ id: 3, name: 'Pot', photos: [{ id: 5, url: 'u' }] });
    api.updateEquipment.mockResolvedValue({ id: 3 });
    api.deletePhoto.mockResolvedValueOnce({}).mockRejectedValue(new Error('Not found'));
    api.uploadPhotos.mockRejectedValueOnce(new Error('too big')).mockResolvedValue([]);
    const w = mount(EquipmentForm, { props: { itemId: 3 } });
    await flushPromises();
    w.findComponent(EquipmentFormPhotos).vm.$emit('stage-remove', 5);
    addPhoto(w);

    await submit(w);
    await submit(w);

    expect(api.deletePhoto).toHaveBeenCalledTimes(1);
    expect(w.emitted('saved')).toHaveLength(1);
  });

  it('does not create a second routine when attaching equipment fails', async () => {
    api.getEquipment.mockResolvedValue([{ id: 1, name: 'Pot' }]);
    api.createRoutine.mockResolvedValue({ id: 9 });
    api.updateRoutine.mockResolvedValue({ id: 9 });
    api.attachEquipment.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    const w = mount(RoutineForm);
    await flushPromises();
    await w.find('.equip-chip').trigger('click');

    await submit(w);
    await submit(w);

    expect(api.createRoutine).toHaveBeenCalledTimes(1);
    expect(api.updateRoutine).toHaveBeenCalledWith(9, expect.anything());
    expect(api.attachEquipment).toHaveBeenCalledTimes(2);
  });

  it('detaches equipment removed after a partly failed save', async () => {
    api.getEquipment.mockResolvedValue([
      { id: 1, name: 'Kettle' },
      { id: 2, name: 'Pump' },
    ]);
    api.createRoutine.mockResolvedValue({ id: 9 });
    api.updateRoutine.mockResolvedValue({ id: 9 });
    api.attachEquipment.mockImplementation((_, id) =>
      id === 2 ? Promise.reject(new Error('offline')) : Promise.resolve({}),
    );
    const w = mount(RoutineForm);
    await flushPromises();
    const [kettle, pump] = w.findAll('.equip-chip');
    await kettle.trigger('click');
    await pump.trigger('click');
    await submit(w);

    await kettle.trigger('click');
    await pump.trigger('click');
    await submit(w);

    expect(api.detachEquipment).toHaveBeenCalledWith(9, 1);
  });
});
