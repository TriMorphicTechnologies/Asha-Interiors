import { randomBytes } from 'node:crypto';
console.log('Save these two values privately in Vercel. Keep the same STUDIO_KEY on each deployment.');
console.log('ADMIN_PASSWORD='+randomBytes(24).toString('hex'));
console.log('STUDIO_KEY='+randomBytes(32).toString('hex'));
