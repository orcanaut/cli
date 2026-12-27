import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const page = locals.starlightRoute.entry.data;
  if (page.title !== 'Overview' || !url.pathname.startsWith('/api/reference/')) return;
  const tag = url.pathname.match(/\/tags\/([^/]+)/)?.[1];
  page.title = tag ? tag[0].toUpperCase() + tag.slice(1) + ' API' : 'API reference';
});
