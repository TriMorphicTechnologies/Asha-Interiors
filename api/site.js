import { waitUntil } from '@vercel/functions';
import { createSite } from '../scripts/cloud.mjs';

let handler;
export default {
  async fetch(request) {
    try {
      handler ??= createSite(process.env,{waitUntil});
      return await handler(request);
    } catch {
      // Never include secrets, SQL or provider errors in public responses.
      console.error('Asha Interiors: check server configuration and Supabase connectivity.');
      return new Response('Site unavailable. Please try again later.',{
        status:503, headers:{'Cache-Control':'no-store'}
      });
    }
  }
};
