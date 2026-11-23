import { slugify } from '@/lib/slug';
import { RESERVED_PROJECT_SLUGS } from '@/lib/tenant';
import type { OfficeProject } from '@/types/office';
import {
  isRepoError,
  type NewOfficeProjectRow,
  type OfficeProjectsRepository,
  type RepoError,
} from '../repositories/office-projects.repository';

/**
 * Business rules for office projects. No Supabase here: the repository is
 * passed in, so these rules run the same in a server action and in a unit test.
 */

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** The create form's fields, as typed. Numbers arrive as text and are parsed here. */
export type CreateOfficeProjectInput = {
  companyId: string;
  name: string;
  slug: string;
  description: string;
  rera: string;
  lat: string;
  lng: string;
};

/** Mirrors the live CHECK `projects_slug_format`. */
const SLUG_FORMAT = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/**
 * Units in an office compound are addressed like apartments (tower, floor,
 * number), so a floor's 4th suite in T1 on level 3 reads `T1-0304`-style.
 */
const OFFICE_IDENTIFIER_PATTERN = '{building}-{floor}{number}';

function coordinate(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : 'invalid';
}

function readable(err: RepoError, slug: string): string {
  if (err.code === '23505') {
    return `Another project already lives at /${slug}. Give this one a different address.`;
  }
  if (err.code === '42501' || /row-level security/i.test(err.message)) {
    return 'Your role cannot create projects here. Ask the company owner.';
  }
  return err.message || 'Could not create the project.';
}

/**
 * Creates the `projects` row (kind `managed_office`, map view off, draft) and
 * its `office_projects` row. If the second insert fails the first is deleted,
 * so a failure never leaves an office project without its settings.
 */
export async function createOfficeProject(
  repo: OfficeProjectsRepository,
  input: CreateOfficeProjectInput,
): Promise<ActionResult<{ id: string }>> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: 'Give the project a name.' };
  if (!input.companyId) return { ok: false, error: 'Choose the company that owns this.' };

  const slug = input.slug.trim() || slugify(name);
  if (!SLUG_FORMAT.test(slug)) {
    return { ok: false, error: 'Use lowercase letters, numbers and hyphens for the address.' };
  }
  if ((RESERVED_PROJECT_SLUGS as readonly string[]).includes(slug)) {
    return { ok: false, error: `“${slug}” is reserved — that address is already a page on your site.` };
  }

  const latitude = coordinate(input.lat);
  const longitude = coordinate(input.lng);
  if (latitude === 'invalid' || longitude === 'invalid') {
    return { ok: false, error: 'Latitude and longitude must be numbers.' };
  }

  const row: NewOfficeProjectRow = {
    company_id: input.companyId,
    name,
    slug,
    kind: 'managed_office',
    description: input.description.trim() || null,
    rera_number: input.rera.trim() || null,
    latitude,
    longitude,
    identifier_pattern: OFFICE_IDENTIFIER_PATTERN,
    is_published: false,
    map_view_enabled: false,
  };

  const created = await repo.insertProject(row);
  if (isRepoError(created)) return { ok: false, error: readable(created, slug) };

  const officeErr = await repo.insertOfficeProject(created.id);
  if (officeErr) {
    await repo.deleteProject(created.id);
    return { ok: false, error: readable(officeErr, slug) };
  }

  return { ok: true, data: { id: created.id } };
}

export async function getOfficeProject(
  repo: OfficeProjectsRepository,
  projectId: string,
): Promise<OfficeProject | null> {
  return repo.getOfficeProject(projectId);
}
