import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/daily.ts';
import { createDioramaPost } from '../core/daily.ts';

export const scheduler = new Hono();

/** Cron (see devvit.json): one post per UTC day, pinned to that day. */
scheduler.post('/daily-post', async (c) => {
  await c.req.json<TaskRequest>().catch(() => null);
  try {
    const dayKey = dayKeyOf(new Date());
    const post = await createDioramaPost(dayKey);
    console.log(`daily post ${post.id} for ${dayKey}`);
    return c.json<TaskResponse>({}, 200);
  } catch (error) {
    console.error('daily-post failed', error);
    return c.json<TaskResponse>({}, 500);
  }
});
