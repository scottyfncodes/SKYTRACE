/** What the survey's thread is asked, and what it answers (survey.worker.ts). */
import type { Ground, PackedPlants } from './survey';

export type SurveyJob = { kind: 'coarse'; wide: Float32Array } | { kind: 'block'; bi: number; bj: number } | { kind: 'tile'; ti: number; tj: number };

export type SurveyAnswer = { kind: 'block'; bi: number; bj: number; ground: Ground } | { kind: 'tile'; ti: number; tj: number; heights: Float32Array; ground: Ground; plants: PackedPlants };
