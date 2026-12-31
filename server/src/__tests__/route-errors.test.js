import { describe, it, expect, vi } from 'vitest';
import { makeTestDb, seedEquipment } from './helpers.js';

const testDb = makeTestDb();
vi.mock('../db/index.js', () => ({ default: testDb }));

const { default: app } = await import('../app.js');
const request = (await import('supertest')).default;

describe('loans', () => {
  it('refuses to lend an item that is already on loan, until it is returned', async () => {
    const base = `/api/equipment/${seedEquipment(testDb).id}/loans`;
    const first = await request(app).post(base).send({ borrower: 'Sam' });
    const second = await request(app).post(base).send({ borrower: 'Alex' });
    expect(second.status).toBe(409);
    expect(second.body.error).toContain('already on loan');

    await request(app).put(`${base}/${first.body.id}/return`).send({});
    expect((await request(app).post(base).send({ borrower: 'Alex' })).status).toBe(201);
  });
});

describe('receipt upload of the wrong type', () => {
  it('is a 400 that says why', async () => {
    const res = await request(app)
      .post('/api/scan-receipt')
      .attach('receipt', Buffer.from('x'), { filename: 'r.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Only images and PDF');
  });
});
