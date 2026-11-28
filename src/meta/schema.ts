/**
 * Zod schemas of the meta layer. Since G3 F6 they live in `src/data/schemas.ts` (golden rule 2);
 * this module re-exports them so existing `@meta/schema` / `@meta/index` imports keep working.
 */
export {
  MedalRecordSchema,
  PROFILE_VERSION,
  ProfileSchema,
  ProfileStatsSchema,
  ProgressionSchema,
  type MedalRecord,
  type Profile,
  type ProfileStats,
  type Progression,
} from '@data/schemas';
