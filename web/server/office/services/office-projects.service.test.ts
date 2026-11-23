import { describe, expect, it } from 'vitest';
import type { NewOfficeProjectRow, OfficeProjectsRepository, RepoError } from '../repositories/office-projects.repository';
import { createOfficeProject, type CreateOfficeProjectInput } from './office-projects.service';

/** In-memory repository: records what the service asked for, returns scripted answers. */
function fakeRepo(opts: { insertProject?: { id: string } | RepoError; insertOfficeProject?: null | RepoError } = {}) {
  const calls = { inserted: [] as NewOfficeProjectRow[], officeFor: [] as string[], deleted: [] as string[] };
  const repo: OfficeProjectsRepository = {
    async insertProject(row) { calls.inserted.push(row); return opts.insertProject ?? { id: 'p1' }; },
    async insertOfficeProject(projectId) { calls.officeFor.push(projectId); return opts.insertOfficeProject ?? null; },
    async deleteProject(id) { calls.deleted.push(id); },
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
    expect(calls.inserted).toHaveLength(0);
  });

  it('rejects a reserved slug', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ slug: 'admin' }));
    expect(r).toEqual({ ok: false, error: '“admin” is reserved — that address is already a page on your site.' });
    expect(calls.inserted).toHaveLength(0);
  });

  it('slugifies the name when slug is blank', async () => {
    const { repo, calls } = fakeRepo();
    await createOfficeProject(repo, input({ name: '  Prestige Tech Park — Phase 2 ' }));
    expect(calls.inserted[0].slug).toBe('prestige-tech-park-phase-2');
  });

  it('inserts with office defaults', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ lat: '12.97', lng: '77.59', description: ' Grade A ' }));
    expect(r).toEqual({ ok: true, data: { id: 'p1' } });
    expect(calls.inserted[0]).toMatchObject({
      company_id: 'c1',
      name: 'Prestige Tech Park',
      kind: 'managed_office',
      map_view_enabled: false,
      is_published: false,
      identifier_pattern: '{building}-{floor}{number}',
      description: 'Grade A',
      rera_number: null,
      latitude: 12.97,
      longitude: 77.59,
    });
    expect(calls.officeFor).toEqual(['p1']);
  });

  it('rejects a non-numeric latitude', async () => {
    const { repo, calls } = fakeRepo();
    const r = await createOfficeProject(repo, input({ lat: 'north' }));
    expect(r.ok).toBe(false);
    expect(calls.inserted).toHaveLength(0);
  });

  it('maps a duplicate slug to the address message', async () => {
    const { repo } = fakeRepo({ insertProject: { code: '23505', message: 'duplicate key' } });
    const r = await createOfficeProject(repo, input({ slug: 'tech-park' }));
    expect(r).toEqual({ ok: false, error: 'Another project already lives at /tech-park. Give this one a different address.' });
  });

  it('maps a refused role to the owner message', async () => {
    const { repo } = fakeRepo({ insertProject: { code: '42501', message: 'new row violates row-level security policy' } });
    const r = await createOfficeProject(repo, input());
    expect(r).toEqual({ ok: false, error: 'Your role cannot create projects here. Ask the company owner.' });
  });

  it('create_rolls_back_project_when_office_row_fails', async () => {
    const { repo, calls } = fakeRepo({ insertOfficeProject: { code: 'XX000', message: 'boom' } });
    const r = await createOfficeProject(repo, input());
    expect(calls.deleted).toEqual(['p1']);
    expect(r).toEqual({ ok: false, error: 'boom' });
  });
});
