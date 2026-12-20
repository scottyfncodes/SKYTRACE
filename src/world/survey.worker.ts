/**
 * The survey's own thread: works out tiles and blocks of the country (survey.ts) so the game never stops to do it.
 * Asked for one thing at a time; answers with the numbers, handed over rather than copied.
 */
import { packPlants, surveyBlock, surveyTile } from './survey';
import { getHeightField } from './terrain';
import type { SurveyAnswer, SurveyJob } from './surveyJobs';

const post = (a: SurveyAnswer, move: Transferable[]): void => (self as unknown as Worker).postMessage(a, move);

self.onmessage = (e: MessageEvent<SurveyJob>): void => {
  const job = e.data;
  if (job.kind === 'coarse') {
    getHeightField().adoptCoarse(job.wide);
    return;
  }
  if (job.kind === 'block') {
    const g = surveyBlock(job.bi, job.bj);
    post({ kind: 'block', bi: job.bi, bj: job.bj, ground: g }, [g.colours.buffer, g.normals.buffer]);
    return;
  }
  const t = surveyTile(job.ti, job.tj);
  const plants = packPlants(t.plants);
  // (the heights stay here too: the next tile's planting may look over the edge)
  const heights = t.heights.slice();
  post({ kind: 'tile', ti: t.ti, tj: t.tj, heights, ground: t.ground, plants }, [heights.buffer, t.ground.colours.buffer, t.ground.normals.buffer, ...Object.values(plants).map((a) => a.buffer)]);
};
