import { describe, expect, it } from 'vitest';
import type { NewOfficeProject, OfficeProjectsRepository, RepoError } from '../repositories/office-projects.repository';
import { createOfficeProject, type CreateOfficeProjectInput } from './office-projects.service';

/** In-memory repository: records what the service asked for, returns a scripted answer. */
function fakeRepo(answer: { id: string } | RepoError = { id: 'p1' }) {
  const calls = { created: [] as NewOfficeProject[] };
  const repo: OfficeProjectsRepository = {
    async createOfficeProject(row) { calls.created.push(row); return answer; },
    async getOfficeProject() { return null; },
  };
  return { repo, calls };
}

const input = (over: Partial<CreateOfficeProjectInput> = {}): CreateOfficeProjectInput => ({
  companyId: 'c1', name: 'Prestige Tech Park', slug: '', description: '', rera: '', lat: '', lng: '', ...over,
});

describe('createOfficeProject', () => {
  it('rejects an empty name', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ name: '   ' }));
    expect(r).toEqual({ ok: false, error: 'Give the project a name.' });
    expect(calls.created).toHaveLength(0);
  });

  it('rejects a reserved slug', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ slug: 'admin' }));
    expect(r).toEqual({ ok: false, error: '“admin” is reserved — that address is already a page on your site.' });
    expect(calls.created).toHaveLength(0);
  });

  it('slugifies the name when slug is blank', async () => {
    const { repo, calls } = fakeRepo();
    await createOfficeProject(repo, input({ name: '  Prestige Tech Park — Phase 2 ' }));
    expect(calls.created[0].slug).toBe('prestige-tech-park-phase-2');
  });

  it('creates through one atomic repository call with cleaned fields', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ lat: '12.97', lng: '77.59', description: ' Grade A ' }));
    expect(r).toEqual({ ok: true, data: { id: 'p1' } });
    expect(calls.created).toEqual([{
      company_id: 'c1',
      name: 'Prestige Tech Park',
      slug: 'prestige-tech-park',
      description: 'Grade A',
      rera_number: null,
      latitude: 12.97,
      longitude: 77.59,
    }]);
  });

  it('rejects a non-numeric latitude', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ lat: 'north' }));
    expect(r.ok).toBe(false);
    expect(calls.created).toHaveLength(0);
  });

  it('maps a duplicate slug to the address message', async () => {
    const { repo } = fakeRepo({ code: '23505', message: 'duplicate key' });
    const r = await createOfficeProject(repo, input({ slug: 'tech-park' }));
    expect(r).toEqual({ ok: false, error: 'Another project already lives at /tech-park. Give this one a different address.' });
  });

  it('maps a refused role to the owner message', async () => {
    const { repo } = fakeRepo({ code: '42501', message: 'new row violates row-level security policy' });
    const r = await createOfficeProject(repo, input());
    expect(r).toEqual({ ok: false, error: 'Your role cannot create projects here. Ask the company owner.' });
  });
});
