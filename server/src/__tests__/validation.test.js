import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeTestDb, seedEquipment } from './helpers.js';

const testDb = makeTestDb();
vi.mock('../db/index.js', () => ({ default: testDb }));

const { default: app } = await import('../app.js');
const request = (await import('supertest')).default;

const upload = (content, filename) =>
  request(app).post('/api/import').attach('file', Buffer.from(content), filename);
const create = (fields) =>
  request(app)
    .post('/api/equipment')
    .send({ name: 'Pot', category: 'kettle', ...fields });
const update = (id, fields) => request(app).put(`/api/equipment/${id}`).send(fields);
const notes = () => testDb.prepare('SELECT notes FROM equipment ORDER BY id').pluck().all();

beforeEach(() => testDb.exec('DELETE FROM equipment; DELETE FROM tags;'));

describe('CSV import with multi-line fields', () => {
  it('round-trips a two-line note through the CSV export', async () => {
    seedEquipment(testDb, { notes: 'first line\nsecond, "quoted" line' });
    const csv = (await request(app).get('/api/export/csv')).text;
    testDb.exec('DELETE FROM equipment');

    const res = await upload(csv, 'export.csv');
    expect(res.body).toMatchObject({ imported: 1, skipped: 0 });
    expect(notes()).toEqual(['first line\nsecond, "quoted" line']);
  });

  it('keeps counting rows by record, and skips blank lines', async () => {
    const res = await upload(
      'name,category,notes\r\nA,kettle,"one\r\ntwo"\r\n\r\nB,nonsense,x\r\n',
      'a.csv',
    );
    expect(res.body.imported).toBe(1);
    expect(res.body.errors).toEqual([{ row: 3, message: 'unknown category "nonsense"' }]);
  });

  it('rejects a file with an unclosed quote instead of swallowing the rest', async () => {
    const res = await upload('name,category\n"A,kettle\nB,kettle\n', 'a.csv');
    expect(res.status).toBe(400);
  });
});

describe('price and date checks', () => {
  it.each([
    ['purchase_price', 'abc'],
    ['purchase_price', -5],
    ['purchase_price', true],
    ['purchase_date', '13/03/2024'],
    ['warranty_expires', '2024-02-31'],
  ])('refuses %s = %s from the API and from import', async (field, value) => {
    expect((await create({ [field]: value })).status).toBe(400);
    const { id } = seedEquipment(testDb);
    expect((await update(id, { [field]: value })).status).toBe(400);
    const res = await upload(
      JSON.stringify([{ name: 'X', category: 'kettle', [field]: value }]),
      'a.json',
    );
    expect(res.body.errors[0].message).toContain(field);
  });

  it('stores a cleared price or date as null', async () => {
    const made = await create({ purchase_price: '', purchase_date: '' });
    expect(made.body).toMatchObject({ purchase_price: null, purchase_date: null });
    const changed = await update(made.body.id, { purchase_price: 12.5 });
    expect(changed.body.purchase_price).toBe(12.5);
    expect((await update(made.body.id, { purchase_price: '' })).body.purchase_price).toBeNull();
  });

  it('still saves an item whose stored date is bad, if the date is left alone', async () => {
    const { id } = seedEquipment(testDb);
    testDb.prepare("UPDATE equipment SET purchase_date = '13/03/2024' WHERE id = ?").run(id);
    const res = await update(id, { notes: 'edited', purchase_date: '13/03/2024' });
    expect(res.status).toBe(200);
    expect(res.body.purchase_date).toBe('13/03/2024');
  });
});

describe('malformed input is a 400, not a 500', () => {
  it.each([
    [{ condition: null }],
    [{ notes: { a: 1 } }],
    [{ retailer: ['a', 'b'] }],
    [{ serial_number: true }],
  ])('equipment body %o', async (fields) => {
    expect((await create(fields)).status).toBe(400);
  });

  it('category "constructor" in an import is a row error', async () => {
    const res = await upload('name,category\nA,constructor\n', 'a.csv');
    expect(res.status).toBe(422);
    expect(res.body.errors[0].message).toContain('unknown category');
  });

  it.each(['q=a&q=b', 'category=a&category=b', 'tag=a&tag=b', 'location[x]=1'])(
    'query %s',
    async (query) => {
      expect((await request(app).get(`/api/equipment?${query}`)).status).toBe(400);
    },
  );

  it('tag names, colours and tag_ids of the wrong type', async () => {
    expect((await request(app).post('/api/tags').send({ name: 5 })).status).toBe(400);
    expect((await request(app).post('/api/tags').send({ name: 'a', color: {} })).status).toBe(400);
    const tag = await request(app).post('/api/tags').send({ name: 'b' });
    expect((await request(app).put(`/api/tags/${tag.body.id}`).send({ color: {} })).status).toBe(
      400,
    );
    const { id } = seedEquipment(testDb);
    for (const tag_ids of [5, ['x'], [{}], null]) {
      const res = await request(app).put(`/api/tags/equipment/${id}`).send({ tag_ids });
      expect(res.status).toBe(400);
    }
  });
});

describe('loan and maintenance dates', () => {
  const base = () => `/api/equipment/${seedEquipment(testDb).id}`;

  it.each(['13/03/2024', '2024-02-31', '2024-03-13Tnonsense', 5])(
    'refuses %s everywhere',
    async (date) => {
      const item = base();
      const loan = await request(app).post(`${item}/loans`).send({ borrower: 'Sam' });
      const routine = await request(app).post('/api/routines').send({ name: 'Clean' });
      await request(app)
        .post(`/api/routines/${routine.body.id}/equipment`)
        .send({ equipment_id: Number(item.split('/').pop()) });
      const attempts = [
        request(app).post(`${item}/loans`).send({ borrower: 'Sam', loaned_at: date }),
        request(app).post(`${item}/loans`).send({ borrower: 'Sam', expected_return: date }),
        request(app).put(`${item}/loans/${loan.body.id}/return`).send({ returned_at: date }),
        request(app)
          .post(`${item}/maintenance`)
          .send({ event_type: 'Cleaned', performed_at: date }),
        request(app).post(`/api/routines/${routine.body.id}/run`).send({ performed_at: date }),
      ];
      for (const res of await Promise.all(attempts)) expect(res.status).toBe(400);
    },
  );

  it('accepts days and timestamps, and treats empty as not given', async () => {
    const item = base();
    const loan = await request(app)
      .post(`${item}/loans`)
      .send({ borrower: 'Sam', loaned_at: '', expected_return: '' });
    expect(loan.body.loaned_at).toMatch(/^\d{4}-/);
    expect(loan.body.expected_return).toBeNull();
    const event = await request(app)
      .post(`${item}/maintenance`)
      .send({ event_type: 'Cleaned', performed_at: '2024-03-13T10:00:00Z' });
    expect(event.status).toBe(201);
  });
});

describe('a price of spaces only', () => {
  it('is empty, not zero', async () => {
    expect((await create({ purchase_price: '   ' })).body.purchase_price).toBeNull();
    await upload('name,category,purchase_price\nZ,kettle,"  "\n', 'a.csv');
    expect(
      testDb.prepare("SELECT purchase_price FROM equipment WHERE name = 'Z'").pluck().get(),
    ).toBeNull();
  });
});
