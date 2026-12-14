import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { dayKeyOf, dayNumber } from '../../shared/daily.ts';
import { createDioramaPost } from '../core/daily.ts';
import { dayStats } from '../core/progress.ts';

export const menu = new Hono();

const postUrl = (id: string) =>
  `https://reddit.com/r/${context.subredditName}/comments/${id}`;

menu.post('/post-today', async (c) => {
  try {
    const post = await createDioramaPost(dayKeyOf(new Date()));
    return c.json<UiResponse>({ navigateTo: postUrl(post.id) }, 200);
  } catch (error) {
    console.error('post-today failed', error);
    return c.json<UiResponse>(
      { showToast: 'Failed to create today’s post' },
      400
    );
  }
});

menu.post('/stats-today', async (c) => {
  const dayKey = dayKeyOf(new Date());
  try {
    const { players, withResult } = await dayStats(dayKey);
    return c.json<UiResponse>(
      {
        showToast: `Clayhaven #${dayNumber(dayKey)}: ${players} players saved, ${withResult} with a result`,
      },
      200
    );
  } catch (error) {
    console.error('stats-today failed', error);
    return c.json<UiResponse>(
      { showToast: 'Could not read today’s stats' },
      400
    );
  }
});

menu.post('/post-demo', async (c) => {
  try {
    const post = await createDioramaPost();
    return c.json<UiResponse>({ navigateTo: postUrl(post.id) }, 200);
  } catch (error) {
    console.error('post-demo failed', error);
    return c.json<UiResponse>(
      { showToast: 'Failed to create the demo post' },
      400
    );
  }
});
