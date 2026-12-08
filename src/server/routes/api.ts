import { Hono } from 'hono';
import { context, media, reddit } from '@devvit/web/server';
import {
  parseActions,
  type ErrorResponse,
  type InitResponse,
  type SaveResponse,
  type ShareResponse,
} from '../../shared/api.ts';
import { dayNumber, puzzleForDay } from '../../shared/daily.ts';
import { MAIN_MARK } from '../../shared/puzzles.ts';
import { requestDayKey } from '../core/daily.ts';
import { loadProgress, saveProgress, score } from '../core/progress.ts';

export const api = new Hono();

const MAX_IMAGE_CHARS = 3_500_000; // under the 4 MB request payload limit
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,/;

const fail = (message: string): ErrorResponse => ({ status: 'error', message });

api.get('/init', async (c) => {
  const dayKey = requestDayKey();
  const { userId } = context;
  try {
    const [username, progress] = await Promise.all([
      reddit.getCurrentUsername(),
      userId ? loadProgress(dayKey, userId) : Promise.resolve(null),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      dayKey,
      username: username ?? null,
      progress,
    });
  } catch (error) {
    console.error('init failed', error);
    return c.json(fail('Could not load today’s diorama'), 500);
  }
});

api.post('/save', async (c) => {
  const dayKey = requestDayKey();
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  const actions = parseActions(body?.actions);
  if (!body || body.dayKey !== dayKey || !actions) {
    return c.json(
      fail('This diorama belongs to another day. Reload to play today’s.'),
      409
    );
  }
  const scored = score(dayKey, actions);
  if (!scored.ok)
    return c.json(fail('Some moves are not allowed by the rules.'), 400);

  const { userId } = context;
  if (!userId) {
    // Logged out: the client keeps the state locally; nothing is stored here.
    const progress = { dayKey, actions, best: null, updatedAt: Date.now() };
    return c.json<SaveResponse>({
      type: 'save',
      progress,
      result: scored.result,
    });
  }
  try {
    const progress = await saveProgress(
      dayKey,
      userId,
      actions,
      scored.result,
      body.lived === true
    );
    return c.json<SaveResponse>({
      type: 'save',
      progress,
      result: scored.result,
    });
  } catch (error) {
    console.error('save failed', error);
    return c.json(fail('Could not save your diorama'), 500);
  }
});

api.post('/share', async (c) => {
  const dayKey = requestDayKey();
  const { userId, postId } = context;
  if (!userId || !postId)
    return c.json(fail('Log in to share your diorama.'), 401);

  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  const image = body?.image;
  if (
    body?.dayKey !== dayKey ||
    typeof image !== 'string' ||
    image.length > MAX_IMAGE_CHARS ||
    !IMAGE_DATA_URL.test(image)
  ) {
    return c.json(fail('That picture could not be shared.'), 400);
  }

  try {
    const progress = await loadProgress(dayKey, userId);
    const best = progress?.best;
    const card = [
      `Clayhaven #${dayNumber(dayKey)}`,
      best?.main ? MAIN_MARK[puzzleForDay(dayKey).main.type] : '·',
      best ? best.stars.map((s) => (s ? '★' : '☆')).join('') : '☆☆☆',
    ].join(' · ');
    const uploaded = await media.upload({ url: image, type: 'image' });
    const comment = await reddit.submitComment({
      id: postId,
      runAs: 'USER',
      richtext: {
        document: [
          { e: 'par', c: [{ e: 'text', t: card }] },
          { e: 'par', c: [{ e: 'img', mediaUrl: uploaded.mediaUrl, c: card }] },
        ],
      },
    });
    return c.json<ShareResponse>({
      type: 'share',
      commentId: comment.id,
      mediaUrl: uploaded.mediaUrl,
    });
  } catch (error) {
    console.error('share failed', error);
    return c.json(fail('Sharing failed. Please try again.'), 500);
  }
});
