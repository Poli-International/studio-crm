import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { records, dueList, nextService, pack, removeInvented, invented, CYCLES, SPORES } from '../src/compliance.js';
import { needOf } from '../src/access.js';

// Compliance records (1.0.62): the compliance tools' records read together with the CRM's, what falls due,
// the inspector pack; the Autoclave tool's invented records kept out.
const J = (v) => JSON.stringify(v);
const fakeCycle = { id: 'log_20261201_1', serialNumber: 'TUTT-EZ10-98442', date: '2026-12-01', operator: 'Alex Rivera (Lead Piercer)' };
const fakeSpore = { id: 'spore_1', date: '2026-12-01', result: 'pass', operator: 'Lead Sterilization Tech', autoclaveSerial: 'MD-M11-8841' };
const realCycle = { id: 'log_mine', date: '2026-12-10', time: '09:00', batchNumber: 'B-7', serialNumber: 'MY-SN', integratorPassed: true, operator: 'Maya', totalCycle: 34, temperature: { c: 134 } };
const realSpore = { id: 'spore_mine', date: '2026-12-05', result: 'pass', operator: 'Maya', autoclaveSerial: 'MY-SN', lotNumber: 'BI-9' };

describe('the invented records', () => {
  it('are taken out of the studio data; the studio\'s own stay', () => {
    const appData = { [CYCLES]: J([fakeCycle, realCycle]), [SPORES]: J([fakeSpore, realSpore]) };
    expect(removeInvented(appData)).toBe(2);
    expect(JSON.parse(appData[CYCLES]).map((c) => c.id)).toEqual(['log_mine']);
    expect(JSON.parse(appData[SPORES]).map((s) => s.id)).toEqual(['spore_mine']);
    expect(removeInvented(appData)).toBe(0);
    expect(invented.cycle({ ...realCycle, serialNumber: 'TUTT-EZ10-98442' })).toBe(false);   // a real one with that machine's serial: its id is not a sample's
  });
  it('the Autoclave tool no longer makes them, and its two sample buttons are hidden', () => {
    const js = fs.readFileSync(path.resolve(__dirname, '../public/tools/autoclave-calculator/js/calculator.js'), 'utf8');
    expect(js).toMatch(/if \(false && !raw\) \{/);
    expect(js).not.toMatch(/if \(!localStorage\.getItem\(STORAGE_KEYS\.STERILIZATION_LOGS\)\) \{\s*this\.seedSampleLogs\(\);/);
    expect(js).toMatch(/sampleBtnEl\.style\.display = 'none'/);
    expect(js).toMatch(/loadSampleSporeBtn\.style\.display = 'none'/);
  });
});

describe('the records together', () => {
  const appData = {
    [CYCLES]: J([fakeCycle, realCycle]), [SPORES]: J([realSpore]),
    'poli-sharps-disposal-v2': J([{ id: 'BIN-1', containerRef: 'S-1', dateOpened: '2026-11-01', dateSealed: '2026-12-02', dateCollected: '' }]),
    'poli-bbp-tracker': J([{ name: 'Maya', completed: '2025-12-20', expiry: '2026-12-20', provider: 'Red Cross' }]),
    'poli-bbp-tracker_p2': J([{ name: 'Jon', completed: '2026-06-01', expiry: '2027-06-01' }]),
    'poli-maint-machines': J([{ id: 'm1', name: 'Rotary', intervalDays: 90, purchaseDate: '2026-01-01' }, { id: 'm2', name: 'Old', status: 'retired', intervalDays: 30 }]),
    'poli-maint-log': J([{ machineId: 'm1', date: '2026-09-20', type: 'service' }]),
  };
  const crmLog = { id: 9, autoclave_id: 'STATIM', date_run: '2026-12-11 08:30', cycle_number: 12, technician: 'Jon', spore_test_result: 'PASS', temperature_c: 134 };
  const r = records(appData, { autoclaveLogs: [crmLog] });

  it('one log of cycles (the tool\'s and the CRM\'s), the spore tests, sharps, training from every profile, active machines', () => {
    expect(r.cycles.map((c) => [c.date, c.source])).toEqual([['2026-12-10', 'Autoclave tool'], ['2026-12-11', 'CRM']]);
    expect(r.spores.map((s) => [s.date, s.result])).toEqual([['2026-12-05', 'pass'], ['2026-12-11', 'pass']]);
    expect(r.training.map((t) => t.name)).toEqual(['Maya', 'Jon']);
    expect(r.machines.map((m) => m.name)).toEqual(['Rotary']);
  });

  it('the next service: the last one plus the interval, as the logbook counts', () => {
    expect(nextService(r.machines[0], r.services)).toBe('2026-12-19');
  });

  it('what falls due: overdue first; a spore test a week after the last; a certificate within 30 days; a service within 14', () => {
    const due = dueList(r, '2026-12-19');
    expect(due.map((d) => [d.kind, d.due, d.overdue])).toEqual([['spore', '2026-12-18', true], ['service', '2026-12-19', true], ['training', '2026-12-20', false]]);
    expect(dueList(records({}), '2026-12-19')).toEqual([]);   // a studio with no autoclave records: no spore test asked for
  });

  it('the pack: the dates chosen; no client name in the incidents or lots unless asked', () => {
    const incidents = [{ occurred_at: '2026-12-03T10:00', kind: 'reaction', client_name: 'Ann Lee', staff_name: 'Maya', what_happened: 'Ann Lee felt faint.', action_taken: 'Water.', follow_up: '' },
      { occurred_at: '2026-10-01T10:00', kind: 'other', client_name: '', what_happened: 'Before the dates.' }];
    const appointments = [{ id: 1, client_id: 1, datetime: '2026-12-04T10:00:00Z', used: [{ item_name: 'Needles', lot_number: 'L1', qty: 2 }] }];
    const opts = { from: '2026-12-01', to: '2026-12-15', incidents, appointments, clientOf: () => ({ name: 'Ann Lee' }), lots: [{ item_id: 1, lot_number: 'L1', received_at: '2026-12-02', exp_date: '2028-01-01', quantity: 50 }], items: [{ id: 1, name: 'Needles' }] };
    const p = pack(r, opts);
    expect(p.cycles).toHaveLength(2);
    expect(p.incidents).toHaveLength(1);
    expect(JSON.stringify(p)).not.toContain('Ann Lee');
    expect(p.incidents[0].what).toBe('Client felt faint.');
    expect(p.lotsUsed).toEqual([{ date: '2026-12-04', item: 'Needles', lot: 'L1', qty: 2, client: '' }]);
    expect(p.lots[0].item).toBe('Needles');
    const named = pack(r, { ...opts, names: true });
    expect(named.incidents[0].client).toBe('Ann Lee');
    expect(named.lotsUsed[0].client).toBe('Ann Lee');
  });

  it('who may read them', () => {
    for (const p of ['/api/compliance/due', '/api/compliance/records', '/api/compliance/pack']) expect(needOf('GET', p)).toEqual(['any']);
  });
});
