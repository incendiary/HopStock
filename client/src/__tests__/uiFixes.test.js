import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import * as api from '../api.js';
import AppModal from '../components/AppModal.vue';
import EquipmentList from '../views/EquipmentList.vue';
import EquipmentDetail from '../views/EquipmentDetail.vue';
import Routines from '../views/Routines.vue';
import PrintLabels from '../views/PrintLabels.vue';
import EquipmentForm from '../components/EquipmentForm.vue';
import EquipmentFormPhotos from '../components/equipment-form/EquipmentFormPhotos.vue';
import EquipmentToolbar from '../components/equipment-list/EquipmentToolbar.vue';
import EquipmentResults from '../components/equipment-list/EquipmentResults.vue';
import EquipmentBatchBar from '../components/equipment-list/EquipmentBatchBar.vue';
import EquipmentGallery from '../components/equipment-detail/EquipmentGallery.vue';
import EquipmentLoans from '../components/equipment-detail/EquipmentLoans.vue';
import RoutineForm from '../components/RoutineForm.vue';
import MaintenanceLog from '../components/MaintenanceLog.vue';
import { daysAgo, formatDateShort } from '../utils/date.js';

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useRoute: () => ({ query: {}, params: { id: '3' } }),
  RouterLink: { template: '<a><slot /></a>' },
}));
vi.mock('../api.js', async (original) => {
  const actual = await original();
  return Object.fromEntries(
    Object.entries(actual).map(([k, v]) => [k, typeof v === 'function' ? vi.fn() : v]),
  );
});

const item = (id, photos = []) => ({
  id,
  name: `Item ${id}`,
  category: 'kettle',
  condition: 'Good',
  quantity: 1,
  photos,
  tags: [],
});
const stubs = { RouterLink: true, QrCode: true };
let w;

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of ['getCategories', 'getConditions', 'getTags', 'getLocations'])
    api[fn].mockResolvedValue([]);
  api.getEquipment.mockResolvedValue([]);
  api.getMaintenanceEvents.mockResolvedValue([]);
  api.getMaintenanceEventTypes.mockResolvedValue(['Cleaned']);
  api.getLoans.mockResolvedValue([]);
  api.getRoutines.mockResolvedValue([]);
  api.checkScanAvailable.mockResolvedValue({ available: false });
  window.confirm = () => true;
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  w?.unmount();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const render = async (component, options = {}) => {
  w = mount(component, { global: { stubs }, ...options });
  await flushPromises();
  return w;
};

describe('failed requests are shown', () => {
  it.each([
    [EquipmentList, 'getEquipment'],
    [EquipmentList, 'getCategories'],
    [Routines, 'getRoutines'],
    [PrintLabels, 'getEquipment'],
  ])('on load: %#', async (view, call) => {
    api[call].mockRejectedValue(new Error('server is down'));
    await render(view);
    expect(w.text()).toContain('server is down');
    expect(w.text()).not.toMatch(/No equipment found|No service routines/);
  });

  it('when a batch action fails', async () => {
    api.getEquipment.mockResolvedValue([item(1)]);
    api.batchEquipment.mockRejectedValue(new Error('batch refused'));
    await render(EquipmentList);
    w.findComponent(EquipmentToolbar).vm.$emit('toggle-select-mode');
    w.findComponent(EquipmentResults).vm.$emit('toggle-select', 1);
    await flushPromises();
    w.findComponent(EquipmentBatchBar).vm.$emit('delete');
    await flushPromises();
    expect(w.text()).toContain('batch refused');
  });

  it('when an action on the item page fails', async () => {
    api.getEquipmentItem.mockResolvedValue(item(3));
    api.recordLoan.mockRejectedValue(new Error('Item is already on loan'));
    await render(EquipmentDetail);
    w.findComponent(EquipmentLoans).vm.$emit('record', { borrower: 'Sam' });
    await flushPromises();
    expect(w.text()).toContain('Item is already on loan');
  });

  it('when deleting a maintenance event fails', async () => {
    api.getMaintenanceEvents.mockResolvedValue([
      { id: 1, event_type: 'Cleaned', performed_at: '2025-01-01T00:00:00Z' },
    ]);
    api.deleteMaintenanceEvent.mockRejectedValue(new Error('cannot delete'));
    await render(MaintenanceLog, { props: { equipmentId: 3 } });
    await w.find('[aria-label="Delete event"]').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('cannot delete');
  });
});

describe('search results', () => {
  it('are not overwritten by a slower, older search', async () => {
    await render(EquipmentList);
    let finishOld;
    api.getEquipment
      .mockReturnValueOnce(new Promise((resolve) => (finishOld = resolve)))
      .mockResolvedValueOnce([item(2)]);
    const toolbar = w.findComponent(EquipmentToolbar);
    toolbar.vm.$emit('update:searchQuery', 'o');
    await flushPromises();
    toolbar.vm.$emit('update:searchQuery', 'ol');
    await flushPromises();
    finishOld([item(1)]);
    await flushPromises();
    expect(w.findComponent(EquipmentResults).props('items')).toEqual([item(2)]);
  });
});

describe('an item created before a later step failed', () => {
  it('is loaded into the list without closing the form', async () => {
    api.createEquipment.mockResolvedValue({ id: 7 });
    api.uploadPhotos.mockRejectedValue(new Error('too big'));
    await render(EquipmentList);
    w.findComponent(EquipmentToolbar).vm.$emit('add');
    await flushPromises();
    const form = w.findComponent(EquipmentForm);
    form.findComponent(EquipmentFormPhotos).vm.$emit('files-selected', [new File(['x'], 'a.png')]);
    api.getEquipment.mockClear().mockResolvedValue([item(7)]);
    document.body.querySelector('form.equipment-form').dispatchEvent(new Event('submit'));
    await flushPromises();
    expect(api.getEquipment).toHaveBeenCalled();
    expect(w.findComponent(EquipmentForm).exists()).toBe(true);
  });

  it('is loaded into the routine list too', async () => {
    api.createRoutine.mockResolvedValue({ id: 9 });
    api.getEquipment.mockResolvedValue([{ id: 1, name: 'Pot' }]);
    api.attachEquipment.mockRejectedValue(new Error('offline'));
    await render(Routines);
    await w.find('.routines-header button').trigger('click');
    await flushPromises();
    document.body.querySelector('.equip-chip').click();
    api.getRoutines.mockClear();
    document.body.querySelector('form.rform').dispatchEvent(new Event('submit'));
    await flushPromises();
    expect(api.getRoutines).toHaveBeenCalled();
    expect(w.findComponent(RoutineForm).exists()).toBe(true);
  });
});

describe('dialog', () => {
  it('stays open when a drag starts inside and ends on the backdrop', async () => {
    w = mount(AppModal, { props: { title: 't' }, attachTo: document.body });
    const backdrop = document.body.querySelector('.modal-backdrop');
    document.body
      .querySelector('.modal-panel')
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    backdrop.click();
    expect(w.emitted('close')).toBeUndefined();
  });
});

describe('calendar days', () => {
  const at = (zone, now) => {
    vi.stubEnv('TZ', zone);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
  };
  const loan = { id: 1, borrower: 'S', loaned_at: '2025-06-01', expected_return: '2025-06-10' };

  it('is not overdue on the due day, and is the day after', async () => {
    at('Asia/Singapore', '2025-06-10T15:00:00Z'); // 23:00 on the 10th
    await render(EquipmentLoans, { props: { loans: [loan] } });
    expect(w.text()).not.toContain('OVERDUE');
    w.unmount();
    vi.setSystemTime(new Date('2025-06-10T17:00:00Z')); // 01:00 on the 11th
    await render(EquipmentLoans, { props: { loans: [loan] } });
    expect(w.text()).toContain('OVERDUE');
  });

  it('shows the chosen day west of Greenwich', () => {
    at('America/New_York', '2025-06-10T12:00:00Z');
    expect(formatDateShort('2025-03-14')).toContain('14');
    expect(formatDateShort('2025-03-14T00:00:00Z')).toContain('14');
  });

  it('defaults to the local day and counts days from it', async () => {
    at('Asia/Singapore', '2025-06-09T22:00:00Z'); // 06:00 on the 10th
    await render(MaintenanceLog, { props: { equipmentId: 3 } });
    expect(w.find('input[type="date"]').element.value).toBe('2025-06-10');
    expect(daysAgo('2025-06-10T00:00:00Z')).toBe('today');
    expect(daysAgo('2025-06-09T00:00:00Z')).toBe('1d ago');
  });
});

describe('photo order', () => {
  it('moves a photo even when the stored positions are all the same', async () => {
    const photos = [1, 2, 3].map((id) => ({ id, url: 'u', sort_order: 0 }));
    api.getEquipmentItem.mockResolvedValue(item(3, photos));
    await render(EquipmentDetail);
    w.findComponent(EquipmentGallery).vm.$emit('move', {
      photo: photos[0],
      idx: 0,
      direction: 1,
    });
    await flushPromises();
    expect(api.patchPhoto.mock.calls.map(([, id, body]) => [id, body.sort_order])).toEqual([
      [1, 1],
      [3, 2],
    ]);
  });
});

describe('labels and styles', () => {
  it('has no option that does nothing on the label sheet', async () => {
    await render(PrintLabels);
    expect(w.find('input[type="checkbox"]').exists()).toBe(false);
  });

  it('uses only colour variables that are defined', () => {
    const src = join(__dirname, '..');
    const all = readdirSync(src, { recursive: true })
      .filter((f) => /\.(vue|css)$/.test(f))
      .map((f) => readFileSync(join(src, f), 'utf8'))
      .join('\n');
    const defined = new Set([...all.matchAll(/(--color-[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = [...all.matchAll(/var\((--color-[\w-]+)\)/g)].map((m) => m[1]);
    expect(used.filter((v) => !defined.has(v))).toEqual([]);
  });
});
