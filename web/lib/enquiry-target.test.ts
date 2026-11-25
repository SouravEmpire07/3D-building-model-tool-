import { describe, expect, it } from 'vitest';
import { enquiryLookupFailed, validateEnquiryTarget, type EnquiryTargetRows } from './enquiry-target';

const C = 'company-1';
const P = 'project-1';
const U = 'unit-1';
const project = (over: Partial<NonNullable<EnquiryTargetRows['project']>> = {}) =>
  ({ id: P, company_id: C, kind: 'apartment' as const, is_public: true, ...over });
const unit = (over: Partial<NonNullable<EnquiryTargetRows['unit']>> = {}) =>
  ({ id: U, project_id: P, office_status: null, ...over });
const req = (projectId: string | null, unitId: string | null) => ({ companyId: C, projectId, unitId });

describe('validateEnquiryTarget', () => {
  it('accepts a company-wide enquiry with no project and no unit', () =>
    expect(validateEnquiryTarget(req(null, null), { project: null, unit: null })).toBe(true));
  it('refuses a unit sent without its project', () =>
    expect(validateEnquiryTarget(req(null, U), { project: null, unit: unit() })).toBe(false));
  it('refuses a project that does not exist', () =>
    expect(validateEnquiryTarget(req(P, null), { project: null, unit: null })).toBe(false));
  it("refuses another company's project", () =>
    expect(validateEnquiryTarget(req(P, null), { project: project({ company_id: 'company-2' }), unit: null })).toBe(false));
  it('refuses a project that is not published', () =>
    expect(validateEnquiryTarget(req(P, null), { project: project({ is_public: false }), unit: null })).toBe(false));
  it('refuses a unit that does not exist', () =>
    expect(validateEnquiryTarget(req(P, U), { project: project(), unit: null })).toBe(false));
  it('refuses a unit of another project', () =>
    expect(validateEnquiryTarget(req(P, U), { project: project(), unit: unit({ project_id: 'project-2' }) })).toBe(false));
  it('accepts a residential unit of this project whatever its status', () =>
    expect(validateEnquiryTarget(req(P, U), { project: project(), unit: unit() })).toBe(true));
  it('accepts available and notice-given office units', () => {
    for (const office_status of ['available', 'notice'] as const) {
      expect(validateEnquiryTarget(req(P, U), { project: project({ kind: 'managed_office' }), unit: unit({ office_status }) })).toBe(true);
    }
  });
  it('refuses reserved, occupied and blocked office units', () => {
    for (const office_status of ['reserved', 'occupied', 'blocked'] as const) {
      expect(validateEnquiryTarget(req(P, U), { project: project({ kind: 'managed_office' }), unit: unit({ office_status }) })).toBe(false);
    }
  });
  it('refuses an office project unit with no office row', () =>
    expect(validateEnquiryTarget(req(P, U), { project: project({ kind: 'managed_office' }), unit: unit() })).toBe(false));
  it('accepts a project-level enquiry on an office project', () =>
    expect(validateEnquiryTarget(req(P, null), { project: project({ kind: 'managed_office' }), unit: null })).toBe(true));
});

describe('enquiryLookupFailed', () => {
  it('is false when every lookup succeeded or was skipped', () =>
    expect(enquiryLookupFailed([null, undefined, null])).toBe(false));
  it('is false for an id that is not a UUID (a malformed request, refused as before)', () =>
    expect(enquiryLookupFailed([{ code: '22P02' }, null])).toBe(false));
  it('is true for any other lookup error, so a valid lead is not lost as "malformed"', () => {
    expect(enquiryLookupFailed([null, { code: 'PGRST301' }])).toBe(true);
    expect(enquiryLookupFailed([{ message: 'fetch failed' }])).toBe(true);
  });
});
